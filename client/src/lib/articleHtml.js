import DOMPurify from "dompurify";

// Article content arrives from the API as rich-text HTML (data-model.md, Article.content).
// The API will sanitise it when Editors save it (US-07, Sprint 2), but the browser cleans it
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
