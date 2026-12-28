import { apiGet } from "./api.js";

// Figures for the CMS dashboard and the menu (T3.29). Shape: CmsSummary in server/docs/openapi.yaml.
// The days in the chart are the days where the person is.
export function getSummary() {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return apiGet(`/api/admin/summary?${new URLSearchParams(timeZone ? { timeZone } : {})}`);
}

const sum = (days) => days.reduce((total, { count }) => total + count, 0);

// Articles published in the last 7 days, and the change on the 7 days before.
export function weekFigures(days) {
  const week = sum(days.slice(-7));
  return { week, change: week - sum(days.slice(-14, -7)) };
}

// Lines of the chart: whole numbers from 0, at most five, the top one at or above the highest day.
export function axisTicks(highest) {
  let step = 1;
  while (step * 4 < highest) step *= String(step).startsWith("2") ? 2.5 : 2; // 1, 2, 5, 10, 20, 50
  const lines = Math.max(1, Math.ceil(highest / step));
  return Array.from({ length: lines + 1 }, (_, index) => index * step);
}
