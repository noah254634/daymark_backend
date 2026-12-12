import fs from "node:fs";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";

import corsOptions from "./config/cors.js";
import apiRoutes from "./routes/index.js";
import { seoCrawlRouter } from "./modules/seo/seo.routes.js";
import { getFrontendDistDir, serveFrontendShell } from "./modules/seo/seo.controller.js";
import errorHandler from "./middleware/errorHandler.js";
import notFound from "./middleware/notFound.js";

const app = express();

// Security
app.use(
    helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
                fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
                imgSrc: ["'self'", "data:", "blob:", "https:"],
                connectSrc: ["'self'", "https:"]
            }
        }
    })
);

// Cross-origin configuration with credentials enabled
app.use(cors(corsOptions));

// Cookie parsing
app.use(cookieParser());

// Request logging
app.use(morgan("dev"));

// Request parsing
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// Search engine crawl & syndication endpoints
app.use("/", seoCrawlRouter);

// API routes
app.use("/api", apiRoutes);

// Health check
app.get("/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Daymark API is operational",
        data: {
            service: "Daymark Backend",
            version: "1.0.0",
            environment: process.env.NODE_ENV
        },
        meta: null
    });
});

// Serve built frontend with per-route SEO meta & JSON-LD when dist exists
const frontendDistDir = getFrontendDistDir();
if (fs.existsSync(frontendDistDir)) {
    app.use(express.static(frontendDistDir, { index: false }));
    app.use(serveFrontendShell);
}

// Handle unknown routes
app.use(notFound);

// Global error handler (must remain last)
app.use(errorHandler);

export default app;
