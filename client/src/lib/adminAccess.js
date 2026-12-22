export const isCms = (pathname) => /^\/admin(?:\/|$)/i.test(pathname);

export function adminAccess({ user, loading, sessionError }) {
  if (loading) return "loading";
  if (sessionError) return "error";
  if (!user) return "anonymous";
  return ["admin", "editor"].includes(user.role) ? "allowed" : "forbidden";
}
