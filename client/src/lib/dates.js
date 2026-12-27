export const formatDate = (value) => new Date(value).toLocaleDateString("en-AU", { dateStyle: "medium" });
export const formatDateTime = (value) => new Date(value).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
