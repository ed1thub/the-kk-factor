import { BASE_URL, refreshTokens } from "./api.js";

async function authRequest(path, method = "POST", data) {
  const response = await fetch(`${BASE_URL}/api/auth/${path}`, {
    method,
    credentials: "include",
    headers: data
      ? { "Content-Type": "application/json" }
      : {},
    body: data ? JSON.stringify(data) : undefined,
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      result.error || "Something went wrong. Please try again."
    );

    error.status = response.status;
    error.suspendedUntil = result.suspendedUntil; // only for a suspended account (T2.28)
    error.retryAfter =
      Number(response.headers.get("Retry-After")) || 0;

    throw error;
  }

  return result;
}

export function loginUser(data) {
  return authRequest("login", "POST", data);
}

export function registerUser(data) {
  return authRequest("register", "POST", data);
}

export function getCurrentUser() {
  return authRequest("me", "GET");
}

// Shares the refresh that apiFetch uses, so a page load never sends two refreshes with the
// same token (T2.15). Throws with the status, as authRequest does, when the refresh is refused.
export async function refreshSession() {
  const response = await refreshTokens();

  if (!response.ok) {
    const error = new Error("Your session has ended. Please log in again.");
    error.status = response.status;
    throw error;
  }
}

export function logoutUser() {
  return authRequest("logout");
}