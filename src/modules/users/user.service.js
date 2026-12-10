import User from "./user.model.js";
import ApiError from "../../utils/ApiError.js";
import { hashPassword } from "../../utils/auth.js";
import { parsePagination, buildPaginationMeta } from "../../utils/helpers.js";

const ALLOWED_UPDATE_FIELDS = [
    "name",
    "email",
    "password",
    "role",
    "isActive",
    "isVerified"
];

class UserService {
    async getAllUsers(query) {
        const { page, limit, skip } = parsePagination(query);
        const filter = {};

        if (query.role) {
            filter.role = query.role;
        }

        if (query.isActive !== undefined) {
            filter.isActive = query.isActive === "true";
        }

        if (query.isVerified !== undefined) {
            filter.isVerified = query.isVerified === "true";
        }

        if (query.search) {
            filter.$or = [
                { name: { $regex: query.search, $options: "i" } },
                { email: { $regex: query.search, $options: "i" } }
            ];
        }

        const [users, total] = await Promise.all([
            User.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            User.countDocuments(filter)
        ]);

        const meta = buildPaginationMeta(total, page, limit);
        return { users, meta };
    }

    async getUserById(id) {
        const user = await User.findById(id).lean();
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        return user;
    }

    async createUser({ name, email, password, role, isActive, isVerified }, actor) {
        if (actor.role === "ADMIN" && role === "SUPER_ADMIN") {
            throw new ApiError(403, "Only a super admin can create another super-admin account");
        }

        const normalizedEmail = email.toLowerCase().trim();

        const existing = await User.findOne({ email: normalizedEmail });
        if (existing) {
            throw new ApiError(409, "A user with this email already exists");
        }

        const passwordHash = await hashPassword(password);

        return await User.create({
            name: name.trim(),
            email: normalizedEmail,
            passwordHash,
            role: role || "JOURNALIST",
            isActive: isActive !== undefined ? isActive : true,
            isVerified: isVerified !== undefined ? isVerified : false
        });
    }

    async updateUser(id, updateData, actor) {
        if (!updateData || typeof updateData !== "object" || Array.isArray(updateData)) {
            throw new ApiError(400, "User update must be a JSON object");
        }

        const unsupportedField = Object.keys(updateData).find(
            (field) => !ALLOWED_UPDATE_FIELDS.includes(field)
        );
        if (unsupportedField) {
            throw new ApiError(400, `Unsupported user update field: ${unsupportedField}`);
        }

        const updates = {};
        for (const field of ALLOWED_UPDATE_FIELDS) {
            if (Object.prototype.hasOwnProperty.call(updateData, field)) {
                updates[field] = updateData[field];
            }
        }

        if (updates.name !== undefined) {
            updates.name = updates.name.trim();
        }

        const currentUser = await User.findById(id);
        if (!currentUser) {
            throw new ApiError(404, "User not found");
        }

        if (
            actor.role === "ADMIN" &&
            (currentUser.role === "SUPER_ADMIN" || updates.role === "SUPER_ADMIN")
        ) {
            throw new ApiError(403, "Only a super admin can manage super-admin accounts");
        }

        if (
            actor._id.equals(currentUser._id) &&
            (updates.isActive === false || (updates.role && updates.role !== actor.role))
        ) {
            throw new ApiError(400, "You cannot deactivate or change the role of your own account");
        }

        if (updates.email) {
            updates.email = updates.email.toLowerCase().trim();
            const duplicate = await User.findOne({ email: updates.email, _id: { $ne: id } });
            if (duplicate) {
                throw new ApiError(409, "Email is already in use by another user");
            }
        }

        if (updates.password) {
            updates.passwordHash = await hashPassword(updates.password);
            delete updates.password;
        }

        const user = await User.findByIdAndUpdate(id, updates, {
            new: true,
            runValidators: true
        });

        if (!user) {
            throw new ApiError(404, "User not found");
        }

        return user;
    }

    async deleteUser(id, actor) {
        const user = await User.findById(id);
        if (!user) {
            throw new ApiError(404, "User not found");
        }

        if (actor._id.equals(user._id)) {
            throw new ApiError(400, "You cannot delete your own account");
        }

        if (actor.role === "ADMIN" && user.role === "SUPER_ADMIN") {
            throw new ApiError(403, "Only a super admin can delete a super-admin account");
        }

        await User.findByIdAndDelete(id);
        return true;
    }
}

export default new UserService();
