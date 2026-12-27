import { useEffect, useState } from "react";
import {
  chartLine, dateLabels, digitsFor, direction, formatChange, formatDate, formatNumber, getMarkets, INDEX_TABS,
  RANGES, rangePoints, widgetUrl,
} from "../lib/markets";
import "../markets.css";

const TABS = [...Object.keys(INDEX_TABS), "FX", "RATES"];

// Indexes: TradingView's own widget in a frame.
function IndexTab({ tab, shown, onLoad, dark }) {
  console.log("Market theme:", tab, dark, widgetUrl(tab, dark));
  return (
    <div className={`markets-index${shown ? "" : " is-hidden"}`}>
      <iframe
        className="markets-widget"
        title={`${tab} market indexes from TradingView`}
        key={`${tab}-${dark}`}
        src={widgetUrl(tab, dark)}
        loading="lazy"
        referrerPolicy="origin"
        onLoad={onLoad}
      />
      {/* Lies over TradingView's logo with the same link: the logo stays visible and clickable, but its
          label no longer slides out under the mouse. Keyboard and screen readers use the link in the frame. */}
      <a
        className="markets-logo-link"
        href="https://www.tradingview.com/"
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={-1}
        aria-hidden="true"
      />
    </div>
  );
}

function Chart({ row, range, digits }) {
  const points = rangePoints(row.points, range);
  if (points.length < 2) return <p className="markets-chart markets-empty">{row.name} is not available.</p>;
  const [first, last] = [points[0], points.at(-1)];
  const label = `${row.name}, ${range}: ${formatNumber(first.value, digits)} on ${formatDate(first.date)}, ${formatNumber(last.value, digits)} on ${formatDate(last.date)}`;
  return (
    <div className="markets-chart" role="img" aria-label={label}>
      <svg viewBox="0 0 250 108" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={chartLine(points, 250, 108)} />
      </svg>
      <div className="markets-dates" aria-hidden="true">
        {dateLabels(points, range).map(({ text, left }) => <span key={left} style={{ left: `${left}%` }}>{text}</span>)}
      </div>
    </div>
  );
}

// E and a dot after the symbol, with pop-ups, as in the widget. The widget's dot says "Market closed". Here it says
// how old the figure is, because these sources publish one figure a day and do not say whether a market is open.
function Marks({ date }) {
  return (
    <>
      <span className="markets-mark" aria-hidden="true">E<span className="markets-tip">End of Day</span></span>
      <span className="markets-mark is-dot" aria-hidden="true"><span className="markets-tip">Figure from {date}</span></span>
      <span className="visually-hidden"> End of day, figure from {date}</span>
    </>
  );
}

// Currencies and bond yields: our own rows, from central banks and treasuries, in the same design as the widget.
function DailyTab({ group }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [range, setRange] = useState("3M");

  useEffect(() => {
    let active = true;
    getMarkets(group)
      .then((data) => active && setRows(data))
      .catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [group]);

  // Escape closes a pop-up without moving the mouse or the focus (WCAG 1.4.13).
  const [tipsOff, setTipsOff] = useState(false);
  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && setTipsOff(true);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  if (failed) return <p className="markets-message" role="status">Market data is unavailable right now.</p>;
  if (!rows) return <p className="markets-message" role="status">Loading market data...</p>;

  const selected = rows.find((row) => row.id === selectedId) ?? rows[0];
  return (
    <>
      <Chart row={selected} range={range} digits={digitsFor(group, selected.value)} />
      <div className="markets-ranges" role="group" aria-label="Chart range">
        {RANGES.map((name) => (
          <button key={name} type="button" aria-pressed={name === range} onClick={() => setRange(name)}>{name}</button>
        ))}
      </div>
      <ul
        className={`markets-rows${tipsOff ? " tips-off" : ""}`}
        role="list"
        onMouseOver={() => setTipsOff(false)}
        onFocus={() => setTipsOff(false)}
      >
        {rows.map((row) => {
          const digits = digitsFor(group, row.value);
          return (
            <li key={row.id}>
              <button type="button" className="markets-row" aria-pressed={row === selected} onClick={() => setSelectedId(row.id)}>
                <span className="markets-symbol">
                  {row.symbol}{row.asOf && <Marks date={formatDate(row.asOf)} />}{" "}
                </span>
                <span className="markets-value">{formatNumber(row.value, digits)}</span>{" "}
                <span className="markets-name">{row.name}</span>{" "}
                {row.value === null ? <span className="markets-change">Not available</span> : (
                  <span className={`markets-change ${direction(row.changePercent)}`}>
                    <span>{formatChange(row.change, digits)}</span> <span>{formatChange(row.changePercent)}%</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function MarketsPanel() {
  const [tab, setTab] = useState(TABS[0]);
  // A widget needs over a second to start. Once the first one has loaded, the others load behind it and stay.
  const [loadAll, setLoadAll] = useState(false);
const [dark, setDark] = useState(
  () => localStorage.getItem("kk-theme") === "dark"
);

useEffect(() => {
  const root = document.documentElement;

  const syncTheme = () => {
    console.log("Theme detected:", root.dataset.theme);
    setDark(root.dataset.theme === "dark");
  };

  const observer = new MutationObserver(syncTheme);

  observer.observe(root, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  syncTheme();

  return () => observer.disconnect();
}, []);

  function onKeyDown(event) {
    const at = TABS.indexOf(tab);
    const next = {
      ArrowRight: (at + 1) % TABS.length,
      ArrowLeft: (at + TABS.length - 1) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setTab(TABS[next]);
    event.currentTarget.children[next].focus();
  }

  return (
    <section className="markets-panel" id="markets" aria-labelledby="markets-heading">
      <h2 id="markets-heading">Today&rsquo;s Markets</h2>
      <div className="markets-tabs" role="tablist" aria-labelledby="markets-heading" onKeyDown={onKeyDown}>
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`markets-tab-${name}`}
            aria-selected={name === tab}
            aria-controls="markets-tabpanel"
            tabIndex={name === tab ? 0 : -1}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="markets-body" id="markets-tabpanel" role="tabpanel" aria-labelledby={`markets-tab-${tab}`}>
        {Object.keys(INDEX_TABS).filter((name) => loadAll || name === tab).map((name) => (
          <IndexTab key={name} tab={name} shown={name === tab} onLoad={() => setLoadAll(true)} dark={dark} />
        ))}
        {/* The key starts each tab fresh, so one tab never shows another tab's figures. */}
        {!INDEX_TABS[tab] && <DailyTab key={tab} group={tab.toLowerCase()} />}
      </div>
    </section>
  );
}
