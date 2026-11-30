# Folder notes

One-off scripts run with Node.

## seed.js (T1.14)

Loads data the news pages and API need for testing:

- the six categories agreed with the client (Q2): Sports, Business, Health, Technology, Entertainment and Travel, in that navigation order;
- 27 sample articles credited to a seed Editor, `The KK Factor Newsroom` (`seed.newsroom@example.com`): four published articles per category (the newest one flagged as breaking news), plus one draft, one scheduled and one unpublished article to check that the public API hides them.

Every sample article is titled "Sample ..." and says in its text that it is not real news. The sample data lives in `seedData.js`.

**Safe to run again.** Categories are created or updated by slug, and only the seed author's articles are replaced. Articles, users and categories created by people are never changed or deleted. The seed author cannot log in: its password is random, used once to make the hash and never stored or shown.

**Locally** (with `npm run db:up` running and `server/.env` set up), from the repository root:

```bash
npm run seed
```

**On staging**, see [docs/staging.md](../../docs/staging.md), Section 7. With `NODE_ENV=production` the script refuses to run unless `--yes` is added, and `--app-service-env` reads the database settings from the running app (an SSH session may not inherit them). It prints the database host and name it is about to change, never the credentials.
