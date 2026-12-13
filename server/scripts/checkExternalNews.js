// Checks the Guardian Open Platform set-up for external news (T2.22) without touching the database.
// Run from server/ with the key in server/.env or the environment:
//   npm run news:check
// For each feed (six portal categories, world, australia) it prints how many items the provider returned and the newest
// headline, so the category mapping can be confirmed. The key is never printed.
const guardian = require('../src/services/guardianClient')

async function main() {
  let failed = 0
  for (const category of guardian.FEEDS) {
    try {
      const items = await guardian.fetchCategory(category)
      const newest = items[0]
      console.log(`${category.padEnd(14)} ${String(items.length).padStart(2)} items` +
        (newest ? `  newest: ${newest.publishedAt.toISOString().slice(0, 16)} ${newest.title}` : ''))
      if (items.length === 0) failed += 1
    } catch (err) {
      failed += 1
      console.log(`${category.padEnd(14)} FAILED: ${err.message}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 1500))
  }
  process.exitCode = failed ? 1 : 0
}

main()
