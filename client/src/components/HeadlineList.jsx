import { Link } from "react-router-dom";
import FeedImage from "./FeedImage";

// Plain list of FeedItem headlines; withPicture shows the first item's picture.
export default function HeadlineList({ items, withPicture = false }) {
  return (
    <ul className="headline-list">
      {items.map((item, i) => (
        <li key={item.key}>
          <Link to={item.href}>
            {withPicture && i === 0 && item.imageUrl && (
              <div className="image-frame">
                <FeedImage item={item} sizes="(max-width: 650px) 100vw, 40vw" />
              </div>
            )}
            {item.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
