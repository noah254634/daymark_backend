import Article from "../articles/article.model.js";
import Comment from "../comments/comments.model.js";
import Media from "../media/media.model.js";
import Newsletter from "../newsletters/newsletter.model.js";
import User from "../users/user.model.js";

const ARTICLE_STATUSES = ["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"];
const COMMENT_STATUSES = ["PENDING", "APPROVED", "REJECTED", "SPAM"];
const NEWSLETTER_STATUSES = ["PENDING", "ACTIVE", "UNSUBSCRIBED"];
const USER_ROLES = ["SUPER_ADMIN", "ADMIN", "EDITOR", "JOURNALIST"];

const countByStatus = (rows, statuses) =>
    Object.fromEntries(statuses.map((status) => [
        status,
        rows.find((row) => row._id === status)?.count ?? 0
    ]));

class DashboardService {
    async getSummary() {
        const [
            articleRows,
            commentRows,
            staffRows,
            mediaRows,
            newsletterRows,
            recentArticles,
            reviewQueue,
            topArticles
        ] = await Promise.all([
            Article.aggregate([
                {
                    $group: {
                        _id: "$status",
                        count: { $sum: 1 },
                        views: { $sum: { $ifNull: ["$viewCount", 0] } },
                        uniqueReaders: { $sum: { $ifNull: ["$uniqueReaderCount", 0] } },
                        readSeconds: { $sum: { $ifNull: ["$totalReadSeconds", 0] } },
                        readSessions: { $sum: { $ifNull: ["$readSessionCount", 0] } }
                    }
                }
            ]),
            Comment.aggregate([
                { $group: { _id: "$status", count: { $sum: 1 } } }
            ]),
            User.aggregate([
                {
                    $group: {
                        _id: "$role",
                        count: { $sum: 1 },
                        active: { $sum: { $cond: ["$isActive", 1, 0] } }
                    }
                }
            ]),
            Media.aggregate([
                {
                    $group: {
                        _id: null,
                        count: { $sum: 1 },
                        active: { $sum: { $cond: ["$isActive", 1, 0] } },
                        sizeBytes: { $sum: { $ifNull: ["$sizeBytes", 0] } }
                    }
                }
            ]),
            Newsletter.aggregate([
                { $group: { _id: "$status", count: { $sum: 1 } } }
            ]),
            Article.find()
                .select("title slug status viewCount uniqueReaderCount totalReadSeconds readSessionCount createdAt updatedAt author")
                .populate("author", "name slug")
                .sort({ updatedAt: -1 })
                .limit(8)
                .lean(),
            Article.find({ status: "IN_REVIEW" })
                .select("title slug status updatedAt author")
                .populate("author", "name slug")
                .sort({ updatedAt: 1 })
                .limit(8)
                .lean(),
            Article.find({ status: "PUBLISHED" })
                .select("title slug viewCount uniqueReaderCount totalReadSeconds readSessionCount publishedAt")
                .sort({ viewCount: -1, publishedAt: -1 })
                .limit(5)
                .lean()
        ]);

        const articleStatuses = countByStatus(articleRows, ARTICLE_STATUSES);
        const commentStatuses = countByStatus(commentRows, COMMENT_STATUSES);
        const newsletterStatuses = countByStatus(newsletterRows, NEWSLETTER_STATUSES);
        const staffByRole = countByStatus(
            staffRows.map((row) => ({ _id: row._id, count: row.count })),
            USER_ROLES
        );
        const totalStaff = staffRows.reduce((total, row) => total + row.count, 0);
        const activeStaff = staffRows.reduce((total, row) => total + row.active, 0);
        const mediaSummary = mediaRows[0] ?? { count: 0, active: 0, sizeBytes: 0 };
        const totalViews = articleRows.reduce((total, row) => total + row.views, 0);
        const totalUniqueReaders = articleRows.reduce((total, row) => total + row.uniqueReaders, 0);
        const totalReadSeconds = articleRows.reduce((total, row) => total + row.readSeconds, 0);
        const totalReadSessions = articleRows.reduce((total, row) => total + row.readSessions, 0);
        const topViewedWithAverages = topArticles.map((article) => ({
            ...article,
            averageReadSeconds: article.readSessionCount
                ? Math.round((article.totalReadSeconds ?? 0) / article.readSessionCount)
                : 0
        }));

        return {
            content: {
                total: Object.values(articleStatuses).reduce((total, count) => total + count, 0),
                byStatus: articleStatuses,
                totalViews,
                totalUniqueReaders,
                totalReadSeconds,
                totalReadSessions,
                averageReadSeconds: totalReadSessions
                    ? Math.round(totalReadSeconds / totalReadSessions)
                    : 0,
                recent: recentArticles,
                reviewQueue,
                topViewed: topViewedWithAverages
            },
            moderation: {
                total: Object.values(commentStatuses).reduce((total, count) => total + count, 0),
                byStatus: commentStatuses,
                pending: commentStatuses.PENDING
            },
            staff: {
                total: totalStaff,
                active: activeStaff,
                inactive: totalStaff - activeStaff,
                byRole: staffByRole
            },
            newsletter: {
                total: Object.values(newsletterStatuses).reduce((total, count) => total + count, 0),
                byStatus: newsletterStatuses,
                active: newsletterStatuses.ACTIVE
            },
            media: {
                total: mediaSummary.count,
                active: mediaSummary.active,
                sizeBytes: mediaSummary.sizeBytes
            }
        };
    }
}

export default new DashboardService();
