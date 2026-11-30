// Sample data for the database seed (T1.14). Used by seed.js and its tests.
//
// Categories: the six agreed with the client in Q2 (docs/requirements.md), in navigation order.
// Articles: clearly labelled sample content for testing pages, filters and pagination.
// None of it is real news, and every article says so.

const CATEGORIES = [
  { name: 'Sports', slug: 'sports' },
  { name: 'Business', slug: 'business' },
  { name: 'Health', slug: 'health' },
  { name: 'Technology', slug: 'technology' },
  { name: 'Entertainment', slug: 'entertainment' },
  { name: 'Travel', slug: 'travel' },
].map((category, index) => ({ ...category, sortOrder: index + 1 }))

// The account the sample articles are credited to. It is an Editor, as article authors must be,
// but it cannot log in: seed.js gives it a password hash of random bytes that nobody knows.
// The example.com domain is reserved for examples, so the address can never reach a real person.
const SEED_AUTHOR = {
  name: 'The KK Factor Newsroom',
  email: 'seed.newsroom@example.com',
  role: 'editor',
}

// Published sample articles per category: enough to test paging with a small limit.
const PUBLISHED_PER_CATEGORY = 4

function sampleContent(categoryName, label) {
  return [
    `<p>This is sample content created by the database seed script (T1.14). It is not real news.</p>`,
    `<p>It is used to test the ${categoryName} category page, the article page and pagination ${label}.</p>`,
  ].join('')
}

// Builds the sample articles. `now` is passed in so tests get the same dates every run.
// Published articles are an hour apart, so "newest first" has a clear order.
function buildArticles(now) {
  const HOUR = 60 * 60 * 1000
  const articles = []
  let hoursAgo = 1

  for (let round = 1; round <= PUBLISHED_PER_CATEGORY; round += 1) {
    for (const category of CATEGORIES) {
      articles.push({
        categorySlug: category.slug,
        title: `Sample ${category.name} article ${round}`,
        summary: `Sample summary for ${category.name} article ${round}, used to test the news pages.`,
        content: sampleContent(category.name, `(article ${round} of ${PUBLISHED_PER_CATEGORY})`),
        status: 'published',
        publishedAt: new Date(now.getTime() - hoursAgo * HOUR),
        isBreaking: false,
      })
      hoursAgo += 1
    }
  }

  // The newest article is flagged as breaking, for the breaking-news ticker (Q8).
  articles[0].isBreaking = true
  articles[0].title = `Sample breaking ${articles[0].title.replace('Sample ', '')}`

  // One article in each hidden state, to check the public API never returns them.
  articles.push(
    {
      categorySlug: 'business',
      title: 'Sample draft article (must not appear publicly)',
      summary: 'A draft, used to check that drafts stay hidden.',
      content: sampleContent('Business', '(draft)'),
      status: 'draft',
    },
    {
      categorySlug: 'business',
      title: 'Sample scheduled article (must not appear publicly)',
      summary: 'A scheduled article, used to check it stays hidden until published.',
      content: sampleContent('Business', '(scheduled)'),
      status: 'scheduled',
      scheduledFor: new Date(now.getTime() + 24 * HOUR),
    },
    {
      categorySlug: 'business',
      title: 'Sample unpublished article (must not appear publicly)',
      summary: 'An unpublished article, used to check it stays hidden.',
      content: sampleContent('Business', '(unpublished)'),
      status: 'unpublished',
      publishedAt: new Date(now.getTime() - 48 * HOUR),
    },
  )

  return articles
}

module.exports = {
  CATEGORIES,
  SEED_AUTHOR,
  PUBLISHED_PER_CATEGORY,
  buildArticles,
}
