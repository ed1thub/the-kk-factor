import { test } from "node:test";
import assert from "node:assert/strict";
import { adminAccess } from "./adminAccess.js";

test("CMS access fails closed and allows only Admin and Editor", () => {
  for (const role of ["admin", "editor"]) assert.equal(adminAccess({ user: { role } }), "allowed");
  for (const role of ["reader", "unknown", undefined]) assert.equal(adminAccess({ user: { role } }), "forbidden");
  assert.equal(adminAccess({ user: null }), "anonymous");
  assert.equal(adminAccess({ loading: true, user: { role: "admin" } }), "loading");
  assert.equal(adminAccess({ sessionError: "failed", user: { role: "admin" } }), "error");
});
