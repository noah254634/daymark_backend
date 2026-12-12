import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import env from "../../config/environment.js";
import seoService from "./seo.service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIST_DIR = path.resolve(__dirname, "../../../../daymark_frontend/dist");

export const getFrontendDistDir = () =>
    env.FRONTEND_DIST_PATH ? path.resolve(env.FRONTEND_DIST_PATH) : DEFAULT_DIST_DIR;

export const getRobotsTxt = asyncHandler(async (req, res) => {
    res.type("text/plain").send(seoService.getRobotsTxt());
});

export const getSitemapXml = asyncHandler(async (req, res) => {
    const xml = await seoService.getMainSitemapXml();
    res.set("Cache-Control", "public, max-age=900");
    res.type("application/xml").send(xml);
});

export const getNewsSitemapXml = asyncHandler(async (req, res) => {
    const xml = await seoService.getNewsSitemapXml();
    res.set("Cache-Control", "public, max-age=300");
    res.type("application/xml").send(xml);
});

export const getRssFeedXml = asyncHandler(async (req, res) => {
    const xml = await seoService.getRssFeedXml();
    res.set("Cache-Control", "public, max-age=600");
    res.type("application/rss+xml").send(xml);
});

export const getPageMeta = asyncHandler(async (req, res) => {
    const meta = await seoService.getPageSeoMetadata(req.query.path || "/");
    return res.status(meta.statusCode).json(new ApiResponse(meta.statusCode, "SEO metadata resolved", meta));
});

export const serveFrontendShell = async (req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) {
        return next();
    }

    const indexPath = path.join(getFrontendDistDir(), "index.html");
    let templateHtml;
    try {
        templateHtml = await fs.readFile(indexPath, "utf8");
    } catch {
        return next();
    }

    try {
        const meta = await seoService.getPageSeoMetadata(req.path);
        const html = seoService.renderHtmlWithSeo(templateHtml, meta);
        return res.status(meta.statusCode).type("text/html").send(html);
    } catch (err) {
        return next(err);
    }
};
