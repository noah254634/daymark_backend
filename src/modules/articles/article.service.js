import Article from "./article.model.js";
import Author from "../authors/author.model.js";
import Category from "../categories/category.model.js";
import Tag from "../tags/tags.model.js";
import Media from "../media/media.model.js";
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

const EDITOR_DRAFT_UPDATE_FIELDS = new Set([
    "title",
    "slug",
    "excerpt",
    "content",
    "category",
    "tags",
    "featuredImage",
    "status"
]);

const EDITOR_CREATE_FIELDS = new Set([
    "title",
    "slug",
    "excerpt",
    "content",
    "category",
    "tags",
    "featuredImage",
    "status"
]);

const isOwnArticleRole = (role) => ["EDITOR", "JOURNALIST"].includes(role);

const toEditorSubmissionSummary = (article) => {
    const data = article?.toObject ? article.toObject() : article;
    return {
        _id: data._id,
        title: data.title,
        slug: data.slug,
        status: data.status,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt
    };
};

const validateFeaturedImage = async (mediaId, actor) => {
    if (!mediaId) return;
    if (!isValidObjectId(mediaId)) {
        throw new ApiError(400, "Featured image must reference a valid media item");
    }

    const media = await Media.findById(mediaId).select("isActive publicUrl uploadedBy");
    if (!media || !media.isActive || !media.publicUrl) {
        throw new ApiError(400, "Featured image must be an active upload with a public URL");
    }

    if (
        !["SUPER_ADMIN", "ADMIN"].includes(actor?.role) &&
        media.uploadedBy.toString() !== actor?._id?.toString()
    ) {
        throw new ApiError(403, "You can only attach your own uploaded media");
    }
};

const normalizeSeoInput = (seo) => {
    if (!seo || typeof seo !== "object") return {};
    return {
        metaTitle: typeof seo.metaTitle === "string" ? seo.metaTitle.trim() : "",
        metaDescription: typeof seo.metaDescription === "string" ? seo.metaDescription.trim() : "",
        keywords: Array.isArray(seo.keywords)
            ? [...new Set(seo.keywords.map((kw) => kw.trim()).filter(Boolean))]
            : []
    };
};

