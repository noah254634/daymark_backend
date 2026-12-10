import User from "../modules/users/user.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { verifyToken } from "../utils/auth.js";

const getRequestToken = (req) => {
    if (req.cookies?.token) return req.cookies.token;
    if (req.headers.authorization?.startsWith("Bearer ")) {
        return req.headers.authorization.split(" ")[1];
    }
    return null;
};

const authenticate = asyncHandler(async (req, res, next) => {
    const token = getRequestToken(req);

    if (!token) {
        throw new ApiError(401, "Access denied. No authentication session or token provided");
    }

    let decoded;
    try {
        decoded = verifyToken(token);
    } catch (err) {
        if (err.name === "TokenExpiredError") {
            throw new ApiError(401, "Authentication session has expired. Please log in again");
        }
        throw new ApiError(401, "Invalid authentication token");
    }

    const user = await User.findById(decoded.id);
    if (!user) {
        throw new ApiError(401, "User associated with this session no longer exists");
    }

    if (!user.isActive) {
        throw new ApiError(403, "Your account has been deactivated. Please contact support");
    }

    req.user = user;
    next();
});

export const optionalAuthenticate = asyncHandler(async (req, res, next) => {
    const token = getRequestToken(req);
    if (!token) return next();

    let decoded;
    try {
        decoded = verifyToken(token);
    } catch {
        return next();
    }

    const user = await User.findById(decoded.id);
    if (user?.isActive) req.user = user;
    return next();
});

export default authenticate;
