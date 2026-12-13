import { Link } from "react-router-dom";
import { guardianSrcSet } from "../lib/images";

// Plain list of FeedItem headlines; withPicture shows the first item's picture.
export default function HeadlineList({ items, withPicture = false }) {
  return (
    <ul className="headline-list">
      {items.map((item, i) => (
        <li key={item.key}>
          <Link to={item.href}>
            {withPicture && i === 0 && item.imageUrl && (
              <div className="image-frame">
                <img
                  src={item.imageUrl}
                  srcSet={guardianSrcSet(item.imageUrl) ?? undefined}
                  sizes="(max-width: 650px) 100vw, 40vw"
                  alt=""
                  loading="lazy"
                />
              </div>
            )}
            {item.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
