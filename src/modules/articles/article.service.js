import Article from "./article.model.js";
import Author from "../authors/author.model.js";
import Category from "../categories/category.model.js";
import User from "../users/user.model.js";
import ApiError from "../../utils/ApiError.js";
import { parsePagination, buildPaginationMeta, slugify, isValidObjectId } from "../../utils/helpers.js";
import {
    canEditPublishedArticle,
    getStatusForActor
} from "./article-policy.utils.js";

const ALLOWED_UPDATE_FIELDS = [
    "title",
    "slug",
    "excerpt",
    "content",
    "author",
    "byline",
    "contributors",
    "category",
    "tags",
    "featuredImage",
    "status",
    "isFeatured",
    "isBreaking",
    "publishedAt",
    "scheduledAt",
    "readingTimeMinutes",
    "seo"
];

const calculateReadingTime = (content) => {
    let text = "";
    if (typeof content === "string") {
        text = content;
    } else if (typeof content === "object" && content !== null) {
        text = JSON.stringify(content);
    }
    const words = text.trim().split(/\s+/).length;
    return Math.max(1, Math.ceil(words / 200));
};

const DEFAULT_PUBLIC_BYLINE = "Daymark Editorial";

const toPublicArticle = (article) => {
    const data = article?.toObject ? article.toObject() : article;
    const publicArticle = { ...data };
    delete publicArticle.author;
    delete publicArticle.contributors;
    delete publicArticle.createdBy;
    delete publicArticle.updatedBy;
    return {
        ...publicArticle,
        byline: publicArticle.byline || DEFAULT_PUBLIC_BYLINE
    };
};

class ArticleService {
    async getAllArticles(query) {
        return this.listArticles(query, { includeUnpublished: false });
    }

    async getManagedArticles(query, user) {
        return this.listArticles(query, { includeUnpublished: true, user });
    }

    async listArticles(query, { includeUnpublished, user } = {}) {
        const { page, limit, skip } = parsePagination(query);
        const filter = includeUnpublished ? {} : { status: "PUBLISHED" };

        if (includeUnpublished && query.status) {
            filter.status = query.status.toUpperCase();
        }

        if (includeUnpublished && user?.role === "JOURNALIST") {
            filter.createdBy = user._id;
        }

        if (query.category) {
            if (isValidObjectId(query.category)) {
                filter.category = query.category;
            } else {
                const cat = await Category.findOne({ slug: query.category.toLowerCase() });
                if (cat) filter.category = cat._id;
            }
        }

        if (query.tag && isValidObjectId(query.tag)) {
            filter.tags = query.tag;
        }

        if (query.author && isValidObjectId(query.author)) {
            filter.author = query.author;
        }

        if (
            includeUnpublished &&
            user?.role !== "JOURNALIST" &&
            query.createdBy &&
            isValidObjectId(query.createdBy)
        ) {
            filter.createdBy = query.createdBy;
        }

        if (query.isFeatured !== undefined) {
            filter.isFeatured = query.isFeatured === "true";
        }

        if (query.isBreaking !== undefined) {
            filter.isBreaking = query.isBreaking === "true";
        }

        if (query.search) {
            filter.$or = [
                { title: { $regex: query.search, $options: "i" } },
                { excerpt: { $regex: query.search, $options: "i" } }
            ];
        }

        const sortField = query.sortBy || "publishedAt";
        const sortOrder = query.order === "asc" ? 1 : -1;
        const sortOptions = { [sortField]: sortOrder, createdAt: -1 };

        const articlesQuery = Article.find(filter)
            .populate("category", "name slug")
            .populate("tags", "name slug")
            .populate("featuredImage", "publicUrl altText caption")
            .sort(sortOptions)
            .skip(skip)
            .limit(limit);
        if (includeUnpublished) {
            articlesQuery.populate("author", "name slug profileImage biography");
        } else {
            articlesQuery.select("-author -contributors");
        }

        const [articles, total] = await Promise.all([
            articlesQuery.lean(),
            Article.countDocuments(filter)
        ]);

        const meta = buildPaginationMeta(total, page, limit);
        return {
            articles: includeUnpublished ? articles : articles.map(toPublicArticle),
            meta
        };
    }

