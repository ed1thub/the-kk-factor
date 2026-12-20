import { apiFetch, apiGet } from "./api.js";
import { articleBodyHtml } from "./articleHtml.js";

// CMS articles (T2.10 API, T2.11 editor). Shapes follow CmsArticle in server/docs/openapi.yaml.
const PATH = "/api/admin/articles";

export const CONTENT_LIMIT = 50000;

export const EMPTY_FORM = {
  title: "",
  summary: "",
  content: "",
  category: "",
  image: null,
  isBreaking: false,
};

// Search matches titles and summaries. The API refuses an empty search, so it is left out.
export function listArticles({ search, page }) {
  return apiGet(`${PATH}?${new URLSearchParams({ page, ...(search && { search }) })}`);
}

export function getArticle(id) {
  return apiGet(`${PATH}/${encodeURIComponent(id)}`);
}

// The form fields have the names the API accepts. articleBodyHtml gives older plain-text
// content its paragraphs, so the editor opens what readers see.
export function toForm(article) {
  return {
    title: article.title,
    summary: article.summary,
    content: articleBodyHtml(article.content),
    category: article.category?.id ?? "",
    image: article.image,
    isBreaking: article.isBreaking,
  };
}

// Only these are sent, so two people editing different fields do not undo each other.
export function changedFields(form, saved) {
  return Object.fromEntries(Object.entries(form).filter(([field, value]) => value !== saved[field]));
}

const ERRORS = {
  400: "The article was not accepted. Check that every field has text and that the category and cover image still exist.",
  401: "Your session has ended. Log in again in another browser tab, then come back and retry. Your text is still here.",
  403: "Your account is not allowed to do this.",
  404: "This article no longer exists.",
  409: "The article's status was changed by someone else. Copy any unsaved text, then reload the page.",
  413: "The article body is too long.",
  429: "Too many requests. Wait a minute, then try again.",
};

// Throws an Error whose message can be shown to the user.
async function send(path, method, body) {
  const response = await apiFetch(path, {
    method,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => null);
  if (response?.ok) return response.json();
  throw new Error(ERRORS[response?.status] ?? "The server could not be reached. Your text is still here; please try again.");
}

// Creates a draft when there is no ID yet. Returns the article as the server stored it.
export function saveArticle(id, fields) {
  return id ? send(`${PATH}/${id}`, "PATCH", fields) : send(PATH, "POST", fields);
}

export function setPublished(id, published) {
  return send(`${PATH}/${id}/${published ? "publish" : "unpublish"}`, "POST");
}
