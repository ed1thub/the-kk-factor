import { apiGet } from "./api.js";

// News data from the live API (T1.21). Shapes follow server/docs/openapi.yaml.
// apiGet throws an Error with the message "HTTP <status>" when a request fails,
// so pages can tell "not found" (HTTP 404) apart from other errors.

function articlesPath({ category, page, limit, breaking }) {
  const params = new URLSearchParams();

  if (category) params.set("category", category);
  if (page) params.set("page", String(page));
  if (limit) params.set("limit", String(limit));
  if (breaking) params.set("breaking", "true");

  const query = params.toString();
  return query ? `/api/articles?${query}` : "/api/articles";
}

// GET /api/categories: the six categories in navigation order.
export function getCategories() {
  return apiGet("/api/categories");
}

// GET /api/articles: published articles, newest first, with pagination.
export function getArticles({ category, page = 1, limit = 10 } = {}) {
  return apiGet(articlesPath({ category, page, limit }));
}

// GET /api/articles/{id}: one published article.
export function getArticleById(id) {
  return apiGet(`/api/articles/${encodeURIComponent(id)}`);
}

// GET /api/articles?breaking=true: articles flagged as breaking news.
export async function getBreakingArticles({ limit = 10 } = {}) {
  const data = await apiGet(articlesPath({ limit, breaking: true }));
  return data.articles;
}

// GET /api/external-news: current headlines from The Guardian (T2.22).
// Returns { source, items, updatedAt }; items is empty when the feed is unavailable.
export function getExternalNews({ category, limit = 6 } = {}) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  params.set("limit", String(limit));
  return apiGet(`/api/external-news?${params}`);
}

// GET /api/external-news/article?id=: one Guardian article with its body (T2.22).
// Throws "HTTP 404" when the article does not exist, "HTTP 403" when it can only be read on
// The Guardian (older articles, outside the free key's tier) and "HTTP 503" when it cannot be
// fetched right now.
export function getExternalArticle(id) {
  return apiGet(`/api/external-news/article?id=${encodeURIComponent(id)}`);
}
