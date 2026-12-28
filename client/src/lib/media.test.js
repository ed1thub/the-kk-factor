import { test } from "node:test";
import assert from "node:assert/strict";
import { countMedia, deleteMedia, formatSize, listImages, listMedia, uploadMedia } from "./media.js";

function fakeFetch(status, body) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  };
  return calls;
}

test("the cover picker leaves out files whose deletion did not finish", async () => {
  fakeFetch(200, { media: [{ id: "a", deleting: true }, { id: "b", deleting: false }] });
  assert.deepEqual(await listImages(), [{ id: "b", deleting: false }]);
});

test("listMedia sends the search text encoded, with the page", async () => {
  const calls = fakeFetch(200, { media: [] });
  assert.deepEqual(await listMedia({ search: "a&b.png", page: 2 }), { media: [] });
  assert.equal(calls[0].url, "/api/media?search=a%26b.png&page=2&limit=12");
});

test("countMedia asks for each kind once and adds them up", async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(url);
    return { ok: true, status: 200, json: async () => ({ media: [], pagination: { total: url.includes("kind=image") ? 71 : 15 } }) };
  };
  assert.deepEqual(await countMedia("a"), { "": 86, image: 71, audio: 15 });
  assert.deepEqual(urls, ["/api/media?search=a&page=1&limit=1&kind=image", "/api/media?search=a&page=1&limit=1&kind=audio"]);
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

test("uploadMedia sends the file and alt text, and returns the stored item", async () => {
  const calls = fakeFetch(201, { id: "abc" });
  const file = new File(["x"], "City.PNG", { type: "image/png" });
  assert.deepEqual(await uploadMedia(file, "A city", true), { id: "abc" });
  assert.equal(calls[0].url, "/api/media");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.body.get("altText"), "A city");
  assert.equal(calls[0].options.body.get("file").name, "City.PNG");
});

test("uploadMedia refuses a wrong, empty or too large file without sending it", async () => {
  const calls = fakeFetch(201, {});
  const file = (name, size) => ({ name, size });
  await assert.rejects(uploadMedia(file("a.gif", 1), "", false), /or an MP3 file/);
  await assert.rejects(uploadMedia(file("a.mp3", 1), "", true), /WebP image\.$/);
  await assert.rejects(uploadMedia(file("a.png", 0), "", true), /empty/);
  await assert.rejects(uploadMedia(file("a.png", 5 * 1024 * 1024 + 1), "", true), /limit is 5 MB/);
  await assert.rejects(uploadMedia(file("a.mp3", 20 * 1024 * 1024 + 1), "", false), /limit is 20 MB/);
  assert.equal(calls.length, 0);
});

test("uploadMedia explains why the API refused a file", async () => {
  const file = new File(["x"], "a.png");
  for (const [status, message] of [[400, /not accepted/], [403, /not allowed/], [413, /too large/], [415, /does not match/], [503, /try again/]]) {
    fakeFetch(status, {});
    await assert.rejects(uploadMedia(file, "", false), message);
  }
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(uploadMedia(file, "", false), /try again/);
});

test("formatSize shows KB below 1 MB and MB above", () => {
  assert.equal(formatSize(1), "1 KB");
  assert.equal(formatSize(102400), "100 KB");
  assert.equal(formatSize(5 * 1024 * 1024), "5.0 MB");
});
