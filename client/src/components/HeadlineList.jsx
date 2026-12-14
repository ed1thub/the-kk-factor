import { Link } from "react-router-dom";
import FeedImage from "./FeedImage";

// Plain list of FeedItem headlines. pictures: "none", "first" (first item's picture)
// or "all" (first item full width, the rest as small thumbnails beside the headline).
// A story without a picture shows its headline only.
export default function HeadlineList({ items, pictures = "none" }) {
  const rich = pictures === "all";
  return (
    <ul className={rich ? "headline-list headline-list-rich" : "headline-list"}>
      {items.map((item, i) => {
        const pic = item.imageUrl && (rich || (pictures === "first" && i === 0));
        const thumb = pic && i > 0;
        return (
          <li key={item.key} className={thumb ? "has-thumb" : undefined}>
            <Link to={item.href}>
              {pic && (
                <div className={thumb ? "image-frame headline-thumb" : "image-frame"}>
                  <FeedImage item={item} sizes={thumb ? "88px" : "(max-width: 650px) 100vw, 40vw"} />
                </div>
              )}
              <span>{item.title}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
