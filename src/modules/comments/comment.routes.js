import express from "express";
import {
    getComments,
    getModerationComments,
    getCommentById,
    createComment,
    updateComment,
    updateCommentStatus,
    deleteComment
} from "./comment.controller.js";
import {
    validateCommentId,
    validateCreateComment,
    validateUpdateCommentBody,
    validateCommentStatus
} from "./comment.validation.js";
import authenticate, { optionalAuthenticate } from "../../middleware/authenticate.js";
import authorize from "../../middleware/authorize.js";

const router = express.Router();

// Public comments are always limited to published articles and approved comments.
router.get(
    "/moderation",
    authenticate,
    authorize("SUPER_ADMIN", "ADMIN", "EDITOR"),
    getModerationComments
);

router.route("/")
    .get(getComments)
    .post(optionalAuthenticate, validateCreateComment, createComment);

router.route("/:id")
    .get(authenticate, authorize("SUPER_ADMIN", "ADMIN", "EDITOR"), validateCommentId, getCommentById)
    .put(authenticate, validateCommentId, validateUpdateCommentBody, updateComment)
    .delete(authenticate, authorize("SUPER_ADMIN", "ADMIN", "EDITOR"), validateCommentId, deleteComment);

// Moderation route
router.patch(
    "/:id/status",
    authenticate,
    authorize("SUPER_ADMIN", "ADMIN", "EDITOR"),
    validateCommentId,
    validateCommentStatus,
    updateCommentStatus
);

export default router;
