import assert from "node:assert/strict";
import test from "node:test";
import { validateUpdateUser } from "./user.validation.js";

test("user updates reject MongoDB operators and unsupported fields", () => {
    for (const body of [
        { $set: { role: "SUPER_ADMIN" } },
        { passwordHash: "attacker-controlled" }
    ]) {
        assert.throws(
            () => validateUpdateUser({ body }, {}, () => {}),
            (error) => error.statusCode === 400
        );
    }
});

test("user updates accept allowed fields and require boolean account flags", () => {
    let continued = false;
    validateUpdateUser(
        { body: { name: "Reporter", isActive: true, isVerified: false } },
        {},
        () => { continued = true; }
    );
    assert.equal(continued, true);

    assert.throws(
        () => validateUpdateUser({ body: { isActive: "false" } }, {}, () => {}),
        (error) => error.statusCode === 400
    );
});
