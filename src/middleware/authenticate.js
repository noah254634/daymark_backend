import User from "../modules/users/user.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { getClearCookieOptions, verifyToken } from "../utils/auth.js";

const getRequestTokens = (req) => {
    const tokens = [];
    if (typeof req.cookies?.token === "string" && req.cookies.token) {
        tokens.push({ token: req.cookies.token, source: "cookie" });
    }

    const authorization = req.headers.authorization;
    const bearerToken = typeof authorization === "string"
        ? authorization.match(/^Bearer\s+(.+)$/i)?.[1]
        : null;
    if (bearerToken) {
        tokens.push({ token: bearerToken, source: "bearer" });
    }

    return tokens;
};

const verifyRequestToken = (req, res) => {
    const candidates = getRequestTokens(req);
    const errors = [];

    for (const candidate of candidates) {
        try {
            const decoded = verifyToken(candidate.token);
            if (candidate.source === "bearer" && req.cookies?.token) {
                res.clearCookie("token", getClearCookieOptions());
            }
            return { decoded, errors, hasToken: true };
        } catch (error) {
            errors.push(error);
        }
    }

    if (req.cookies?.token) {
        res.clearCookie("token", getClearCookieOptions());
    }

    return { decoded: null, errors, hasToken: candidates.length > 0 };
};

const authenticate = asyncHandler(async (req, res, next) => {
    const { decoded, errors, hasToken } = verifyRequestToken(req, res);
    if (!hasToken) {
        throw new ApiError(401, "Access denied. No authentication session or token provided");
    }

    if (!decoded) {
        if (errors.length > 0 && errors.every((error) => error.name === "TokenExpiredError")) {
            throw new ApiError(401, "Authentication session has expired. Please log in again");
        }
        throw new ApiError(401, "Invalid authentication token");
    }

    const user = await User.findById(decoded.id);
    if (!user) {
        res.clearCookie("token", getClearCookieOptions());
        throw new ApiError(401, "User associated with this session no longer exists");
    }

    if (!user.isActive) {
        res.clearCookie("token", getClearCookieOptions());
        throw new ApiError(403, "Your account has been deactivated. Please contact support");
    }

    req.user = user;
    next();
});

export const optionalAuthenticate = asyncHandler(async (req, res, next) => {
    const { decoded } = verifyRequestToken(req, res);
    if (!decoded) return next();

    const user = await User.findById(decoded.id);
    if (user?.isActive) req.user = user;
    return next();
});

export default authenticate;
