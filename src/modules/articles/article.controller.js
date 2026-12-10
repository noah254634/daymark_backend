import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { randomBytes } from "node:crypto";
import articleService from "./article.service.js";
import articleAnalyticsService from "./article-analytics.service.js";
import {
    createViewerKey,
    isAutomatedUserAgent
} from "./article-analytics.utils.js";
import { getVisitorCookieOptions } from "../../utils/auth.js";

export const getArticles = asyncHandler(async (req, res) => {
    const { articles, meta } = await articleService.getAllArticles(req.query);
    return res.status(200).json(new ApiResponse(200, "Articles retrieved successfully", articles, meta));
});

export const getManagedArticles = asyncHandler(async (req, res) => {
    const { articles, meta } = await articleService.getManagedArticles(req.query, req.user);
    return res.status(200).json(new ApiResponse(200, "Managed articles retrieved successfully", articles, meta));
});

export const getBreakingNews = asyncHandler(async (req, res) => {
    const articles = await articleService.getBreakingNews(req.query.limit);
    return res.status(200).json(new ApiResponse(200, "Breaking news retrieved successfully", articles));
});

export const getFeaturedArticles = asyncHandler(async (req, res) => {
    const articles = await articleService.getFeaturedArticles(req.query.limit);
    return res.status(200).json(new ApiResponse(200, "Featured articles retrieved successfully", articles));
});

export const getArticleByIdOrSlug = asyncHandler(async (req, res) => {
    const article = await articleService.getArticleByIdOrSlug(req.params.idOrSlug);
    return res.status(200).json(new ApiResponse(200, "Article retrieved successfully", article));
});

export const getManagedArticleByIdOrSlug = asyncHandler(async (req, res) => {
    const article = await articleService.getManagedArticleByIdOrSlug(req.params.idOrSlug, req.user);
    return res.status(200).json(new ApiResponse(200, "Managed article retrieved successfully", article));
});

export const recordArticleVisit = asyncHandler(async (req, res) => {
    if (isAutomatedUserAgent(req.get("user-agent"))) {
        return res.status(200).json(
            new ApiResponse(200, "Automated request was not counted", { counted: false })
        );
    }

    const cookieName = "daymark_visitor";
    let visitorId = req.cookies?.[cookieName];
    if (!visitorId || !/^[a-f0-9]{64}$/.test(visitorId)) {
        visitorId = randomBytes(32).toString("hex");
        res.cookie(cookieName, visitorId, getVisitorCookieOptions());
    }

    const identity = req.user
        ? `user:${req.user._id.toString()}`
        : `anonymous:${visitorId}`;
    const result = await articleAnalyticsService.recordVisit(req.params.id, {
        viewerKey: createViewerKey(identity),
        sessionId: req.body.sessionId,
        activeSeconds: req.body.activeSeconds
    });

    return res.status(200).json(
        new ApiResponse(200, "Article engagement recorded", result)
    );
});

export const createArticle = asyncHandler(async (req, res) => {
    const article = await articleService.createArticle(req.body, req.user);
    return res.status(201).json(new ApiResponse(201, "Article created successfully", article));
});

export const updateArticle = asyncHandler(async (req, res) => {
    const article = await articleService.updateArticle(req.params.id, req.body, req.user);
    return res.status(200).json(new ApiResponse(200, "Article updated successfully", article));
});

export const updateArticleStatus = asyncHandler(async (req, res) => {
    const article = await articleService.updateStatus(req.params.id, req.body.status, req.user);
    return res.status(200).json(new ApiResponse(200, "Article status updated successfully", article));
});

export const archiveArticle = asyncHandler(async (req, res) => {
    const article = await articleService.archiveArticle(req.params.id, req.user);
    return res.status(200).json(new ApiResponse(200, "Article archived successfully", article));
});
