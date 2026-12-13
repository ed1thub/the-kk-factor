import { categories } from '../data/categories.js'
import { getArticles, getExternalNews } from './news.js'

// One feed of CMS articles and Guardian headlines (T2.23). Every story becomes a FeedItem:
// { key, href, title, summary, byline, imageUrl, categoryName, categorySlug, publishedAt, source }

// Guardian feeds the portal has no category for (home page only).
const FEED_NAMES = { world: 'World', australia: 'Australia' }

export function fromPortalArticle(article) {
  return {
    key: `portal-${article.id}`,
    href: `/article/${article.id}`,
    title: article.title,
    summary: article.summary,
    byline: article.author,
    imageUrl: article.imageUrl,
    categoryName: article.category.name,
    categorySlug: article.category.slug,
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
    categoryName: FEED_NAMES[item.category] ?? categories.find((c) => c.slug === item.category)?.name ?? 'News',
    categorySlug: item.category,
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

export const HOME_FEEDS = ['business', 'sports', 'health', 'technology', 'entertainment', 'travel', 'world', 'australia']

const newestFirst = (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)

// Chooses the home page stories (T2.23). Pure: no requests. `feeds` is { [feed]: FeedItem[] | null }
// (null = that request failed), `portal` is the CMS FeedItems or null. Boxes fill in a fixed order
// and each skips stories already used, so no story shows twice on the page.
export function pickHome({ feeds, portal }) {
  const pools = {}
  for (const f of HOME_FEEDS) {
    const guardian = feeds[f] ?? null
    if (!guardian && !portal) {
      pools[f] = null // both sources failed
      continue
    }
    const own = (portal ?? []).filter((i) => i.categorySlug === f)
    pools[f] = mergeFeed([guardian ?? [], own], Infinity)
  }

  const used = new Set()
  const take = (pool, n) => {
    const picked = (pool ?? []).filter((i) => !used.has(i.href)).slice(0, n)
    picked.forEach((i) => used.add(i.href))
    return picked
  }

  const business = take(pools.business, 1)[0] ?? null
  const sports = take(pools.sports, 1)[0] ?? null
  const top = HOME_FEEDS.flatMap((f) => take(pools[f], 1)).sort(newestFirst)
  const australia = take(pools.australia, 4)
  const world = take(pools.world, 6)
  const developing = take(mergeFeed(Object.values(pools).filter(Boolean), Infinity), 4)
  const byCategory = categories.map((c) => ({ slug: c.slug, name: c.name, items: take(pools[c.slug], 3) }))
  return { business, sports, top, australia, world, developing, byCategory }
}

// Rejects only when all nine requests fail; a failed request just empties its own boxes.
export async function loadHome() {
  const [portal, ...results] = await Promise.allSettled([
    getArticles({ limit: 50 }),
    ...HOME_FEEDS.map((category) => getExternalNews({ category, limit: 10 })),
  ])
  if ([portal, ...results].every((r) => r.status === 'rejected')) throw portal.reason

  const feeds = {}
  HOME_FEEDS.forEach((f, i) => {
    feeds[f] = results[i].status === 'fulfilled' ? results[i].value.items.map(fromGuardianItem) : null
  })
  const home = pickHome({
    feeds,
    portal: portal.status === 'fulfilled' ? portal.value.articles.map(fromPortalArticle) : null,
  })
  const fulfilled = results.find((r) => r.status === 'fulfilled')
  const picked = [home.business, home.sports, ...home.top, ...home.australia, ...home.world, ...home.developing, ...home.byCategory.flatMap((c) => c.items)]
  const attribution = fulfilled && picked.some((i) => i?.source === 'guardian') ? fulfilled.value.source : null
  return { ...home, attribution }
}
