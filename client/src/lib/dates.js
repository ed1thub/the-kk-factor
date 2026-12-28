export const formatDate = (value) => new Date(value).toLocaleDateString("en-AU", { dateStyle: "medium" });
export const formatDateTime = (value) => new Date(value).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });

// "12 min ago", "3 h ago", "2 days ago"; the date once a week has passed.
export function timeAgo(value, now = Date.now()) {
  const minutes = Math.floor((now - new Date(value)) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days} ${days === 1 ? "day" : "days"} ago` : formatDate(value);
}
