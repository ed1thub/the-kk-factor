import { apiFetch, apiGet } from "./api.js";

// User accounts and roles for Admins (T2.28). Shapes follow server/docs/openapi.yaml.
const PATH = "/api/admin/users";
const LIMIT = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ROLES = { admin: "Admin", editor: "Editor", reader: "Reader" };
export const MAX_DAYS = 3650;

export function listUsers({ role, search, page }) {
  return apiGet(`${PATH}?${new URLSearchParams({ role, page, limit: LIMIT, ...(search && { search }) })}`);
}

const ERRORS = {
  401: "Your session has ended. Log in again, then retry.",
  403: "Your account is not allowed to do this.",
  404: "This account no longer exists.",
  409: "There must be at least one Admin. Make someone else an Admin first.",
  429: "Too many requests. Wait a minute, then try again.",
};

// Throws an Error whose message can be shown to the user.
async function send(method, id, path = "", body) {
  const response = await apiFetch(`${PATH}/${encodeURIComponent(id)}${path}`, {
    method,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => null);
  if (response?.ok) return response.status === 204 ? null : response.json();
  throw new Error(ERRORS[response?.status] ?? "The server could not be reached. Please try again.");
}

export const changeRole = (id, role) => send("PATCH", id, "", { role });
// days from now, or null for no end date
export const suspendUser = (id, days) => send("PUT", id, "/suspension", { days });
export const liftSuspension = (id) => send("DELETE", id, "/suspension");
export const deleteUser = (id) => send("DELETE", id);

export const daysLeft = (until, now = Date.now()) => Math.max(1, Math.ceil((new Date(until) - now) / DAY_MS));

// "until 5 Jan 2027" or "indefinitely"
export const suspensionEnd = (until) =>
  until ? `until ${new Date(until).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}` : "indefinitely";
