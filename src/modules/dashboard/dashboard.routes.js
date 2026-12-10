import express from "express";
import authenticate from "../../middleware/authenticate.js";
import authorize from "../../middleware/authorize.js";
import { getDashboardSummary } from "./dashboard.controller.js";

const router = express.Router();

router.get(
    "/summary",
    authenticate,
    authorize("SUPER_ADMIN", "ADMIN"),
    getDashboardSummary
);

export default router;