const resolveTagIds = async (tagsInput) => {
    if (!Array.isArray(tagsInput)) return [];

    const resolvedIds = [];
    const seenIds = new Set();

    for (const rawTag of tagsInput) {
        if (typeof rawTag !== "string") continue;
        const trimmed = rawTag.trim();
        if (!trimmed) continue;

        if (isValidObjectId(trimmed)) {
            if (!seenIds.has(trimmed)) {
                seenIds.add(trimmed);
                resolvedIds.push(trimmed);
            }
            continue;
        }

        const tagSlug = slugify(trimmed);
        if (!tagSlug) continue;

        let tagDoc = await Tag.findOne({ slug: tagSlug }).select("_id").lean();
        if (!tagDoc) {
            try {
                tagDoc = await Tag.create({ name: trimmed, slug: tagSlug, isActive: true });
            } catch (err) {
                if (err?.code === 11000) {
                    tagDoc = await Tag.findOne({ slug: tagSlug }).select("_id").lean();
                } else {
                    throw err;
                }
            }
        }

        const idStr = tagDoc?._id?.toString();
        if (idStr && !seenIds.has(idStr)) {
            seenIds.add(idStr);
            resolvedIds.push(tagDoc._id);
        }
    }

    return resolvedIds;
};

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
    delete publicArticle.viewCount;
    delete publicArticle.uniqueReaderCount;
    delete publicArticle.totalReadSeconds;
    delete publicArticle.readSessionCount;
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

        if (includeUnpublished && isOwnArticleRole(user?.role)) {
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

        if (query.tag) {
            if (isValidObjectId(query.tag)) {
                filter.tags = query.tag;
            } else {
                const tag = await Tag.findOne({ slug: query.tag.toLowerCase() })
                    .select("_id")
                    .lean();
                if (tag) filter.tags = tag._id;
                else filter._id = null;
            }
        }

        if (query.author && isValidObjectId(query.author)) {
            filter.author = query.author;
        }

        if (
            includeUnpublished &&
            !isOwnArticleRole(user?.role) &&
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
            .sort(sortOptions)
            .skip(skip)
            .limit(limit);
        if (includeUnpublished) {
            if (user?.role === "EDITOR") {
                articlesQuery.select("_id title slug status createdAt updatedAt");
            } else {
                articlesQuery
                    .populate("author", "name slug profileImage biography")
                    .populate("category", "name slug")
                    .populate("tags", "name slug")
                    .populate("featuredImage", "publicUrl altText caption");
            }
        } else {
            articlesQuery
                .select("-author -contributors")
                .populate("category", "name slug")
                .populate("tags", "name slug")
                .populate("featuredImage", "publicUrl altText caption");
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

        if (isOwnArticleRole(user.role)) {
            query.createdBy = user._id;
        }

        let articleQuery = Article.findOne(query)
            .populate("category", "name slug description")
            .populate("tags", "name slug")
            .populate("featuredImage", "publicUrl altText caption width height");

        if (user.role !== "EDITOR") {
            articleQuery = articleQuery
                .populate("author", "name slug profileImage biography socialLinks")
                .populate("contributors", "name slug profileImage")
                .populate("createdBy", "name email")
                .populate("updatedBy", "name email");
        }

        const article = await articleQuery;

        if (!article) {
            throw new ApiError(404, "Article not found");
        }

        if (user.role === "EDITOR" && article.status !== "DRAFT") {
            throw new ApiError(403, "Submitted articles are read-only. Editors may only edit their own drafts.");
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
        const isEditorSubmitter = actor?.role === "EDITOR";
        const editorStatus = status || "DRAFT";

        if (isEditorSubmitter) {
            const restrictedField = Object.keys(data).find(
                (field) => !EDITOR_CREATE_FIELDS.has(field)
            );
            if (restrictedField) {
                throw new ApiError(403, `Editors cannot set article field: ${restrictedField}`);
            }
            if (!["DRAFT", "IN_REVIEW"].includes(editorStatus.toUpperCase())) {
                throw new ApiError(403, "Editors may only create drafts or submit their own articles for review.");
            }
        }

        await validateFeaturedImage(featuredImage, actor);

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
        const articleStatus = isEditorSubmitter
            ? editorStatus.toUpperCase()
            : getStatusForActor(status || "DRAFT", actor);
        let finalPublishedAt = isEditorSubmitter ? null : publishedAt || null;

        if (articleStatus === "PUBLISHED" && !finalPublishedAt) {
            finalPublishedAt = new Date();
        }

        const resolvedTags = await resolveTagIds(tags);

        const article = await Article.create({
            title,
            slug: finalSlug,
            excerpt,
            content,
            author: authorId,
            contributors: isEditorSubmitter ? [] : contributors || [],
            category,
            tags: resolvedTags,
            featuredImage: featuredImage || null,
            status: articleStatus,
            isFeatured: isEditorSubmitter ? false : isFeatured || false,
            isBreaking: isEditorSubmitter ? false : isBreaking || false,
            publishedAt: finalPublishedAt,
            scheduledAt: isEditorSubmitter ? null : scheduledAt || null,
            readingTimeMinutes: finalReadingTime,
            seo: isEditorSubmitter ? {} : normalizeSeoInput(seo),
            createdBy: userId
        });

        const createdArticle = await Article.findById(article._id)
            .populate("author", "name slug profileImage")
            .populate("category", "name slug")
            .populate("tags", "name slug")
            .populate("featuredImage", "publicUrl altText");

        return isEditorSubmitter
            ? toEditorSubmissionSummary(createdArticle)
            : createdArticle;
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

        if (actor?.role === "EDITOR") {
            const restrictedField = Object.keys(data).find(
                (field) => !EDITOR_DRAFT_UPDATE_FIELDS.has(field)
            );
            if (restrictedField) {
                throw new ApiError(403, `Editors cannot update article field: ${restrictedField}`);
            }
            if (
                data.status &&
                !["DRAFT", "IN_REVIEW"].includes(data.status.toUpperCase())
            ) {
                throw new ApiError(403, "Editors may only save drafts or submit articles for review.");
            }
        }

        const filter = { _id: id };
        if (isOwnArticleRole(actor?.role)) {
            filter.createdBy = actor._id;
        }

        const currentArticle = await Article.findOne(filter).select("status publishedAt");
        if (!currentArticle) {
            throw new ApiError(404, "Article not found");
        }
        if (actor?.role === "EDITOR" && currentArticle.status !== "DRAFT") {
            throw new ApiError(403, "Submitted articles are read-only. Editors may only edit their own drafts.");
        }
        if (Object.prototype.hasOwnProperty.call(data, "featuredImage")) {
            await validateFeaturedImage(data.featuredImage, actor);
        }
        if (
            (currentArticle.status === "PUBLISHED" || currentArticle.publishedAt) &&
            !canEditPublishedArticle(actor, currentArticle.publishedAt)
        ) {
            throw new ApiError(403, "The editor edit window has expired. Ask an admin to make changes.");
        }

        const updates = {};
        const allowedFields = actor?.role === "EDITOR"
            ? EDITOR_DRAFT_UPDATE_FIELDS
            : ALLOWED_UPDATE_FIELDS;
        for (const field of allowedFields) {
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

        if (Object.prototype.hasOwnProperty.call(updates, "tags")) {
            updates.tags = await resolveTagIds(updates.tags);
        }

        if (Object.prototype.hasOwnProperty.call(updates, "seo")) {
            updates.seo = normalizeSeoInput(updates.seo);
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

        return actor?.role === "EDITOR"
            ? toEditorSubmissionSummary(article)
            : article;
    }

    async updateStatus(id, status, actor) {
        const filter = { _id: id };
        if (isOwnArticleRole(actor?.role)) {
            filter.createdBy = actor._id;
        }
        const currentArticle = await Article.findOne(filter).select("status publishedAt");
        if (!currentArticle) {
            throw new ApiError(404, "Article not found");
        }
        if (
            actor?.role === "EDITOR" &&
            (
                currentArticle.status !== "DRAFT" ||
                !["DRAFT", "IN_REVIEW"].includes(status.toUpperCase())
            )
        ) {
            throw new ApiError(403, "Editors may only submit their own drafts for review.");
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

        const article = await Article.findOneAndUpdate(filter, updates, {
            new: true,
            runValidators: true
        })
            .populate("author", "name slug")
            .populate("category", "name slug");

        if (!article) {
            throw new ApiError(404, "Article not found");
        }

        return actor?.role === "EDITOR"
            ? toEditorSubmissionSummary(article)
            : article;
    }

    async archiveArticle(id, actor) {
        return this.updateStatus(id, "ARCHIVED", actor);
    }
}

export default new ArticleService();
