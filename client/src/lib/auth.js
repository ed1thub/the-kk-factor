const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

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

export function refreshSession() {
  return authRequest("refresh");
}

export function logoutUser() {
  return authRequest("logout");
}