import env from "./environment.js";

const allowedOrigins = (env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const corsOptions = {
    origin: (origin, callback) => {
        // Allow mobile apps, curl, Postman, server-to-server requests with no origin
        if (!origin) return callback(null, true);

        if (env.NODE_ENV !== "production" || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        return callback(new Error("CORS policy: This origin is not authorized"));
    },
    credentials: true, // Required for httpOnly cookies across origins
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"]
};

export default corsOptions;