    async getBreakingNews(limitParam = 5) {
        const limit = Math.min(20, Math.max(1, parseInt(limitParam, 10) || 5));

        const articles = await Article.find({
            status: "PUBLISHED",
            isBreaking: true
        })
            .select("title slug excerpt byline publishedAt readingTimeMinutes category featuredImage")
            .populate("category", "name slug")
            .populate("featuredImage", "publicUrl altText")
            .sort({ publishedAt: -1 })
            .limit(limit)
            .lean();
        return articles.map(toPublicArticle);
    }

    async getFeaturedArticles(limitParam = 6) {
        const limit = Math.min(20, Math.max(1, parseInt(limitParam, 10) || 6));

        const articles = await Article.find({
            status: "PUBLISHED",
            isFeatured: true
        })
            .select("-author -contributors")
            .populate("category", "name slug")
            .populate("tags", "name slug")
            .populate("featuredImage", "publicUrl altText caption")
            .sort({ publishedAt: -1 })
            .limit(limit)
            .lean();
        return articles.map(toPublicArticle);
    }

    async getArticleByIdOrSlug(idOrSlug) {
        const query = isValidObjectId(idOrSlug)
            ? { _id: idOrSlug, status: "PUBLISHED" }
            : { slug: idOrSlug.toLowerCase(), status: "PUBLISHED" };

        const article = await Article.findOne(query)
            .select("-author -contributors -createdBy -updatedBy")
            .populate("category", "name slug description")
            .populate("tags", "name slug")
            .populate("featuredImage", "publicUrl altText caption width height");

        if (!article) {
            throw new ApiError(404, "Article not found");
        }

        return toPublicArticle(article);
    }

    async getManagedArticleByIdOrSlug(idOrSlug, user) {
        const query = isValidObjectId(idOrSlug)
            ? { _id: idOrSlug }
            : { slug: idOrSlug.toLowerCase() };

        if (user.role === "JOURNALIST") {
            query.createdBy = user._id;
        }

        const article = await Article.findOne(query)
            .populate("author", "name slug profileImage biography socialLinks")
            .populate("contributors", "name slug profileImage")
            .populate("category", "name slug description")
            .populate("tags", "name slug")
            .populate("featuredImage", "publicUrl altText caption width height")
            .populate("createdBy", "name email")
            .populate("updatedBy", "name email");

        if (!article) {
            throw new ApiError(404, "Article not found");
        }

        return article;
    }

    async createArticle(data, actor) {
        const userId = actor?._id;
        const {
            title,
            slug,
            excerpt,
            content,
            author,
            contributors,
            category,
            tags,
            featuredImage,
            status,
            isFeatured,
            isBreaking,
            publishedAt,
            scheduledAt,
            readingTimeMinutes,
            seo
        } = data;

        // Resolve author: use passed author or find author profile for current user
        let authorId = author;
        if (!authorId && userId) {
            const authorProfile = await Author.findOne({ user: userId });
            if (authorProfile) authorId = authorProfile._id;
            if (!authorProfile) {
                const user = await User.findById(userId).select("name");
                if (user) {
                    const baseSlug = slugify(user.name);
                    let authorSlug = baseSlug;
                    let suffix = 2;

                    while (await Author.exists({ slug: authorSlug })) {
                        authorSlug = `${baseSlug}-${suffix}`;
                        suffix += 1;
                    }

                    const newAuthor = await Author.create({
                        user: userId,
                        name: user.name,
                        slug: authorSlug
                    });
                    authorId = newAuthor._id;
                }
            }
        }

        if (!authorId) {
            throw new ApiError(400, "Author is required. Provide an author ID or create an Author profile first");
        }

        const finalSlug = slug ? slugify(slug) : slugify(title);
        const existing = await Article.findOne({ slug: finalSlug });
        if (existing) {
            throw new ApiError(409, `Article with slug '${finalSlug}' already exists`);
        }

        const finalReadingTime = readingTimeMinutes || calculateReadingTime(content);
        const articleStatus = getStatusForActor(status || "DRAFT", actor);
        let finalPublishedAt = publishedAt || null;

        if (articleStatus === "PUBLISHED" && !finalPublishedAt) {
            finalPublishedAt = new Date();
        }

        const article = await Article.create({
            title,
            slug: finalSlug,
            excerpt,
            content,
            author: authorId,
            contributors: contributors || [],
            category,
            tags: tags || [],
            featuredImage: featuredImage || null,
            status: articleStatus,
            isFeatured: isFeatured || false,
            isBreaking: isBreaking || false,
            publishedAt: finalPublishedAt,
            scheduledAt: scheduledAt || null,
            readingTimeMinutes: finalReadingTime,
            seo: seo || {},
            createdBy: userId
        });

        return await Article.findById(article._id)
            .populate("author", "name slug profileImage")
            .populate("category", "name slug")
            .populate("tags", "name slug")
            .populate("featuredImage", "publicUrl altText");
    }

