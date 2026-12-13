import { useState } from "react";
import { guardianSrcSet } from "../lib/images";

// Picture for one FeedItem, or a category placeholder when there is no
// picture or it fails to load. Callers keep their own .image-frame.
export default function FeedImage({ item, sizes, lazy = true }) {
  const [failedUrl, setFailedUrl] = useState(null);
  // Comparing the URL resets the failure when the item changes (carousel).
  if (!item.imageUrl || failedUrl === item.imageUrl) {
    return <div className="image-placeholder">{item.categoryName}</div>;
  }
  return (
    <img
      src={item.imageUrl}
      srcSet={guardianSrcSet(item.imageUrl) ?? undefined}
      sizes={sizes}
      alt=""
      loading={lazy ? "lazy" : undefined}
      onError={() => setFailedUrl(item.imageUrl)}
    />
  );
}
