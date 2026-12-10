import { createHmac } from "node:crypto";
import env from "../../config/environment.js";

export const MAX_ACTIVE_READ_SECONDS = 6 * 60 * 60;
const READ_TIME_GRACE_SECONDS = 3;

const BOT_USER_AGENT =
    /bot|crawler|spider|slurp|preview|facebookexternalhit|whatsapp|telegrambot|twitterbot|slackbot|discordbot|curl|wget/i;

export const createViewerKey = (identity) =>
    createHmac("sha256", env.VIEWER_HASH_SECRET).update(identity).digest("hex");

export const getAdditionalReadSeconds = (storedSeconds, reportedSeconds) =>
    Math.max(0, reportedSeconds - storedSeconds);

export const getAcceptedReadSeconds = (storedSeconds, reportedSeconds, elapsedMilliseconds) => {
    const additionalSeconds = getAdditionalReadSeconds(storedSeconds, reportedSeconds);
    const elapsedLimit = Math.max(
        0,
        Math.ceil(elapsedMilliseconds / 1000) + READ_TIME_GRACE_SECONDS
    );
    return storedSeconds + Math.min(
        additionalSeconds,
        elapsedLimit,
        MAX_ACTIVE_READ_SECONDS - storedSeconds
    );
};

export const isAutomatedUserAgent = (userAgent = "") =>
    BOT_USER_AGENT.test(userAgent);
