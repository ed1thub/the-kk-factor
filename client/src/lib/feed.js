import { categories } from '../data/categories.js'
import { getArticles, getExternalNews } from './news.js'

// One feed of CMS articles and Guardian headlines (T2.23). Every story becomes a FeedItem:
// { key, href, title, summary, byline, imageUrl, categoryName, publishedAt, source }

export function fromPortalArticle(article) {
  return {
    key: `portal-${article.id}`,
    href: `/article/${article.id}`,
    title: article.title,
    summary: article.summary,
    byline: article.author,
    imageUrl: article.imageUrl,
    categoryName: article.category.name,
    publishedAt: article.publishedAt,
    source: 'portal',
  }
}

export function fromGuardianItem(item) {
  return {
    key: `guardian-${item.id}`,
    href: `/guardian/${item.id}`,
    title: item.title,
    summary: item.summary ?? '',
    byline: item.byline ?? '',
    imageUrl: item.imageUrl,
    categoryName: categories.find((c) => c.slug === item.category)?.name ?? 'News',
    publishedAt: item.publishedAt,
    source: 'guardian',
  }
}

// Newest first (compared as dates, the sources format them differently), one entry per link.
export function mergeFeed(lists, limit) {
  const seen = new Set()
  return lists
    .flat()
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .filter((item) => !seen.has(item.href) && seen.add(item.href))
    .slice(0, limit)
}

// Rejects only when both sources fail; one failing source just leaves the other's stories.
export async function loadFeed({ category, limit }) {
  const [portal, guardian] = await Promise.allSettled([
    getArticles({ category, limit }),
    getExternalNews({ category, limit: Math.min(limit, 50) }),
  ])
  if (portal.status === 'rejected' && guardian.status === 'rejected') throw portal.reason

  const portalItems = portal.status === 'fulfilled' ? portal.value.articles.map(fromPortalArticle) : []
  const guardianItems = guardian.status === 'fulfilled' ? guardian.value.items.map(fromGuardianItem) : []
  const items = mergeFeed([portalItems, guardianItems], limit)
  const attribution = items.some((i) => i.source === 'guardian') ? guardian.value.source : null
  return { items, attribution }
}
