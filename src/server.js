import app from "./app.js";
import connectDB from "./config/database.js";
import env from "./config/environment.js";
import Category from "./modules/categories/category.model.js";
import Media from "./modules/media/media.model.js";
import { getR2PublicUrl } from "./config/r2.js";

const DEFAULT_CATEGORIES = [
    { name: "World", slug: "world", description: "Global politics and international affairs", displayOrder: 1 },
    { name: "Africa", slug: "africa", description: "News and analysis across Africa", displayOrder: 2 },
    { name: "Tech & AI", slug: "tech", description: "Technology, innovation, and artificial intelligence", displayOrder: 3 },
    { name: "Markets & Economy", slug: "markets", description: "Markets, trade, business, and the economy", displayOrder: 4 },
    { name: "Climate & Energy", slug: "climate", description: "Climate, environment, and energy", displayOrder: 5 },
    { name: "Opinion", slug: "opinion", description: "Opinion, essays, and analysis", displayOrder: 6 }
];

const seedCategories = async () => {
    await Promise.all(
        DEFAULT_CATEGORIES.map((category) =>
            Category.updateOne(
                { slug: category.slug },
                {
                    $setOnInsert: {
                        ...category,
                        isActive: true
                    }
                },
                { upsert: true }
            )
        )
    );
};

const backfillR2PublicUrls = async () => {
    if (!env.R2_PUBLIC_URL) {
        console.warn("R2_PUBLIC_URL is not configured. Uploaded media will not receive a public URL.");
        return;
    }

    const r2Media = await Media.find({
        storageProvider: "R2",
        storageKey: { $nin: [null, ""] }
    }).select("_id storageKey publicUrl");

    await Promise.all(
        r2Media.map((media) => {
            const publicUrl = getR2PublicUrl(media.storageKey);
            if (media.publicUrl === publicUrl) return null;
            media.publicUrl = publicUrl;
            return media.save();
        })
    );
};

const startServer = async () => {
    try {
        // Establish database connection
        await connectDB();
        await seedCategories();
        await backfillR2PublicUrls();

        // Start HTTP server
        const server = app.listen(env.PORT, () => {
            console.log(`
========================================
       DAYMARK NEWS API
========================================
Environment: ${env.NODE_ENV}
Port:        ${env.PORT}
URL:         http://localhost:${env.PORT}
========================================
            `);
        });

        // Handle unexpected server errors
        server.on("error", (error) => {
            console.error("Server error:", error);
            process.exit(1);
        });

    } catch (error) {
        console.error("Application startup failed:", error);
        process.exit(1);
    }
};

startServer();