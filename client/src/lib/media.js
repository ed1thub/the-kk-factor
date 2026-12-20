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

const MB = 1024 * 1024;
const UPLOAD_ERRORS = {
  400: "The file name or alt text was not accepted. Rename the file or change the text, then try again.",
  401: "Your session has ended. Log in again in another browser tab, then press Upload again.",
  403: "Your account is not allowed to upload files.",
  413: "This file is too large.",
  415: "This file was not accepted. Its content does not match its file type.",
};

// Uploads one file and returns the stored media item. Throws an Error whose message can be shown
// to the user. These checks only save a wasted upload: the API checks the real content again.
export async function uploadMedia(file, altText, imagesOnly) {
  const isImage = /\.(jpe?g|png|webp)$/i.test(file.name);
  const isAudio = !imagesOnly && /\.mp3$/i.test(file.name);
  if (!isImage && !isAudio) throw new Error(`Choose a JPG, PNG or WebP image${imagesOnly ? "" : ", or an MP3 file"}.`);
  if (!file.size) throw new Error("This file is empty.");
  if (file.size > (isImage ? 5 : 20) * MB) throw new Error(`This file is too large. The limit is ${isImage ? 5 : 20} MB.`);

  const body = new FormData();
  body.append("altText", altText);
  body.append("file", file);
  const response = await apiFetch("/api/media", { method: "POST", body }).catch(() => null);
  if (response?.ok) return response.json();
  throw new Error(UPLOAD_ERRORS[response?.status] ?? "The file could not be uploaded. Please try again.");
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
