import assert from "node:assert/strict";
import test from "node:test";
import {
    createViewerKey,
    getAcceptedReadSeconds,
    getAdditionalReadSeconds,
    isAutomatedUserAgent,
    MAX_ACTIVE_READ_SECONDS
} from "./article-analytics.utils.js";
import { validateArticleTracking } from "./article.validation.js";

test("viewer keys are deterministic without exposing the source identity", () => {
    const identity = "anonymous:browser-token";
    const viewerKey = createViewerKey(identity);

    assert.equal(createViewerKey(identity), viewerKey);
    assert.notEqual(createViewerKey("user:123"), viewerKey);
    assert.match(viewerKey, /^[a-f0-9]{64}$/);
});

test("known crawler user agents are excluded while ordinary browsers are counted", () => {
    assert.equal(isAutomatedUserAgent("Googlebot/2.1"), true);
    assert.equal(isAutomatedUserAgent("Mozilla/5.0 Chrome/120.0"), false);
    assert.equal(isAutomatedUserAgent(""), false);
});

test("read-session ceiling is six hours", () => {
    assert.equal(MAX_ACTIVE_READ_SECONDS, 6 * 60 * 60);
});

test("replayed and out-of-order time reports never add time twice", () => {
    assert.equal(getAdditionalReadSeconds(12, 20), 8);
    assert.equal(getAdditionalReadSeconds(20, 20), 0);
    assert.equal(getAdditionalReadSeconds(20, 15), 0);
});

test("read-time updates cannot claim more time than server elapsed time plus tolerance", () => {
    assert.equal(getAcceptedReadSeconds(10, 100, 1_000), 14);
    assert.equal(getAcceptedReadSeconds(10, 16, 10_000), 16);
    assert.equal(getAcceptedReadSeconds(20, 15, 60_000), 20);
});

test("tracking validation accepts a UUID and a bounded integer duration", () => {
    let continued = false;
    validateArticleTracking(
        {
            body: {
                sessionId: "123e4567-e89b-42d3-a456-426614174000",
                activeSeconds: MAX_ACTIVE_READ_SECONDS
            }
        },
        {},
        () => { continued = true; }
    );
    assert.equal(continued, true);
});

test("tracking validation rejects malformed sessions and durations", () => {
    const invalidBodies = [
        { sessionId: "not-a-uuid", activeSeconds: 1 },
        { sessionId: "123e4567-e89b-42d3-a456-426614174000", activeSeconds: -1 },
        { sessionId: "123e4567-e89b-42d3-a456-426614174000", activeSeconds: 1.5 },
        { sessionId: "123e4567-e89b-42d3-a456-426614174000", activeSeconds: MAX_ACTIVE_READ_SECONDS + 1 }
    ];

    for (const body of invalidBodies) {
        assert.throws(() => validateArticleTracking({ body }, {}, () => {}));
    }
});
