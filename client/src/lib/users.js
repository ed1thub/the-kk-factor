import { apiFetch, apiGet } from "./api.js";

// User accounts and roles for Admins (T2.28). Shapes follow server/docs/openapi.yaml.
const PATH = "/api/admin/users";
const LIMIT = 20;

export const ROLES = { reader: "Reader", editor: "Editor", admin: "Admin" };

export function listUsers({ search, page }) {
  return apiGet(`${PATH}?${new URLSearchParams({ page, limit: LIMIT, ...(search && { search }) })}`);
}

const ERRORS = {
  401: "Your session has ended. Log in again, then retry.",
  403: "Your account is not allowed to do this.",
  404: "This account no longer exists.",
  409: "There must be at least one Admin. Make someone else an Admin first.",
  429: "Too many requests. Wait a minute, then try again.",
};

// Throws an Error whose message can be shown to the user.
export async function changeRole(id, role) {
  const response = await apiFetch(`${PATH}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  }).catch(() => null);
  if (response?.ok) return response.json();
  throw new Error(ERRORS[response?.status] ?? "The server could not be reached. Please try again.");
}
