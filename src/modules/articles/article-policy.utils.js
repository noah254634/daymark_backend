const PUBLISHING_ROLES = new Set(["ADMIN", "SUPER_ADMIN"]);
const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

export const getStatusForActor = (status, actor) => {
    const normalizedStatus = status.toUpperCase();
    if (normalizedStatus === "PUBLISHED" && !PUBLISHING_ROLES.has(actor?.role)) {
        return "IN_REVIEW";
    }
    return normalizedStatus;
};

export const canEditPublishedArticle = (actor, publishedAt, now = Date.now()) => {
    if (PUBLISHING_ROLES.has(actor?.role)) return true;
    const publishedAtTime = publishedAt instanceof Date
        ? publishedAt.getTime()
        : Date.parse(publishedAt);
    return Number.isFinite(publishedAtTime) && now < publishedAtTime + EDIT_WINDOW_MS;
};
