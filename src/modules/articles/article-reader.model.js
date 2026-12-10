import mongoose from "mongoose";

const articleReaderSchema = new mongoose.Schema(
    {
        article: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Article",
            required: true
        },
        viewerKey: {
            type: String,
            required: true
        },
        firstViewedAt: {
            type: Date,
            default: Date.now
        }
    },
    {
        versionKey: false
    }
);

articleReaderSchema.index({ article: 1, viewerKey: 1 }, { unique: true });

const ArticleReader = mongoose.model("ArticleReader", articleReaderSchema);

export default ArticleReader;
