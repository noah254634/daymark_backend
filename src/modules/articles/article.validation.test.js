import assert from "node:assert/strict";
import test from "node:test";
import { validateUpdateArticle } from "./article.validation.js";

test("article updates reject MongoDB update operators", () => {
    assert.throws(
        () => validateUpdateArticle({ body: { $set: { status: "PUBLISHED" } } }, {}, () => {}),
        (error) => error.statusCode === 400
    );
});

test("article updates accept supported editorial fields", () => {
    let continued = false;
    validateUpdateArticle(
        { body: { title: "Climate news update", status: "IN_REVIEW", isBreaking: true } },
        {},
        () => { continued = true; }
    );
    assert.equal(continued, true);
});
