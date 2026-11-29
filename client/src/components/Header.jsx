import Menu from "./Menu";

export default function Header() {
  const today = new Date().toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <header className="site-header">
      <div className="utility-bar">
        <span>{today}</span>
      </div>

      <div className="top-toolbar">
        <Menu />
      </div>

      <div className="masthead">
        <p className="edition">THE DIGITAL EDITION</p>
        <h1>THE KK FACTOR</h1>
      </div>

      <nav className="category-nav" aria-label="News categories">
        <a href="/#latest">Latest</a>
        <a href="/#world">World</a>
        <a href="/#technology">Technology</a>
        <a href="/#sports">Sports</a>
        <a href="/#radio">Radio</a>
        <a href="/#music">Music</a>
      </nav>
    </header>
  );
}