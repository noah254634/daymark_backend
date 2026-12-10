import assert from "node:assert/strict";
import test from "node:test";
import {
    canEditPublishedArticle,
    getStatusForActor
} from "./article-policy.utils.js";

test("staff submissions that request publishing go to admin review", () => {
    assert.equal(getStatusForActor("PUBLISHED", { role: "EDITOR" }), "IN_REVIEW");
    assert.equal(getStatusForActor("published", { role: "JOURNALIST" }), "IN_REVIEW");
});

test("admins can publish and other statuses remain unchanged", () => {
    assert.equal(getStatusForActor("PUBLISHED", { role: "ADMIN" }), "PUBLISHED");
    assert.equal(getStatusForActor("PUBLISHED", { role: "SUPER_ADMIN" }), "PUBLISHED");
    assert.equal(getStatusForActor("DRAFT", { role: "EDITOR" }), "DRAFT");
    assert.equal(getStatusForActor("IN_REVIEW", { role: "EDITOR" }), "IN_REVIEW");
});

test("non-admin editors can edit for 24 hours after publication", () => {
    const now = Date.UTC(2026, 10, 28, 12);
    const withinWindow = new Date(now - 23 * 60 * 60 * 1000);
    const expired = new Date(now - 24 * 60 * 60 * 1000);

    assert.equal(canEditPublishedArticle({ role: "EDITOR" }, withinWindow, now), true);
    assert.equal(canEditPublishedArticle({ role: "EDITOR" }, expired, now), false);
    assert.equal(canEditPublishedArticle({ role: "EDITOR" }, null, now), false);
});

test("admins can edit published articles after the editor window expires", () => {
    const now = Date.UTC(2026, 10, 28, 12);
    const publishedAt = new Date(now - 30 * 24 * 60 * 60 * 1000);

    assert.equal(canEditPublishedArticle({ role: "ADMIN" }, publishedAt, now), true);
    assert.equal(canEditPublishedArticle({ role: "SUPER_ADMIN" }, publishedAt, now), true);
});
