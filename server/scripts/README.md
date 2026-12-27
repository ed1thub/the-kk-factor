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

**Removing the samples.** `node scripts/seed.js --remove-samples` (add `--yes --app-service-env` on staging) runs instead of the seed and deletes only the articles credited to `seed.newsroom@example.com`. Categories, users and articles written by people are not touched. It prints `[seed] Removed <n> sample articles`. A normal seed run brings the samples back.

## testAccounts.js (T1.24)

Creates the synthetic role test accounts that security testing needs, because public registration only creates Readers:

- `tc03.admin@example.com` (Admin), `tc03.editor@example.com` (Editor) and `tc03.reader@example.com` (Reader).

`create` makes any missing account and gives all three a new random 32-character password, printed once in the console of the person running it and never stored or logged elsewhere. It also signs out any existing sessions of these accounts. `remove` deletes the three accounts and their sessions. The script cannot change any other user.

Locally: `npm run test-accounts -- create` (or `remove`). On staging: see [docs/staging.md](../../docs/staging.md), Section 8. With `NODE_ENV=production` it needs `--yes`, and `--app-service-env` works as for the seed.

## checkExternalNews.js (T2.22)

`npm run news:check -w server` asks The Guardian for the newest headlines in each of the six categories and prints how many came back and the newest headline, so the category mapping can be confirmed after `GUARDIAN_API_KEY` is set. It does not use the database and never prints the key.

## seedDemoTracks.js (T2.05)

Imports the ten demo tracks through the API, with their licence records. It never runs on deployment. It needs the original MP3 files (`DEMO_AUDIO_DIR`), a confirmation that their licences were checked (`DEMO_LICENCES_VERIFIED=1`) and a signed-in Admin's cookie (`DEMO_ACCESS_COOKIE`). Without `DEMO_API_ORIGIN` it uses the local API. Tracks that are already there are kept. See the [T2.05 evidence](../../docs/test-evidence/sprint-2/t2.05-demo-seed.md).

## checkMediaIsolation.js (T2.19)

A test, run in CI, that private media cannot be read without permission. Run it only against a disposable local MongoDB and Azurite.
