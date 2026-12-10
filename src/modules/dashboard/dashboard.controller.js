import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import dashboardService from "./dashboard.service.js";

export const getDashboardSummary = asyncHandler(async (req, res) => {
    const summary = await dashboardService.getSummary();
    return res.status(200).json(
        new ApiResponse(200, "Dashboard summary retrieved successfully", summary)
    );
});
