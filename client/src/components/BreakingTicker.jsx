import { Link } from "react-router-dom";
import { mockArticles } from "../data/mockArticles";

export default function BreakingTicker() {
  const breaking = mockArticles.find(
    (article) => article.breaking
  );

  return (
    <Link className="breaking-ticker" to="/breaking-news">
      <strong>BREAKING NEWS</strong>

      <span>
        {breaking?.title || "View breaking news"}
      </span>

      <span aria-hidden="true">&rarr;</span>
    </Link>
  );
}