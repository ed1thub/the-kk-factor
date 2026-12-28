import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

// DOMPurify needs a DOM before it is loaded.
globalThis.window = new JSDOM("").window;
globalThis.document = window.document;
const { changedFields, EMPTY_FORM, listArticles, readFilters, saveArticle, setPublished, toForm } = await import("./articles.js");

const ID = "507f1f77bcf86cd799439013";

function fakeFetch(status, body) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options });
    return { status, ok: status < 300, json: async () => body };
  };
  return calls;
}

test("listArticles sends search text encoded, and leaves out empty filters", async () => {
  const calls = fakeFetch(200, {});
  await listArticles({ search: "a&b", page: 2 });
  await listArticles({ status: "draft", category: "", search: "", page: 1 });
  assert.deepEqual(calls.map(({ url }) => url), ["/api/admin/articles?search=a%26b&page=2&limit=20", "/api/admin/articles?status=draft&page=1&limit=20"]);
});

test("readFilters takes the filters from the address and drops what the API would refuse", () => {
  const read = (query) => readFilters(new URLSearchParams(query));
  assert.deepEqual(read(`status=draft&category=${ID}&search=+a+b+&page=3`), { status: "draft", category: ID, search: "a b", page: 3 });
  const none = { status: "", category: "", search: "", page: 1 };
  for (const query of ["", "status=constructor&category=sports&page=0", "page=-1", "page=1001", "page=1.5"]) assert.deepEqual(read(query), none, query);
  assert.equal(read(`search=${"x".repeat(150)}`).search.length, 100);
});

test("a new article is created, an existing one is updated", async () => {
  const calls = fakeFetch(200, { id: ID });
  await saveArticle(undefined, { title: "A" });
  await saveArticle({ id: ID, updatedAt: "2026-12-23T00:00:00.000Z" }, { title: "B" });
  assert.deepEqual(calls.map(({ method, url, body }) => [method, url, body]), [
    ["POST", "/api/admin/articles", '{"title":"A"}'],
    ["PATCH", `/api/admin/articles/${ID}`, '{"title":"B","updatedAt":"2026-12-23T00:00:00.000Z"}'],
  ]);
  assert.equal(calls[0].headers["Content-Type"], "application/json");
});

test("publish and unpublish use their own addresses and name the copy on screen", async () => {
  const calls = fakeFetch(200, { id: ID });
  const article = { id: ID, title: "A", updatedAt: "2026-12-23T00:00:00.000Z" };
  await setPublished(article, true);
  await setPublished(article, false);
  assert.deepEqual(calls.map(({ url }) => url.split("/").pop()), ["publish", "unpublish"]);
  for (const { body } of calls) assert.equal(body, '{"updatedAt":"2026-12-23T00:00:00.000Z"}');
});

test("a failed save explains what to do", async () => {
  for (const [status, message] of [[400, /not accepted/], [401, /another browser tab/], [409, /someone else/], [413, /too long/], [500, /try again/]]) {
    fakeFetch(status);
    await assert.rejects(saveArticle({ id: ID }, {}), message);
  }
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(saveArticle({ id: ID }, {}), /try again/);
});

test("toForm maps the API article, keeps plain-text paragraphs and strips unsafe HTML", () => {
  const article = { title: "T", summary: "S", content: "One\n\nTwo", category: { id: "c1" }, image: null, isBreaking: true };
  assert.deepEqual(toForm(article), { title: "T", summary: "S", content: "<p>One</p><p>Two</p>", category: "c1", image: null, isBreaking: true });
  assert.equal(toForm({ ...article, category: null, content: "<p onclick=\"x()\">A</p><script>x()</script>" }).content, "<p>A</p>");
});

test("changedFields returns only what differs", () => {
  assert.deepEqual(changedFields({ ...EMPTY_FORM, title: "New", isBreaking: true }, EMPTY_FORM), { title: "New", isBreaking: true });
  assert.deepEqual(changedFields({ ...EMPTY_FORM }, EMPTY_FORM), {});
});
