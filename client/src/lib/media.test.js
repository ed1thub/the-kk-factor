import { test } from "node:test";
import assert from "node:assert/strict";
import { deleteMedia, formatSize, listMedia } from "./media.js";

function fakeFetch(status, body) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  };
  return calls;
}

test("listMedia sends the search text encoded, with the page", async () => {
  const calls = fakeFetch(200, { media: [] });
  assert.deepEqual(await listMedia({ search: "a&b.png", page: 2 }), { media: [] });
  assert.equal(calls[0].url, "/api/media?search=a%26b.png&page=2&limit=12");
});

test("deleteMedia accepts a deleted or already missing file", async () => {
  for (const status of [204, 404]) {
    const calls = fakeFetch(status);
    await deleteMedia("abc");
    assert.equal(calls[0].url, "/api/media/abc");
    assert.equal(calls[0].options.method, "DELETE");
  }
});

test("deleteMedia explains why a file was not deleted", async () => {
  fakeFetch(409);
  await assert.rejects(deleteMedia("abc"), /used by an article or a music track/);
  fakeFetch(403);
  await assert.rejects(deleteMedia("abc"), /not allowed/);
  fakeFetch(503);
  await assert.rejects(deleteMedia("abc"), /try again/);
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(deleteMedia("abc"), /try again/);
});

test("formatSize shows KB below 1 MB and MB above", () => {
  assert.equal(formatSize(1), "1 KB");
  assert.equal(formatSize(102400), "100 KB");
  assert.equal(formatSize(5 * 1024 * 1024), "5.0 MB");
});
