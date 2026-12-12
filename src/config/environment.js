import { randomBytes } from "node:crypto";
import dotenv from "dotenv";

dotenv.config();

const NODE_ENV = process.env.NODE_ENV || "development";
const configuredJwtSecret = process.env.JWT_SECRET?.trim();

if (NODE_ENV === "production" && (!configuredJwtSecret || configuredJwtSecret.length < 32)) {
    throw new Error("JWT_SECRET must be set to at least 32 characters in production");
}

if (NODE_ENV !== "production" && !configuredJwtSecret) {
    console.warn(
        "JWT_SECRET is not configured. Development tokens will be invalidated when the server restarts."
    );
}

const jwtSecret = configuredJwtSecret || randomBytes(32).toString("hex");

const env = {
    PORT: process.env.PORT || 5000,
    NODE_ENV,
    SITE_NAME: process.env.SITE_NAME || "Daymark",
    SITE_URL: (process.env.SITE_URL || process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, ""),
    FRONTEND_DIST_PATH: process.env.FRONTEND_DIST_PATH || "",
    MONGO_URI: process.env.MONGO_URI,
    CORS_ORIGINS: process.env.CORS_ORIGINS || "",

    // Authentication
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",
    VIEWER_HASH_SECRET: process.env.VIEWER_HASH_SECRET || jwtSecret,

    // Cloudflare R2 Storage Configuration
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID || "",
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID || "",
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY || "",
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME || "",
    R2_PUBLIC_URL:
        process.env.R2_PUBLIC_URL ||
        process.env.R2_PUBLIC_DOMAIN ||
        ""
};

export default env;
