import DOMPurify from "dompurify";

// Article content arrives from the API as rich-text HTML (data-model.md, Article.content).
// The API sanitises it with the same tags when Editors save it (T2.11), and the browser cleans it
// again before display so a bad record can never run script on the page (defence in depth).

// Only the formatting a news article needs. Anything else (script, style, iframe, img, forms,
// event handlers, style attributes) is removed. DOMPurify also drops javascript: links.
const ALLOWED_TAGS = [
  "p", "br", "h2", "h3", "h4",
  "strong", "b", "em", "i", "u", "s",
  "blockquote", "ul", "ol", "li", "a",
];
const ALLOWED_ATTR = ["href", "title"];

const HTML_TAG = /<[a-z][^>]*>/i;

function escapeText(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// Returns safe HTML for the article body. Plain text without tags (older or hand-made
// records) is turned into paragraphs, one per blank-line-separated block.
export function articleBodyHtml(content = "") {
  const html = HTML_TAG.test(content)
    ? content
    : content
        .split(/\n\n+/)
        .filter((block) => block.trim())
        .map((block) => `<p>${escapeText(block.trim())}</p>`)
        .join("");

  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR });
}

// External articles (T2.22) keep their figures and photos, so the allow-list adds figure,
// figcaption and img. Every link and image source must be an https URL. The server has
// already sanitised the body; this second pass is defence in depth.
const EXTERNAL_ALLOWED_TAGS = [...ALLOWED_TAGS, "figure", "figcaption", "img"];
const EXTERNAL_ALLOWED_ATTR = ["href", "src", "alt", "width", "height"];
const HTTPS_ONLY = /^https:/i;

export function externalArticleBodyHtml(html = "") {
  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: EXTERNAL_ALLOWED_TAGS,
    ALLOWED_ATTR: EXTERNAL_ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: HTTPS_ONLY,
    RETURN_DOM_FRAGMENT: true,
  });

  // An image that lost its src would show as a broken image, so it is removed; an image
  // without alt text is marked as decorative so screen readers skip it.
  fragment.querySelectorAll("img").forEach((img) => {
    if (!img.getAttribute("src")) img.remove();
    else if (!img.hasAttribute("alt")) img.setAttribute("alt", "");
  });

  const container = document.createElement("div");
  container.appendChild(fragment);
  return container.innerHTML;
}