    async updateArticle(id, data, actor) {
        if (!data || typeof data !== "object" || Array.isArray(data)) {
            throw new ApiError(400, "Article update must be a JSON object");
        }

        const unsupportedField = Object.keys(data).find(
            (field) => !ALLOWED_UPDATE_FIELDS.includes(field)
        );
        if (unsupportedField) {
            throw new ApiError(400, `Unsupported article update field: ${unsupportedField}`);
        }

        const filter = { _id: id };
        if (actor?.role === "JOURNALIST") {
            filter.createdBy = actor._id;
        }

        const currentArticle = await Article.findOne(filter).select("status publishedAt");
        if (!currentArticle) {
            throw new ApiError(404, "Article not found");
        }
        if (
            (currentArticle.status === "PUBLISHED" || currentArticle.publishedAt) &&
            !canEditPublishedArticle(actor, currentArticle.publishedAt)
        ) {
            throw new ApiError(403, "The editor edit window has expired. Ask an admin to make changes.");
        }

        const updates = {};
        for (const field of ALLOWED_UPDATE_FIELDS) {
            if (Object.prototype.hasOwnProperty.call(data, field)) {
                updates[field] = data[field];
            }
        }

        if (updates.status) {
            updates.status = getStatusForActor(updates.status, actor);
        }

        if (updates.slug) {
            updates.slug = slugify(updates.slug);
            const duplicate = await Article.findOne({ slug: updates.slug, _id: { $ne: id } });
            if (duplicate) {
                throw new ApiError(409, `Article with slug '${updates.slug}' already exists`);
            }
        }

        if (updates.content && !updates.readingTimeMinutes) {
            updates.readingTimeMinutes = calculateReadingTime(updates.content);
        }

        if (actor?._id) {
            updates.updatedBy = actor._id;
        }

        if (updates.status === "PUBLISHED") {
            const current = await Article.findOne(filter).select("publishedAt");
            if (current && !current.publishedAt && !updates.publishedAt) {
                updates.publishedAt = new Date();
            }
        }

        const article = await Article.findOneAndUpdate(filter, updates, {
            new: true,
            runValidators: true
        })
            .populate("author", "name slug profileImage")
            .populate("category", "name slug")
            .populate("tags", "name slug")
            .populate("featuredImage", "publicUrl altText");

        if (!article) {
            throw new ApiError(404, "Article not found");
        }

        return article;
    }

    async updateStatus(id, status, actor) {
        const currentArticle = await Article.findById(id).select("status publishedAt");
        if (!currentArticle) {
            throw new ApiError(404, "Article not found");
        }
        if (
            (currentArticle.status === "PUBLISHED" || currentArticle.publishedAt) &&
            !canEditPublishedArticle(actor, currentArticle.publishedAt)
        ) {
            throw new ApiError(403, "The editor edit window has expired. Ask an admin to make changes.");
        }

        const updates = { status: getStatusForActor(status, actor) };
        if (actor?._id) updates.updatedBy = actor._id;

        if (updates.status === "PUBLISHED" && !currentArticle.publishedAt) {
            updates.publishedAt = new Date();
        }

        const article = await Article.findByIdAndUpdate(id, updates, {
            new: true,
            runValidators: true
        })
            .populate("author", "name slug")
            .populate("category", "name slug");

        if (!article) {
            throw new ApiError(404, "Article not found");
        }

        return article;
    }

    async archiveArticle(id, actor) {
        return this.updateStatus(id, "ARCHIVED", actor);
    }
}

export default new ArticleService();
