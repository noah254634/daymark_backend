import mongoose from "mongoose";
import Article from "./article.model.js";
import ArticleReader from "./article-reader.model.js";
import ArticleReadSession from "./article-read-session.model.js";
import ApiError from "../../utils/ApiError.js";
import { getAcceptedReadSeconds } from "./article-analytics.utils.js";

const SESSION_RETENTION_DAYS = 90;

class ArticleAnalyticsService {
    async recordVisit(articleId, { viewerKey, sessionId, activeSeconds }) {
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const transaction = await mongoose.startSession();

            try {
                let result;
                await transaction.withTransaction(async () => {
                    const article = await Article.findOne({
                        _id: articleId,
                        status: "PUBLISHED"
                    })
                        .select("viewCount uniqueReaderCount totalReadSeconds readSessionCount")
                        .session(transaction)
                        .lean();

                    if (!article) {
                        throw new ApiError(404, "Article not found");
                    }

                    const visitFilter = { article: articleId, sessionId };
                    const visitResult = await ArticleReadSession.updateOne(
                        visitFilter,
                        {
                            $setOnInsert: {
                                article: articleId,
                                sessionId,
                                viewerKey,
                                activeSeconds: 0,
                                lastProgressAt: new Date(),
                                expiresAt: new Date()
                            }
                        },
                        { upsert: true, session: transaction }
                    );
                    const isNewVisit = visitResult.upsertedCount === 1;

                    const currentVisit = await ArticleReadSession.findOne(visitFilter)
                        .session(transaction)
                        .lean();

                    if (!currentVisit) {
                        throw new Error("Could not initialize article reading session");
                    }

                    const readerResult = await ArticleReader.updateOne(
                        { article: articleId, viewerKey: currentVisit.viewerKey },
                        {
                            $setOnInsert: {
                                article: articleId,
                                viewerKey: currentVisit.viewerKey,
                                firstViewedAt: new Date()
                            }
                        },
                        { upsert: true, session: transaction }
                    );
                    const isNewReader = readerResult.upsertedCount === 1;

                    const now = new Date();
                    const nextActiveSeconds = getAcceptedReadSeconds(
                        currentVisit.activeSeconds,
                        activeSeconds,
                        now.getTime() - new Date(currentVisit.lastProgressAt).getTime()
                    );
                    const addedSeconds = nextActiveSeconds - currentVisit.activeSeconds;
                    const expiresAt = new Date(
                        now.getTime() + SESSION_RETENTION_DAYS * 24 * 60 * 60 * 1000
                    );

                    const sessionUpdates = {
                        activeSeconds: nextActiveSeconds,
                        expiresAt
                    };
                    if (addedSeconds > 0) sessionUpdates.lastProgressAt = now;

                    await ArticleReadSession.updateOne(
                        visitFilter,
                        { $set: sessionUpdates },
                        { session: transaction }
                    );

                    const increments = {};
                    if (isNewVisit) {
                        increments.viewCount = 1;
                        increments.readSessionCount = 1;
                    }
                    if (isNewReader) increments.uniqueReaderCount = 1;
                    if (addedSeconds > 0) increments.totalReadSeconds = addedSeconds;

                    if (Object.keys(increments).length > 0) {
                        const articleUpdate = await Article.updateOne(
                            { _id: articleId, status: "PUBLISHED" },
                            { $inc: increments },
                            { session: transaction }
                        );
                        if (articleUpdate.matchedCount !== 1) {
                            throw new ApiError(404, "Article not found");
                        }
                    }

                    result = {
                        counted: true,
                        activeSeconds: nextActiveSeconds,
                        viewCount: (article.viewCount ?? 0) + (increments.viewCount ?? 0),
                        uniqueReaderCount:
                            (article.uniqueReaderCount ?? 0) + (increments.uniqueReaderCount ?? 0),
                        totalReadSeconds:
                            (article.totalReadSeconds ?? 0) + (increments.totalReadSeconds ?? 0),
                        readSessionCount:
                            (article.readSessionCount ?? 0) + (increments.readSessionCount ?? 0)
                    };
                });

                return result;
            } catch (error) {
                if (error?.code === 11000 && attempt === 0) {
                    continue;
                }
                throw error;
            } finally {
                await transaction.endSession();
            }
        }

        throw new Error("Could not record article analytics");
    }
}

export default new ArticleAnalyticsService();
