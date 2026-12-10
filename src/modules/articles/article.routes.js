import express from "express";
import {
    getArticles,
    getManagedArticles,
    getBreakingNews,
    getFeaturedArticles,
    getArticleByIdOrSlug,
    getManagedArticleByIdOrSlug,
    recordArticleVisit,
    createArticle,
    updateArticle,
    updateArticleStatus,
    archiveArticle
} from "./article.controller.js";
import {
    validateArticleId,
    validateCreateArticle,
    validateUpdateArticle,
    validateArticleStatus,
    validateArticleTracking
} from "./article.validation.js";
import authenticate, { optionalAuthenticate } from "../../middleware/authenticate.js";
import authorize from "../../middleware/authorize.js";

const router = express.Router();

// Public article browsing
router.get("/", getArticles);
router.get("/feed/breaking", getBreakingNews);
router.get("/feed/featured", getFeaturedArticles);

// Staff article management
router.get(
    "/manage",
    authenticate,
    authorize("SUPER_ADMIN", "ADMIN", "EDITOR", "JOURNALIST"),
    getManagedArticles
);
router.get(
    "/manage/:idOrSlug",
    authenticate,
    authorize("SUPER_ADMIN", "ADMIN", "EDITOR", "JOURNALIST"),
    getManagedArticleByIdOrSlug
);

router.post(
    "/:id/track",
    optionalAuthenticate,
    validateArticleId,
    validateArticleTracking,
    recordArticleVisit
);

router.get("/:idOrSlug", getArticleByIdOrSlug);

// Protected authoring and editing routes
router.post(
    "/",
    authenticate,
    authorize("SUPER_ADMIN", "ADMIN", "EDITOR", "JOURNALIST"),
    validateCreateArticle,
    createArticle
);

router.route("/:id")
    .put(
        authenticate,
        authorize("SUPER_ADMIN", "ADMIN", "EDITOR", "JOURNALIST"),
        validateArticleId,
        validateUpdateArticle,
        updateArticle
    )
    .patch(
        authenticate,
        authorize("SUPER_ADMIN", "ADMIN", "EDITOR", "JOURNALIST"),
        validateArticleId,
        validateUpdateArticle,
        updateArticle
    )
    .delete(
        authenticate,
        authorize("SUPER_ADMIN", "ADMIN", "EDITOR"),
        validateArticleId,
        archiveArticle
    );

router.patch(
    "/:id/status",
    authenticate,
    authorize("SUPER_ADMIN", "ADMIN", "EDITOR"),
    validateArticleId,
    validateArticleStatus,
    updateArticleStatus
);

export default router;
