import { apiFetch, apiGet } from "./api.js";

const PAGE_SIZE = 12;

// One page of the CMS media library, newest first. Search matches file names.
export function listMedia({ search, page }) {
  return apiGet(`/api/media?${new URLSearchParams({ search, page, limit: PAGE_SIZE })}`);
}

// Images for the article editor's cover picker, newest first.
// shortcut: only the newest 50 (the API's page limit); add a search box when editors need older ones.
export function listImages() {
  return apiGet("/api/media?kind=image&limit=50").then(({ media }) => media);
}

const DELETE_ERRORS = {
  401: "Your session has ended. Log in again to delete files.",
  403: "Your account is not allowed to delete files.",
  409: "This file is used by an article or a music track, so it cannot be deleted.",
};

// Throws an Error whose message can be shown to the user. A 404 counts as deleted:
// someone else has already removed the file.
export async function deleteMedia(id) {
  const response = await apiFetch(`/api/media/${id}`, { method: "DELETE" }).catch(() => null);
  if (response?.ok || response?.status === 404) return;
  throw new Error(DELETE_ERRORS[response?.status] ?? "The file could not be deleted. Please try again.");
}

export function formatSize(bytes) {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
