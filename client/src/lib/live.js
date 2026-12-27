import { apiSend, apiGet } from "./api.js";

// Live stories and their updates in the CMS (T3.28). Shapes follow server/docs/openapi.yaml.
const READ = "/api/live-stories";
const WRITE = "/api/admin/live-stories";
const LIMIT = 20;

export const BODY_LIMIT = 2000;

const storyPath = (base, id) => `${base}/${encodeURIComponent(id)}`;

// status: "active", "closed", or "" for every story
export function listStories({ status, page }) {
  return apiGet(`${READ}?${new URLSearchParams({ page, limit: LIMIT, ...(status && { status }) })}`);
}

export const getStory = (id) => apiGet(storyPath(READ, id));

// Newest first. before: the ID of the oldest update on screen, to load the ones before it.
export function listUpdates(id, before) {
  return apiGet(`${storyPath(READ, id)}/updates?${new URLSearchParams({ limit: LIMIT, ...(before && { before }) })}`);
}

// Only a published article can be linked to a story.
// shortcut: the 100 published articles changed last, add a search if editors need older ones.
export const listPublishedArticles = () =>
  apiGet("/api/admin/articles?status=published&limit=100").then(({ articles }) => articles);

const COMMON = {
  401: "Your session has ended. Log in again in another browser tab, then come back and retry. Your text is still here.",
  403: "Your account is not allowed to do this.",
  404: "This story no longer exists.",
  429: "Too many requests. Wait a minute, then try again.",
};
const STORY_ERRORS = {
  ...COMMON,
  400: "The story was not accepted. Check the title, and that the linked article is still published.",
  409: "Someone else changed this story. Check it as it is now, then try again.",
  other: "The server could not be reached. Please try again.",
};
const UPDATE_ERRORS = {
  ...COMMON,
  400: "The update was not accepted. Check that it has text and is not too long.",
  409: "This story was closed, so the update was not posted. Your text is still here.",
  // An update cannot be deleted, so nobody should post it twice after a lost answer.
  other: "No answer from the server. Check in the list below whether the update was posted before you try again.",
};

export const createStory = (fields) => apiSend(WRITE, "POST", fields, STORY_ERRORS);

// updatedAt lets the API refuse (409) when someone else saved the story in the meantime.
export const saveStory = (story, fields) =>
  apiSend(storyPath(WRITE, story.id), "PATCH", { ...fields, updatedAt: story.updatedAt }, STORY_ERRORS);

export const postUpdate = (id, body) => apiSend(`${storyPath(WRITE, id)}/updates`, "POST", { body }, UPDATE_ERRORS);

// The API stores HTML, and editors type plain text: a blank line starts a paragraph, and signs
// such as < and & are kept as typed.
export function textToHtml(text) {
  const escaped = text.trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return escaped
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map((block) => `<p>${block.replaceAll("\n", "<br>")}</p>`)
    .join("");
}
