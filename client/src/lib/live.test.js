import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { listStories, listUpdates, postUpdate, saveStory, textToHtml } from "./live.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function answer(status, json = {}) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, method: options.method, body: options.body && JSON.parse(options.body) });
    return new Response(JSON.stringify(json), { status });
  };
  return calls;
}

test("typed text becomes paragraphs and line breaks, and signs stay as typed", () => {
  assert.equal(textToHtml("  One\ntwo\n\n \nThree  "), "<p>One<br>two</p><p>Three</p>");
  assert.equal(textToHtml("Wind < 60 & <b>rising</b>"), "<p>Wind &lt; 60 &amp; &lt;b&gt;rising&lt;/b&gt;</p>");
  assert.equal(textToHtml(" \n\n "), "");
});

test("lists send only the filters that are set", async () => {
  const calls = answer(200);
  await listStories({ status: "", page: 2 });
  await listStories({ status: "active", page: 1 });
  await listUpdates("s1");
  await listUpdates("s1", "u9");
  assert.deepEqual(calls.map(({ url }) => url), [
    "/api/live-stories?page=2&limit=20",
    "/api/live-stories?page=1&limit=20&status=active",
    "/api/live-stories/s1/updates?limit=20",
    "/api/live-stories/s1/updates?limit=20&before=u9",
  ]);
});

test("a saved story carries the version it was edited from", async () => {
  const calls = answer(200);
  await saveStory({ id: "s1", updatedAt: "2026-12-27T10:00:00.000Z" }, { status: "closed" });
  assert.deepEqual(calls, [{
    url: "/api/admin/live-stories/s1",
    method: "PATCH",
    body: { status: "closed", updatedAt: "2026-12-27T10:00:00.000Z" },
  }]);
});

test("a refused update says why, and a lost answer warns against posting twice", async () => {
  answer(409);
  await assert.rejects(postUpdate("s1", "<p>x</p>"), { status: 409, message: /story was closed/ });
  answer(500);
  await assert.rejects(postUpdate("s1", "<p>x</p>"), { status: 500, message: /before you try again/ });
});
