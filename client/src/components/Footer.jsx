export default function Footer() {
  return (
    <footer className="site-footer">
      <strong>THE KK FACTOR</strong>
      <p className="site-credits">
        <a href="https://www.theguardian.com" rel="noopener noreferrer">Powered by The Guardian</a>
        <span>
          <a href="https://open-meteo.com/" rel="noopener noreferrer">Weather data by Open-Meteo</a>{" "}
          (<a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>)
        </span>
        {/* shortcut: one fixed music credit, read licence.attribution from the API when a track by another artist is added */}
        <span>
          <a href="https://incompetech.com/" rel="noopener noreferrer">Music by Kevin MacLeod</a>{" "}
          (<a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>)
        </span>
      </p>
      <span>News. Radio. Music.</span>
    </footer>
  );
}
