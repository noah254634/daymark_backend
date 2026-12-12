import ApiError from "../../utils/ApiError.js";
import { isValidObjectId } from "../../utils/helpers.js";
import { MAX_ACTIVE_READ_SECONDS } from "./article-analytics.utils.js";

const ALLOWED_STATUSES = ["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"];
const ALLOWED_UPDATE_FIELDS = new Set([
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
]);

export const validateArticleId = (req, res, next) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
        throw new ApiError(400, "Invalid article ID format");
    }
    next();
};

export const validateArticleTracking = (req, res, next) => {
    const { sessionId, activeSeconds } = req.body ?? {};

    if (
        typeof sessionId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
    ) {
        throw new ApiError(400, "A valid reading session ID is required");
    }

    if (
        !Number.isInteger(activeSeconds) ||
        activeSeconds < 0 ||
        activeSeconds > MAX_ACTIVE_READ_SECONDS
    ) {
        throw new ApiError(
            400,
            `Active reading time must be between 0 and ${MAX_ACTIVE_READ_SECONDS} seconds`
        );
    }

    next();
};

const validateSeoFields = (seo) => {
    if (seo === undefined) return;
    if (!seo || typeof seo !== "object" || Array.isArray(seo)) {
        throw new ApiError(400, "Article seo must be a JSON object");
    }
    if (seo.metaTitle !== undefined && (typeof seo.metaTitle !== "string" || seo.metaTitle.trim().length > 70)) {
        throw new ApiError(400, "SEO meta title must be a string of at most 70 characters");
    }
    if (
        seo.metaDescription !== undefined &&
        (typeof seo.metaDescription !== "string" || seo.metaDescription.trim().length > 170)
    ) {
        throw new ApiError(400, "SEO meta description must be a string of at most 170 characters");
    }
    if (
        seo.keywords !== undefined &&
        (!Array.isArray(seo.keywords) || seo.keywords.some((kw) => typeof kw !== "string"))
    ) {
        throw new ApiError(400, "SEO keywords must be an array of strings");
    }
};

const validateTagsField = (tags) => {
    if (tags === undefined) return;
    if (!Array.isArray(tags)) {
        throw new ApiError(400, "Article tags must be an array");
    }
    const hasInvalidTag = tags.some(
        (tag) => typeof tag !== "string" || tag.trim().length === 0 || tag.trim().length > 60
    );
    if (hasInvalidTag) {
        throw new ApiError(400, "Each tag must be a non-empty string up to 60 characters");
    }
};

export const validateCreateArticle = (req, res, next) => {
    const { title, excerpt, content, category, author, seo, tags } = req.body;

    if (!title || typeof title !== "string" || title.trim().length < 5) {
        throw new ApiError(400, "Article title must be at least 5 characters long");
    }

    if (!excerpt || typeof excerpt !== "string" || excerpt.trim().length === 0) {
        throw new ApiError(400, "Article excerpt is required");
    }

    if (!content) {
        throw new ApiError(400, "Article content is required");
    }

    if (!category || !isValidObjectId(category)) {
        throw new ApiError(400, "A valid category ID is required");
    }

    // Author can be passed explicitly or inferred from authenticated user's author profile
    if (author && !isValidObjectId(author)) {
        throw new ApiError(400, "Invalid author ID format");
    }

    if (req.body.status && !ALLOWED_STATUSES.includes(req.body.status)) {
        throw new ApiError(400, `Invalid article status. Allowed: ${ALLOWED_STATUSES.join(", ")}`);
    }

    validateSeoFields(seo);
    validateTagsField(tags);

    next();
};

export const validateUpdateArticle = (req, res, next) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        throw new ApiError(400, "Article update must be a JSON object");
    }

    const unsupportedField = Object.keys(req.body).find((field) => !ALLOWED_UPDATE_FIELDS.has(field));
    if (unsupportedField) {
        throw new ApiError(400, `Unsupported article update field: ${unsupportedField}`);
    }

    const { title, category, status, seo, tags } = req.body;

    if (title !== undefined && (typeof title !== "string" || title.trim().length < 5)) {
        throw new ApiError(400, "Article title must be at least 5 characters long");
    }

    if (category !== undefined && !isValidObjectId(category)) {
        throw new ApiError(400, "Invalid category ID format");
    }

    if (status !== undefined && !ALLOWED_STATUSES.includes(status)) {
        throw new ApiError(400, `Invalid article status. Allowed: ${ALLOWED_STATUSES.join(", ")}`);
    }

    validateSeoFields(seo);
    validateTagsField(tags);

    next();
};

export const validateArticleStatus = (req, res, next) => {
    const { status } = req.body;
    if (!status || !ALLOWED_STATUSES.includes(status.toUpperCase())) {
        throw new ApiError(400, `Status must be one of: ${ALLOWED_STATUSES.join(", ")}`);
    }
    next();
};
