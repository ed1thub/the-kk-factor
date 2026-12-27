import { apiGet } from "./api.js";

// The ranges TradingView gives its end-of-day indexes, so all five tabs match.
export const RANGES = ["1M", "3M", "1Y", "5Y", "All"];
const MONTHS_BACK = { "1M": 1, "3M": 3, "1Y": 12, "5Y": 60 };

// One group of daily figures: "fx" or "rates".
export const getMarkets = (group) => apiGet(`/api/markets?group=${group}`).then((data) => data.rows);

// The direction of the figure the reader sees: a change shown as 0.00% is flat.
export function direction(changePercent) {
  const shown = Number((changePercent ?? 0).toFixed(2));
  return shown > 0 ? "up" : shown < 0 ? "down" : "flat";
}

const decimals = (digits) => ({ minimumFractionDigits: digits, maximumFractionDigits: digits });

export const formatNumber = (value, digits = 2) => (value === null ? "--" : value.toLocaleString("en-AU", decimals(digits)));

// Always signed, with a real minus sign, so direction never depends on colour. A change that rounds to zero has no sign.
export const formatChange = (value, digits = 2) =>
  value.toLocaleString("en-AU", { ...decimals(digits), signDisplay: "exceptZero" }).replace("-", "\u2212");

// Currencies near 1 move in the third or fourth decimal, so two decimals would hide the change.
export const digitsFor = (group, value) => (group === "fx" && value < 10 ? 4 : 2);

export const formatDate = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-AU", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });

export function rangePoints(points, range) {
  if (range === "All" || !points.length) return points;
  const start = new Date(points.at(-1).date);
  const day = start.getUTCDate();
  start.setUTCMonth(start.getUTCMonth() - MONTHS_BACK[range]);
  if (start.getUTCDate() !== day) start.setUTCDate(0); // 31 May minus 3 months is 28 February
  const from = start.toISOString().slice(0, 10);
  return points.filter((point) => point.date >= from);
}

// Position of a date between the first and the last point, 0 to 1. By time, because old figures are weekly.
function place(points, date) {
  const [from, to] = [points[0], points.at(-1)].map((point) => Date.parse(point.date));
  return (Date.parse(date) - from) / (to - from);
}

// Points for the SVG line.
export function chartLine(points, width, height, margin = 4) {
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const spread = Math.max(...values) - low;
  const y = (value) => (spread ? height - margin - ((value - low) / spread) * (height - 2 * margin) : height / 2);
  return points
    .map((point) => `${Number((place(points, point.date) * width).toFixed(1))},${Number(y(point.value).toFixed(1))}`)
    .join(" ");
}

const monthName = (date) => new Date(date).toLocaleDateString("en-AU", { month: "short", timeZone: "UTC" }).slice(0, 3);

// Up to four dates under the chart: { text, left } with left in percent. A label is set where its period starts.
const LABELS = {
  "1M": ([, , day], date) => (day < 10 ? monthName(date) : day < 20 ? "10" : "20"),
  "3M": (parts, date) => monthName(date),
  "1Y": ([year, month]) => (month < 5 ? String(year) : month < 9 ? "May" : "Sep"),
  "5Y": ([year]) => String(year - (year % 2)),
  All: ([year]) => String(year - (year % 3)),
};

export function dateLabels(points, range) {
  const text = points.map(({ date }) => LABELS[range](date.split("-").map(Number), date));
  return points.flatMap(({ date }, index) =>
    index && text[index] !== text[index - 1]
      ? [{ text: text[index], left: Math.min(94, Math.max(6, place(points, date) * 100)) }]
      : []);
}

// TradingView's free website widget: no free data source allows index values on a public site (T2.24).
// CFD rows are broker prices, because the widget may not show those indexes themselves.
// VTI is a fund that follows the whole US market; no total-market index is available in the widget.
export const INDEX_TABS = {
  US: [
    ["FOREXCOM:DJI", "DJIA (CFD)"],
    ["FOREXCOM:SPXUSD", "S&P 500 (CFD)"],
    ["FOREXCOM:NSXUSD", "NASDAQ 100 (CFD)"],
    ["FOREXCOM:US2000", "RUSSELL 2000 (CFD)"],
    ["AMEX:VTI", "TOTAL MKT (ETF)"],
  ],
  EUROPE: [
    ["FOREXCOM:UKXGBP", "FTSE 100 (CFD)"],
    ["XETR:DAX", "DAX"],
    ["EURONEXT:PX1", "CAC 40"],
    ["STOXX:SXXP", "STOXX 600"],
    ["INDEX:FTSEMIB", "FTSE MIB"],
  ],
  ASIA: [
    ["INDEX:NKY", "NIKKEI 225"],
    ["HSI:HSI", "HANG SENG"],
    ["SSE:000001", "SHANGHAI"],
    ["BSE:SENSEX", "BSE SENSEX"],
    ["FOREXCOM:AUS200", "S&P/ASX 200 (CFD)"],
  ],
};

export function widgetUrl(tab, dark = false) {
  const clear = "rgba(0, 0, 0, 0)";
  const line = dark ? "#60b5f5" : "#0274b6";
  const settings = {
    colorTheme: dark ? "dark" : "light",
    dateRange: "3M",
    showChart: true,
    width: "100%",
    height: "100%",
    isTransparent: !dark,
    showSymbolLogo: false,
    showFloatingTooltip: false,
    plotLineColorGrowing: line,
    plotLineColorFalling: line,
    belowLineFillColorGrowing: clear,
    belowLineFillColorFalling: clear,
    belowLineFillColorGrowingBottom: clear,
    belowLineFillColorFallingBottom: clear,
    gridLineColor: clear,
    scaleFontColor: dark ? "#b5b1a9" : "#333333",
    symbolActiveColor: dark ? "#292929" : "#f7f7f5",
    tabs: [{ title: tab, symbols: INDEX_TABS[tab].map(([s, d]) => ({ s, d })) }],
  };
  return `https://www.tradingview-widget.com/embed-widget/market-overview/?locale=en#${encodeURIComponent(JSON.stringify(settings))}`;
}
