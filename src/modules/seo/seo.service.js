import Article from "../articles/article.model.js";
import Category from "../categories/category.model.js";
import Author from "../authors/author.model.js";
import env from "../../config/environment.js";

const NEWS_SITEMAP_WINDOW_MS = 48 * 60 * 60 * 1000;
const HOUSE_BYLINE = "Daymark Editorial";

const DEFAULT_TITLE = `${env.SITE_NAME} — Global Perspectives, Grounded Truth`;
const DEFAULT_DESCRIPTION =
    "Independent reporting and clear-eyed analysis from Africa and around the world, with the context that matters.";

const STATIC_PUBLIC_PAGES = [
    { path: "/", changefreq: "hourly", priority: "1.0" },
    { path: "/about", changefreq: "monthly", priority: "0.5" },
    { path: "/editorial-policy", changefreq: "monthly", priority: "0.5" },
    { path: "/contact", changefreq: "monthly", priority: "0.4" }
];

const escapeXml = (value = "") =>
    String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");

const escapeHtml = (value = "") =>
    String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

const escapeJsonForHtml = (data) =>
    JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");

const toAbsoluteUrl = (path = "/") => {
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    return `${env.SITE_URL}${cleanPath}`;
};

const extractPlainText = (content) => {
    if (!content) return "";
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
        return content
            .map((block) => block?.text || (Array.isArray(block?.items) ? block.items.join(" ") : ""))
            .filter(Boolean)
            .join("\n\n");
    }
    if (typeof content === "object" && typeof content.html === "string") {
        return content.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    }
    return "";
};

const getPublisherSchema = () => ({
    "@type": "NewsMediaOrganization",
    name: env.SITE_NAME,
    url: toAbsoluteUrl("/"),
    logo: {
        "@type": "ImageObject",
        url: toAbsoluteUrl("/logo.png")
    }
});

const buildBreadcrumbSchema = (items) => ({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: item.url
    }))
});

class SeoService {
    getRobotsTxt() {
        return [
            "User-agent: *",
            "Allow: /",
            "Disallow: /newsroom",
            "Disallow: /newsroom/",
            "Disallow: /admin",
            "Disallow: /admin/",
            "Disallow: /login",
            "Disallow: /api/",
            "",
            `Sitemap: ${toAbsoluteUrl("/sitemap.xml")}`,
            `Sitemap: ${toAbsoluteUrl("/news-sitemap.xml")}`
        ].join("\n");
    }

