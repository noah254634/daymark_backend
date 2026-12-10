import mongoose from "mongoose";

const articleReadSessionSchema = new mongoose.Schema(
    {
        article: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Article",
            required: true
        },
        sessionId: {
            type: String,
            required: true
        },
        viewerKey: {
            type: String,
            required: true
        },
        activeSeconds: {
            type: Number,
            min: 0,
            max: 21600,
            default: 0
        },
        lastProgressAt: {
            type: Date,
            required: true
        },
        expiresAt: {
            type: Date,
            required: true
        }
    },
    {
        timestamps: true,
        versionKey: false
    }
);

articleReadSessionSchema.index({ article: 1, sessionId: 1 }, { unique: true });
articleReadSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const ArticleReadSession = mongoose.model("ArticleReadSession", articleReadSessionSchema);

export default ArticleReadSession;
