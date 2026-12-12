import express from "express";
import {
    getRobotsTxt,
    getSitemapXml,
    getNewsSitemapXml,
    getRssFeedXml,
    getPageMeta
} from "./seo.controller.js";

const router = express.Router();

export const seoCrawlRouter = express.Router();
seoCrawlRouter.get("/robots.txt", getRobotsTxt);
seoCrawlRouter.get("/sitemap.xml", getSitemapXml);
seoCrawlRouter.get("/news-sitemap.xml", getNewsSitemapXml);
seoCrawlRouter.get("/rss.xml", getRssFeedXml);

router.get("/meta", getPageMeta);

export default router;
