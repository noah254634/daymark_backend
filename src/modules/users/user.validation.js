import ApiError from "../../utils/ApiError.js";
import { isValidObjectId } from "../../utils/helpers.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ROLES = ["SUPER_ADMIN", "ADMIN", "EDITOR", "JOURNALIST"];
const ALLOWED_UPDATE_FIELDS = new Set([
    "name",
    "email",
    "password",
    "role",
    "isActive",
    "isVerified"
]);

export const validateUserIdParam = (req, res, next) => {
    if (!isValidObjectId(req.params.id)) {
        throw new ApiError(400, "Invalid user ID format");
    }
    next();
};

export const validateCreateUser = (req, res, next) => {
    const { name, email, password, role } = req.body;

    if (!name || typeof name !== "string" || name.trim().length < 2) {
        throw new ApiError(400, "User name must be at least 2 characters long");
    }

    if (!email || !EMAIL_REGEX.test(email.trim())) {
        throw new ApiError(400, "Please provide a valid email address");
    }

    if (!password || typeof password !== "string" || password.length < 8) {
        throw new ApiError(400, "Password must be at least 8 characters long");
    }

    if (role && !ALLOWED_ROLES.includes(role)) {
        throw new ApiError(400, `Invalid role. Allowed roles: ${ALLOWED_ROLES.join(", ")}`);
    }

    next();
};

export const validateUpdateUser = (req, res, next) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        throw new ApiError(400, "User update must be a JSON object");
    }

    const unsupportedField = Object.keys(req.body).find((field) => !ALLOWED_UPDATE_FIELDS.has(field));
    if (unsupportedField) {
        throw new ApiError(400, `Unsupported user update field: ${unsupportedField}`);
    }

    const { name, email, password, role } = req.body;

    if (name !== undefined && (typeof name !== "string" || name.trim().length < 2)) {
        throw new ApiError(400, "User name must be at least 2 characters long");
    }

    if (email !== undefined && (typeof email !== "string" || !EMAIL_REGEX.test(email.trim()))) {
        throw new ApiError(400, "Please provide a valid email address");
    }

    if (password !== undefined && (typeof password !== "string" || password.length < 8)) {
        throw new ApiError(400, "Password must be at least 8 characters long");
    }

    if (role !== undefined && !ALLOWED_ROLES.includes(role)) {
        throw new ApiError(400, `Invalid role. Allowed roles: ${ALLOWED_ROLES.join(", ")}`);
    }

    if (req.body.isActive !== undefined && typeof req.body.isActive !== "boolean") {
        throw new ApiError(400, "isActive must be a boolean");
    }

    if (req.body.isVerified !== undefined && typeof req.body.isVerified !== "boolean") {
        throw new ApiError(400, "isVerified must be a boolean");
    }

    next();
};