    async getMainSitemapXml() {
        const [articles, categories, authors] = await Promise.all([
            Article.find({ status: "PUBLISHED" })
                .select("slug updatedAt publishedAt")
                .sort({ publishedAt: -1 })
                .limit(5000)
                .lean(),
            Category.find({ isActive: true })
                .select("slug updatedAt")
                .sort({ displayOrder: 1, name: 1 })
                .lean(),
            Author.find({ isActive: true })
                .select("slug updatedAt")
                .sort({ name: 1 })
                .lean()
        ]);

        const entries = [];

        for (const page of STATIC_PUBLIC_PAGES) {
            entries.push(
                [
                    "  <url>",
                    `    <loc>${escapeXml(toAbsoluteUrl(page.path))}</loc>`,
                    `    <changefreq>${page.changefreq}</changefreq>`,
                    `    <priority>${page.priority}</priority>`,
                    "  </url>"
                ].join("\n")
            );
        }

        for (const cat of categories) {
            const lastmod = cat.updatedAt ? new Date(cat.updatedAt).toISOString() : null;
            entries.push(
                [
                    "  <url>",
                    `    <loc>${escapeXml(toAbsoluteUrl(`/category/${cat.slug}`))}</loc>`,
                    ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
                    "    <changefreq>daily</changefreq>",
                    "    <priority>0.8</priority>",
                    "  </url>"
                ].join("\n")
            );
        }

        for (const author of authors) {
            const lastmod = author.updatedAt ? new Date(author.updatedAt).toISOString() : null;
            entries.push(
                [
                    "  <url>",
                    `    <loc>${escapeXml(toAbsoluteUrl(`/author/${author.slug}`))}</loc>`,
                    ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
                    "    <changefreq>weekly</changefreq>",
                    "    <priority>0.6</priority>",
                    "  </url>"
                ].join("\n")
            );
        }

        for (const article of articles) {
            const modDate = article.updatedAt || article.publishedAt;
            const lastmod = modDate ? new Date(modDate).toISOString() : null;
            entries.push(
                [
                    "  <url>",
                    `    <loc>${escapeXml(toAbsoluteUrl(`/article/${article.slug}`))}</loc>`,
                    ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
                    "    <changefreq>daily</changefreq>",
                    "    <priority>0.9</priority>",
                    "  </url>"
                ].join("\n")
            );
        }

        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
            ...entries,
            "</urlset>"
        ].join("\n");
    }

    async getNewsSitemapXml() {
        const cutoff = new Date(Date.now() - NEWS_SITEMAP_WINDOW_MS);
        const recentArticles = await Article.find({
            status: "PUBLISHED",
            publishedAt: { $gte: cutoff }
        })
            .select("title slug publishedAt seo.keywords tags")
            .populate("tags", "name")
            .sort({ publishedAt: -1 })
            .limit(1000)
            .lean();

        const entries = recentArticles.map((article) => {
            const keywords = [
                ...(article.seo?.keywords || []),
                ...(article.tags || []).map((t) => t.name).filter(Boolean)
            ];
            const uniqueKeywords = [...new Set(keywords)].slice(0, 10).join(", ");

            return [
                "  <url>",
                `    <loc>${escapeXml(toAbsoluteUrl(`/article/${article.slug}`))}</loc>`,
                "    <news:news>",
                "      <news:publication>",
                `        <news:name>${escapeXml(env.SITE_NAME)}</news:name>`,
                "        <news:language>en</news:language>",
                "      </news:publication>",
                `      <news:publication_date>${new Date(article.publishedAt).toISOString()}</news:publication_date>`,
                `      <news:title>${escapeXml(article.title)}</news:title>`,
                ...(uniqueKeywords ? [`      <news:keywords>${escapeXml(uniqueKeywords)}</news:keywords>`] : []),
                "    </news:news>",
                "  </url>"
            ].join("\n");
        });

        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">',
            ...entries,
            "</urlset>"
        ].join("\n");
    }

    async getRssFeedXml() {
        const articles = await Article.find({ status: "PUBLISHED" })
            .select("title slug excerpt byline publishedAt category featuredImage")
            .populate("category", "name")
            .populate("featuredImage", "publicUrl mimeType sizeBytes")
            .sort({ publishedAt: -1 })
            .limit(30)
            .lean();

        const feedUrl = toAbsoluteUrl("/rss.xml");
        const items = articles.map((article) => {
            const link = toAbsoluteUrl(`/article/${article.slug}`);
            const pubDate = article.publishedAt
                ? new Date(article.publishedAt).toUTCString()
                : new Date().toUTCString();
            const imageUrl = article.featuredImage?.publicUrl;

            return [
                "    <item>",
                `      <title>${escapeXml(article.title)}</title>`,
                `      <link>${escapeXml(link)}</link>`,
                `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
                `      <pubDate>${pubDate}</pubDate>`,
                `      <description>${escapeXml(article.excerpt || "")}</description>`,
                ...(article.category?.name ? [`      <category>${escapeXml(article.category.name)}</category>`] : []),
                ...(article.byline ? [`      <dc:creator>${escapeXml(article.byline)}</dc:creator>`] : []),
                ...(imageUrl
                    ? [
                        `      <enclosure url="${escapeXml(imageUrl)}" length="${article.featuredImage?.sizeBytes || 0}" type="${escapeXml(article.featuredImage?.mimeType || "image/jpeg")}" />`
                    ]
                    : []),
                "    </item>"
            ].join("\n");
        });

        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
            "  <channel>",
            `    <title>${escapeXml(DEFAULT_TITLE)}</title>`,
            `    <link>${escapeXml(toAbsoluteUrl("/"))}</link>`,
            `    <description>${escapeXml(DEFAULT_DESCRIPTION)}</description>`,
            "    <language>en</language>",
            `    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
            ...items,
            "  </channel>",
            "</rss>"
        ].join("\n");
    }

    async getPageSeoMetadata(rawPathname = "/") {
        const pathname = (rawPathname.split("?")[0] || "/").replace(/\/+$/, "") || "/";
        const defaultImage = toAbsoluteUrl("/og-default.png");

        if (pathname === "/newsroom" || pathname.startsWith("/newsroom/") || pathname === "/login" || pathname.startsWith("/admin")) {
            return {
                statusCode: 200,
                title: `Newsroom | ${env.SITE_NAME}`,
                description: `${env.SITE_NAME} editorial newsroom.`,
                canonicalUrl: null,
                robots: "noindex,nofollow",
                ogType: "website",
                image: defaultImage,
                structuredData: null,
                noscriptHtml: ""
            };
        }

        if (pathname === "/search") {
            return {
                statusCode: 200,
                title: `Search | ${env.SITE_NAME}`,
                description: `Search ${env.SITE_NAME}'s latest reporting and analysis.`,
                canonicalUrl: toAbsoluteUrl("/search"),
                robots: "noindex,follow",
                ogType: "website",
                image: defaultImage,
                structuredData: null,
                noscriptHtml: `<main><h1>Search ${escapeHtml(env.SITE_NAME)}</h1></main>`
            };
        }

        if (pathname === "/") {
            return {
                statusCode: 200,
                title: DEFAULT_TITLE,
                description: DEFAULT_DESCRIPTION,
                canonicalUrl: toAbsoluteUrl("/"),
                robots: "index,follow",
                ogType: "website",
                image: defaultImage,
                imageAlt: `${env.SITE_NAME} masthead`,
                structuredData: [
                    {
                        "@context": "https://schema.org",
                        "@type": "WebSite",
                        name: env.SITE_NAME,
                        url: toAbsoluteUrl("/"),
                        description: DEFAULT_DESCRIPTION,
                        publisher: getPublisherSchema(),
                        potentialAction: {
                            "@type": "SearchAction",
                            target: `${toAbsoluteUrl("/search")}?q={search_term_string}`,
                            "query-input": "required name=search_term_string"
                        }
                    },
                    {
                        "@context": "https://schema.org",
                        ...getPublisherSchema()
                    }
                ],
                noscriptHtml: `<main><h1>${escapeHtml(DEFAULT_TITLE)}</h1><p>${escapeHtml(DEFAULT_DESCRIPTION)}</p></main>`
            };
        }

        const staticInfo = {
            "/about": {
                title: `About ${env.SITE_NAME} | ${env.SITE_NAME}`,
                description: "Learn about Daymark's mission, Nairobi roots, and global editorial network."
            },
            "/editorial-policy": {
                title: `Editorial Standards & Corrections | ${env.SITE_NAME}`,
                description: "Read Daymark's journalistic standards, fact-checking methodology, and corrections policy."
            },
            "/contact": {
                title: `Contact ${env.SITE_NAME} | ${env.SITE_NAME}`,
                description: "Reach Daymark's editorial desk, news tips, corrections, and press inquiries."
            }
        }[pathname];

        if (staticInfo) {
            const url = toAbsoluteUrl(pathname);
            return {
                statusCode: 200,
                title: staticInfo.title,
                description: staticInfo.description,
                canonicalUrl: url,
                robots: "index,follow",
                ogType: "website",
                image: defaultImage,
                structuredData: {
                    "@context": "https://schema.org",
                    "@type": "WebPage",
                    name: staticInfo.title,
                    description: staticInfo.description,
                    url
                },
                noscriptHtml: `<main><h1>${escapeHtml(staticInfo.title)}</h1><p>${escapeHtml(staticInfo.description)}</p></main>`
            };
        }

        const articleMatch = pathname.match(/^\/article\/([^/]+)$/);
        if (articleMatch) {
            const slug = decodeURIComponent(articleMatch[1]).toLowerCase();
            const article = await Article.findOne({ slug, status: "PUBLISHED" })
                .select("title slug excerpt content byline publishedAt updatedAt category tags featuredImage seo")
                .populate("category", "name slug")
                .populate("tags", "name")
                .populate("featuredImage", "publicUrl altText width height")
                .lean();

            if (!article) {
                return {
                    statusCode: 404,
                    title: `Story not found | ${env.SITE_NAME}`,
                    description: "This story may have been moved or is no longer available.",
                    canonicalUrl: null,
                    robots: "noindex,follow",
                    ogType: "website",
                    image: defaultImage,
                    structuredData: null,
                    noscriptHtml: `<main><h1>Story not found</h1></main>`
                };
            }

            const title = article.seo?.metaTitle || article.title;
            const description = article.seo?.metaDescription || article.excerpt;
            const url = toAbsoluteUrl(`/article/${article.slug}`);
            const image = article.featuredImage?.publicUrl || defaultImage;
            const imageAlt = article.featuredImage?.altText || article.title;
            const byline = article.byline || HOUSE_BYLINE;
            const keywords = [
                ...(article.seo?.keywords || []),
                ...(article.tags || []).map((t) => t.name).filter(Boolean)
            ];
            const uniqueKeywords = [...new Set(keywords)];
            const plainBody = extractPlainText(article.content);

            const breadcrumbs = [
                { name: "Home", url: toAbsoluteUrl("/") },
                ...(article.category?.slug
                    ? [{ name: article.category.name, url: toAbsoluteUrl(`/category/${article.category.slug}`) }]
                    : []),
                { name: article.title, url }
            ];

            return {
                statusCode: 200,
                title: `${title} | ${env.SITE_NAME}`,
                description,
                keywords: uniqueKeywords.join(", "),
                canonicalUrl: url,
                robots: "index,follow,max-image-preview:large",
                ogType: "article",
                image,
                imageAlt,
                publishedTime: article.publishedAt ? new Date(article.publishedAt).toISOString() : undefined,
                modifiedTime: new Date(article.updatedAt || article.publishedAt || Date.now()).toISOString(),
                section: article.category?.name,
                articleTags: (article.tags || []).map((t) => t.name).filter(Boolean),
                structuredData: [
                    {
                        "@context": "https://schema.org",
                        "@type": "NewsArticle",
                        headline: article.title,
                        description,
                        mainEntityOfPage: {
                            "@type": "WebPage",
                            "@id": url
                        },
                        datePublished: article.publishedAt ? new Date(article.publishedAt).toISOString() : undefined,
                        dateModified: new Date(article.updatedAt || article.publishedAt || Date.now()).toISOString(),
                        ...(article.category?.name ? { articleSection: article.category.name } : {}),
                        ...(uniqueKeywords.length ? { keywords: uniqueKeywords.join(", ") } : {}),
                        author: {
                            "@type": byline === HOUSE_BYLINE ? "Organization" : "Person",
                            name: byline
                        },
                        publisher: getPublisherSchema(),
                        image: [image]
                    },
                    buildBreadcrumbSchema(breadcrumbs)
                ],
                noscriptHtml: [
                    "<article>",
                    `  <h1>${escapeHtml(article.title)}</h1>`,
                    article.excerpt ? `  <p>${escapeHtml(article.excerpt)}</p>` : "",
                    `  <p>By ${escapeHtml(byline)}</p>`,
                    plainBody ? `  <div>${escapeHtml(plainBody.slice(0, 4000))}</div>` : "",
                    "</article>"
                ]
                    .filter(Boolean)
                    .join("\n")
            };
        }

        const categoryMatch = pathname.match(/^\/category\/([^/]+)$/);
        if (categoryMatch) {
            const slug = decodeURIComponent(categoryMatch[1]).toLowerCase();
            const category = await Category.findOne({ slug, isActive: true })
                .populate("image", "publicUrl altText")
                .lean();

            if (!category) {
                return {
                    statusCode: 404,
                    title: `Section not found | ${env.SITE_NAME}`,
                    description: "The requested news section could not be found.",
                    canonicalUrl: null,
                    robots: "noindex,follow",
                    ogType: "website",
                    image: defaultImage,
                    structuredData: null,
                    noscriptHtml: `<main><h1>Section not found</h1></main>`
                };
            }

            const url = toAbsoluteUrl(`/category/${category.slug}`);
            const description =
                category.description || `The latest reporting and analysis in ${category.name} from ${env.SITE_NAME}.`;
            const image = category.image?.publicUrl || defaultImage;

            return {
                statusCode: 200,
                title: `${category.name} News | ${env.SITE_NAME}`,
                description,
                canonicalUrl: url,
                robots: "index,follow",
                ogType: "website",
                image,
                imageAlt: category.image?.altText || `${category.name} — ${env.SITE_NAME}`,
                structuredData: [
                    {
                        "@context": "https://schema.org",
                        "@type": "CollectionPage",
                        name: `${category.name} News`,
                        description,
                        url
                    },
                    buildBreadcrumbSchema([
                        { name: "Home", url: toAbsoluteUrl("/") },
                        { name: category.name, url }
                    ])
                ],
                noscriptHtml: `<main><h1>${escapeHtml(category.name)}</h1><p>${escapeHtml(description)}</p></main>`
            };
        }

        const authorMatch = pathname.match(/^\/author\/([^/]+)$/);
        if (authorMatch) {
            const slug = decodeURIComponent(authorMatch[1]).toLowerCase();
            const author = await Author.findOne({ slug, isActive: true })
                .populate("profileImage", "publicUrl altText")
                .lean();

            if (!author) {
                return {
                    statusCode: 404,
                    title: `Author not found | ${env.SITE_NAME}`,
                    description: "The requested author profile could not be found.",
                    canonicalUrl: null,
                    robots: "noindex,follow",
                    ogType: "website",
                    image: defaultImage,
                    structuredData: null,
                    noscriptHtml: `<main><h1>Author not found</h1></main>`
                };
            }

            const url = toAbsoluteUrl(`/author/${author.slug}`);
            const description =
                author.biography || `Read reporting and analysis by ${author.name} on ${env.SITE_NAME}.`;
            const image = author.profileImage?.publicUrl || defaultImage;

            return {
                statusCode: 200,
                title: `${author.name} | ${env.SITE_NAME}`,
                description,
                canonicalUrl: url,
                robots: "profile",
                robotsMeta: "index,follow",
                ogType: "profile",
                image,
                imageAlt: author.profileImage?.altText || author.name,
                structuredData: {
                    "@context": "https://schema.org",
                    "@type": "ProfilePage",
                    mainEntity: {
                        "@type": "Person",
                        name: author.name,
                        description,
                        url
                    }
                },
                noscriptHtml: `<main><h1>${escapeHtml(author.name)}</h1><p>${escapeHtml(description)}</p></main>`
            };
        }

        return {
            statusCode: 404,
            title: `Page not found | ${env.SITE_NAME}`,
            description: "The page you requested could not be found.",
            canonicalUrl: null,
            robots: "noindex,follow",
            ogType: "website",
            image: defaultImage,
            structuredData: null,
            noscriptHtml: `<main><h1>Page not found</h1></main>`
        };
    }

    renderHtmlWithSeo(templateHtml, meta) {
        const cleaned = templateHtml
            .replace(/<title>[\s\S]*?<\/title>/gi, "")
            .replace(/<meta[^>]+name=["'](?:description|keywords|robots|twitter:[^"']+)["'][^>]*>/gi, "")
            .replace(/<meta[^>]+property=["'](?:og:[^"']+|article:[^"']+)["'][^>]*>/gi, "")
            .replace(/<link[^>]+rel=["']canonical["'][^>]*>/gi, "")
            .replace(/<link[^>]+type=["']application\/rss\+xml["'][^>]*>/gi, "")
            .replace(/<script[^>]+data-seo-schema[^>]*>[\s\S]*?<\/script>/gi, "");

        const robotsValue = meta.robotsMeta || meta.robots || "index,follow";
        const tags = [
            `<title>${escapeHtml(meta.title || DEFAULT_TITLE)}</title>`,
            meta.description ? `<meta name="description" content="${escapeHtml(meta.description)}" />` : "",
            meta.keywords ? `<meta name="keywords" content="${escapeHtml(meta.keywords)}" />` : "",
            `<meta name="robots" content="${escapeHtml(robotsValue)}" />`,
            meta.canonicalUrl ? `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />` : "",
            `<link rel="alternate" type="application/rss+xml" title="${escapeHtml(env.SITE_NAME)} RSS Feed" href="${escapeHtml(toAbsoluteUrl("/rss.xml"))}" />`,
            `<meta property="og:site_name" content="${escapeHtml(env.SITE_NAME)}" />`,
            `<meta property="og:locale" content="en_US" />`,
            `<meta property="og:type" content="${escapeHtml(meta.ogType || "website")}" />`,
            `<meta property="og:title" content="${escapeHtml(meta.title || DEFAULT_TITLE)}" />`,
            meta.description ? `<meta property="og:description" content="${escapeHtml(meta.description)}" />` : "",
            meta.canonicalUrl ? `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />` : "",
            meta.image ? `<meta property="og:image" content="${escapeHtml(meta.image)}" />` : "",
            meta.imageAlt ? `<meta property="og:image:alt" content="${escapeHtml(meta.imageAlt)}" />` : "",
            meta.publishedTime ? `<meta property="article:published_time" content="${escapeHtml(meta.publishedTime)}" />` : "",
            meta.modifiedTime ? `<meta property="article:modified_time" content="${escapeHtml(meta.modifiedTime)}" />` : "",
            meta.section ? `<meta property="article:section" content="${escapeHtml(meta.section)}" />` : "",
            ...(meta.articleTags || []).map(
                (tag) => `<meta property="article:tag" content="${escapeHtml(tag)}" />`
            ),
            `<meta name="twitter:card" content="${meta.image ? "summary_large_image" : "summary"}" />`,
            `<meta name="twitter:title" content="${escapeHtml(meta.title || DEFAULT_TITLE)}" />`,
            meta.description ? `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />` : "",
            meta.image ? `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />` : "",
            meta.structuredData
                ? `<script type="application/ld+json" data-seo-schema="true">${escapeJsonForHtml(meta.structuredData)}</script>`
                : ""
        ]
            .filter(Boolean)
            .join("\n    ");

        let output = cleaned.replace("</head>", `    ${tags}\n  </head>`);
        if (meta.noscriptHtml) {
            output = output.replace("</body>", `  <noscript>\n${meta.noscriptHtml}\n  </noscript>\n  </body>`);
        }
        return output;
    }
}

export default new SeoService();
