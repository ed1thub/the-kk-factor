# Data model (T1.06)

Task T1.06 (US-02): the entity relationship (ER) model and MongoDB schemas for every entity in the product. The model follows the requirements and client decisions in [docs/requirements.md](../requirements.md), the API contract in [server/docs/openapi.yaml](../../server/docs/openapi.yaml) (T1.22) and the architecture in [architecture-notes.md](architecture-notes.md) (T1.05).

The ER diagram is `data-model-erd.png`, exported from `data-model-erd.drawio`. To change it, edit the `.drawio` file in [diagrams.net](https://app.diagrams.net/) and export it again with File > Export as > PNG.

![Entity relationship diagram](data-model-erd.png)

**Note (28/12/2026, T3.24 audit).** `data-model-erd.png` was made on 28/12/2026 from the updated `data-model-erd.drawio`.

*Figure 1: Entity relationship diagram of The KK Factor (source: created by the team).*

Figure 1 shows all 15 entities: the 13 modelled in T1.06, ExternalArticle (T2.22) and UserChange (T2.28). It lists the main fields only. The tables in Section 3 are complete, for example with the editorial history of an article, the kept author names and the media lifecycle fields.

## 1. Design rules

1. **One Mongoose model per entity, one collection per model.** Models live in `server/src/models/` and are added by the task that first needs them (Section 2).
2. **Reference by ID; embed only small, bounded data.** Data that grows without limit or is shared between documents (articles in a category, updates to a live story, saved articles) is a separate collection linked by an ObjectId, as the MongoDB data modelling guidance recommends for unbounded or shared data [1], [2]. Small values that belong to one document (a track's licence record, a playlist's ordered list of track IDs) are embedded. Mongoose `populate()` loads referenced documents when the API needs them [6].
3. **MongoDB has no foreign keys, so the API enforces references.** Every reference is checked when it is written, and Section 5 lists the rules for deleting referenced documents.
4. **Uniqueness is enforced by unique indexes**, including compound ones such as one saved entry per Reader and article [3]. Short-lived security records expire through TTL indexes [4].
5. **Sensitive fields are never returned by default.** Password and token hashes use `select: false`, and no plain-text password, token, email or IP address used for throttling is stored.
6. **Files are stored in private Blob Storage, not in MongoDB.** The database keeps the blob name and media metadata, not the file bytes. The API creates a time-limited SAS URL each time it returns a file, so SAS URLs are never stored (US-08).
7. **Conventions.** Field names use camelCase, enum values are lowercase (as `role` already is), and every model has `createdAt` and `updatedAt` from Mongoose timestamps. These two fields are not repeated in the tables below.

## 2. Entities

Fifteen entities cover the data needs of objectives O1 to O4 and O6 (O5, the responsive UI, stores no data). Status is as at 27/12/2026 (LiveStory and LiveUpdate added in T3.01).

| Entity | Purpose | Basis | Built in | Status |
| --- | --- | --- | --- | --- |
| User | Accounts and roles (Admin, Editor, Reader) | O6, FR-01, Section 5 of the requirements | T1.08 (S1) | Implemented (`User.js`) |
| RefreshSession | Server-side record of each login session, so refresh tokens can be rotated and revoked | FR-01 | T1.09 (S1) | Implemented (`RefreshSession.js`) |
| UserChange | Record of every account change made by an Admin | FR-11 | T2.28 (S2) | Implemented (`UserChange.js`) |
| LoginAttempt | Failed-login counters for throttling | FR-01: throttled after five failures | T1.09 (S1) | Implemented (`LoginAttempt.js`) |
| Category | The six news categories | O1, Q2 | T1.13 (S1), seeded in T1.14 | Implemented (`Category.js`) |
| Article | News articles and their publishing state | O1, O4, FR-02, FR-05, Q1, Q3, Q8 | T1.13 (S1); the CMS uses the workflow fields from T2.10 (S2) | Implemented (`Article.js`) |
| Media | Uploaded images and audio files in Blob Storage | O4, FR-06, Q6 | T2.12 (S2) | Implemented (`Media.js`); upload and listing verified on staging 13/12/2026; deletion route added in T2.13 |
| Station | Featured radio stations picked by an Admin | O2, FR-03, Q7 | T2.01 (S2) | Implemented (`Station.js`) |
| Track | Royalty-free demo music tracks with their licence record | O3, FR-04, NFR-08 | T2.05 (S2) | Implemented (`Track.js`, PR #79); ten CC BY 4.0 demo tracks on staging since 23/12/2026 (the first two since 14/12/2026) |
| Playlist | A Reader's playlists | O3, FR-04, Q5 | T2.05 (S2) | Implemented (`Playlist.js`, PR #79) |
| SavedArticle | Articles a Reader saves to read later | Q5 (new backlog item) | Sprint 2 or 3, when the client prioritises it | Planned |
| LiveStory | A developing story with active or closed status | O1, FR-08, Q8 | T3.01 (S3) | Implemented (`LiveStory.js`) |
| LiveUpdate | A short, timestamped update posted to a live story | O1, FR-08, Q8 | T3.01 (S3) | Implemented (`LiveUpdate.js`) |
| ScheduleItem | Scheduled radio shows and live coverage slots | O4, FR-09, Q9 | T3.07 (S3) | Planned |
| ExternalArticle | Articles from The Guardian Open Platform, read on the portal, kept for less than 24 hours | O1 (categories, real-time updates); Sprint 1 Review feedback (US-15) | T2.22 (S2) | Implemented (`ExternalArticle.js`) |

The radio directory itself is not stored. Visitors search the Radio Browser API live [7]; only the stations an Admin features are saved (Q7).

## 3. Schemas

"Ref" means an ObjectId that references another model. Field length limits and other validation are set by the building task and added to the OpenAPI contract at the same time.

### 3.1 User (implemented in T1.08)

| Field | Type | Rules |
| --- | --- | --- |
| `name` | String | Required, trimmed, 2 to 100 characters |
| `email` | String | Required, unique, stored in lowercase, trimmed |
| `passwordHash` | String | Required; bcrypt hash with 12 salt rounds; `select: false` |
| `role` | String | `admin`, `editor` or `reader`; default `reader`. Public registration always creates a Reader; only an Admin assigns other roles. An Admin changes roles with `PATCH /api/admin/users/{id}` (T2.28); the last Admin cannot be given another role. The synthetic role test accounts come from `server/scripts/testAccounts.js` (T1.24) |
| `suspendedAt`, `suspendedUntil` | Date | Default null. A suspended account cannot log in and its sessions end at once. No end date means until an Admin lifts it; after the end date the account works again by itself (T2.28) |
| `adminVersion` | Number | Internal, `select: false`. Increased on every other active Admin when an Admin is demoted, suspended or deleted, so two such changes at once cannot leave no Admin (T2.28) |

The API returns only `id`, `name`, `email` and `role` (the `User` schema in the contract). Admins also see whether an account is suspended and until when (`ManagedUser`).

The seed script (T1.14) creates one Editor, `The KK Factor Newsroom` (`seed.newsroom@example.com`), that the sample articles are credited to. It cannot log in, because its password is random and never stored.

### 3.2 RefreshSession (implemented in T1.09)

| Field | Type | Rules |
| --- | --- | --- |
| `userId` | Ref User | Required, indexed |
| `tokenHash` | String | SHA-256 hash of the current refresh token; unique; `select: false` |
| `expiresAt` | Date | Required; TTL index removes the record when it passes |
| `revokedAt` | Date | Null until logout revokes the session |

The session's `_id` is a stable session ID that the signed refresh token carries in its `sid` claim. The access token carries the same `sid`, and every authenticated request checks that the session is still active (not revoked, not expired), so logout ends access immediately (issue #67). Each successful refresh keeps the same `_id` and replaces `tokenHash` with the hash of the new token, so an old token can no longer obtain new tokens. Logout revokes the session by `_id` and `userId`, so a refresh running at the same moment cannot keep it alive.

### 3.3 LoginAttempt (implemented in T1.09)

| Field | Type | Rules |
| --- | --- | --- |
| `key` | String | Required, unique. HMAC of the email or of the client IP, so neither is stored in plain text |
| `failures` | Number | Count of failures in the current window; minimum 0. The cooldown starts at 5 failures for an email and 20 for an IP address |
| `blockedUntil` | Date | Set to 15 minutes ahead when the limit is reached; null otherwise |
| `expiresAt` | Date | Required; TTL index removes the record when it passes |

LoginAttempt has no reference to User on purpose: failures are counted for emails that may not belong to any account.

### 3.4 Category

| Field | Type | Rules |
| --- | --- | --- |
| `name` | String | Required, unique (for example `Technology`) |
| `slug` | String | Required, unique, lowercase letters, digits and hyphens, with no leading, trailing or double hyphen (for example `technology`); used in URLs and in `GET /api/articles?category=` |
| `sortOrder` | Number | Position in the navigation |

The seed script (T1.14) creates the six categories from Q2 in this order: Sports, Business, Health, Technology, Entertainment and Travel. No story in the plan adds a screen for editing categories. Home and Breaking News are pages, not categories (Q2).

### 3.5 Article

The content fields are the seven agreed in Q3. The workflow fields
come from Q1 (draft, preview, publish, unpublish), Q8 (breaking flag)
and Q9 (publish times). T2.10 extends the model with editorial history,
transactional article operations and protected CMS endpoints.

| Field | Type | Rules | Source |
| --- | --- | --- | --- |
| `title` | String | Required; CMS input limited to 200 characters | Q3 |
| `summary` | String | Required; CMS input limited to 500 characters | Q3 |
| `content` | String | Required; rich-text HTML, limited to 50,000 characters before and after CMS sanitisation. Server-side DOMPurify sanitisation is applied during creation, content updates and publication. Content without meaningful text is rejected. The client also sanitises before display (PR #58). | Q3, US-07 |
| `image` | Ref Media | Optional; active image reference or null | Q3, T2.12 |
| `category` | Ref Category | Required; must reference an existing category | Q3 |
| `author` | Ref User | Required; original authenticated creator. Preserved during subsequent edits. | Q3 |
| `authorName` | String | The author's name, set only when their account is deleted, so the byline stays (T2.28) | Q3 |
| `publishedAt` | Date | Required when published. Updated on publication and republication. | Q3 |
| `status` | String | `draft`, `scheduled`, `published` or `unpublished`; default `draft` | Q1 |
| `scheduledFor` | Date | Required when status is scheduled | Q9 |
| `isBreaking` | Boolean | Default false; published breaking articles feed the ticker and Breaking News page | Q8 |
| `lastEditedBy` | Ref User | User responsible for the latest recorded editorial action; null for legacy articles without history | T2.10 |
| `editHistory` | Array of embedded objects | Server-controlled history containing the latest 50 editorial actions | T2.10 |
| `createdAt` | Date | Automatically maintained by Mongoose | T2.10 |
| `updatedAt` | Date | Automatically maintained by Mongoose | T2.10 |

#### Editorial history

Each editorial history entry contains:

| Field | Type | Rules |
| --- | --- | --- |
| `user` | Ref User | Required; authenticated user responsible for the action |
| `action` | String | `created`, `edited`, `published`, `scheduled` or `unpublished` |
| `at` | Date | Required; server-controlled action timestamp |
| `fields` | Array of String | Names of recorded article fields, without previous content values |

Article changes, lastEditedBy and history entries are persisted
atomically. Only the latest 50 history entries are retained in
insertion order. Unchanged edit requests do not create additional
history entries. Clients cannot directly modify editorial history,
the original author or publication workflow fields.

#### Editorial workflow

| Operation | Allowed roles | Status transition |
| --- | --- | --- |
| Create | Admin, Editor | New article to draft |
| Edit | Admin, Editor | Existing status preserved |
| Preview | Admin, Editor | No status change |
| Publish | Admin, Editor | Draft to published |
| Republish | Admin, Editor | Unpublished to published |
| Unpublish | Admin | Published to unpublished |
| Permanent deletion | Admin | Draft, scheduled or unpublished article removed |

Publication sets publishedAt to the current server timestamp and
clears scheduledFor. Unpublishing retains the previous publishedAt
timestamp and makes the article unavailable through public endpoints.
Republishing records a new publication timestamp.

Editors and Admins may edit articles created by other authorised
users. The original author is preserved.

Permanent deletion of a published article is rejected with 409
Conflict. An Admin must unpublish it first.

Scheduled publication and its automatic execution remain within
T3.07. Manual publication of scheduled articles is not supported by
the current T2.10 workflow.

#### Transactional media references

Article creation with an image uses the shared withMediaReference
service introduced in T2.12.

Image assignment, replacement and removal use the shared media
write guard within a MongoDB transaction. Replacement protects
both the previous and new image references. Failed operations roll
back article changes, editorial history and media guard updates.

Permanent article deletion is one atomic delete (T3.24). It frees the
image reference without deleting the Media record or Blob Storage
file, so it needs neither the guard nor a transaction.

The referenceVersion field is a concurrency guard, not a reference
counter. MongoDB transactions require a replica set or another
transaction-capable deployment.

A missing or invalid existing Media reference may prevent image
replacement or image removal, but not article deletion. Such legacy
records require controlled repair.

#### Deletion audit logging

Successful permanent deletions produce a structured server log
containing the event name, administrator ID, article ID and UTC
timestamp.

The event name is `cms.article.deleted`. Logging occurs after
the database transaction commits. Failed deletion attempts do
not produce successful deletion log entries.

Article content, signed URLs and authentication credentials are
not included. The embedded editorial history is removed when
the article is permanently deleted. The server log is not a
transactional or durable audit database.

#### Public API mapping

| Contract field | Comes from |
| --- | --- |
| `id` | `_id` |
| `title`, `summary`, `content`, `publishedAt` | Same fields |
| `category` | Referenced Category containing id, name and slug |
| `author` | Referenced User name, `authorName` once that account is deleted, or The KK Factor when neither is available |
| `imageUrl` | Temporary read-only SAS URL for an active image, or null when unavailable |
| `isBreaking` | Stored breaking-news flag |

Public endpoints return only articles whose status is published.
Editorial history and lastEditedBy are not exposed through
the public article contract.

The breaking=true filter was introduced in T1.21. The real-time
breaking-news event (T3.05) is in server/docs/openapi.yaml.

#### Protected CMS API mapping

The protected CmsArticle schema additionally exposes status,
scheduledFor, createdAt, updatedAt, lastEditedBy and editHistory.

The CMS response contains the Media ObjectId as image, rather
than a signed URL. Category and author are populated objects,
or null when the referenced record is unavailable. User email
addresses and authentication information are not exposed.

CMS article listings use updatedAt descending and article ID
descending for stable pagination.

#### Implementation status

The seven protected CMS article operations are implemented in T2.10
and verified through real MongoDB integration tests.

| Method | Endpoint | Allowed roles |
| --- | --- | --- |
| GET | `/api/admin/articles` | Admin, Editor |
| GET | `/api/admin/articles/:id` | Admin, Editor |
| POST | `/api/admin/articles` | Admin, Editor |
| PATCH | `/api/admin/articles/:id` | Admin, Editor |
| POST | `/api/admin/articles/:id/publish` | Admin, Editor |
| POST | `/api/admin/articles/:id/unpublish` | Admin |
| DELETE | `/api/admin/articles/:id` | Admin |

All CMS operations require an authenticated session and appropriate
role permissions. Write operations additionally enforce Origin
validation.

#### Server-side HTML sanitisation

T2.10 integrates the shared HTML sanitisation utility from T2.11.
The backend uses DOMPurify with jsdom to remove unsafe HTML while
preserving permitted rich-text formatting.

The CMS-specific sanitisation helper additionally rejects content
without meaningful text and enforces the 50,000-character limit
after sanitisation.

Creation and content updates sanitise supplied HTML before
persistence. Publication sanitises existing article content inside
the same database transaction as the status transition and
editorial history update.

If sanitisation changes existing content during publication,
the content field is included in the recorded editorial history.
If the resulting content is invalid, publication is rejected
without changing the article.

Existing legacy records are not migrated automatically by this
operation.

The server implementation has been verified locally using Node 24,
DOMPurify 3.5.1 and jsdom 31.3.0. It was merged in PR #84 on
14/12/2026; T2.11 uses the same sanitiser.

Automatic scheduled publication remains within T3.07.

### 3.6 Media (implemented in T2.12)

| Field | Type | Rules |
| --- | --- | --- |
| `blobName` | String | Required, unique, trimmed; server-generated UUID, never the uploaded file name |
| `originalName` | String | Required, trimmed; upload validates display name, maximum 255 characters, no path separators or control characters |
| `kind` | String | Required; `image` or `audio`, derived from detected format |
| `contentType` | String | Required, trimmed and lowercase; upload validates declared MIME type, binary signature and extension |
| `sizeBytes` | Number | Required positive safe integer; upload applies type-specific size limits |
| `altText` | String | Trimmed, default empty string; upload allows up to 500 characters after trimming (NFR-06) |
| `uploadedBy` | Ref User | Required; authenticated Editor or Admin (Q6) |
| `deletionState` | String | Internal, `active` or `deleting`, default `active`, `select: false`; legacy records without the field are active. The API shows it as `deleting` (true or false) |
| `referenceVersion` | Number | Internal, default 0, minimum 0, `select: false`; incremented to acquire the common transactional write guard |

Upload policy: JPEG (`.jpg`, `.jpeg`), PNG and WebP images up to 5 MiB; MP3 audio up to the 20 MiB parser ceiling (exact ceiling acceptance not verified). File signature validation is not malware scanning. File bytes are held in private Blob Storage. Media ID is the persistent reference; SAS URLs are generated on demand, valid for 15 minutes from generation, and are not stored. Azure delegation keys are cached per API process, not in MongoDB. Listing and retrieval exclude `deleting` records; listing uses a stable `{ createdAt: -1, _id: -1 }` sort and literal case-insensitive filename search.

### 3.7 Station (implemented in T2.01)

| Field | Type | Rules |
| --- | --- | --- |
| `radioBrowserUuid` | String | Required, unique; the station's `stationuuid` in the Radio Browser API [7] |
| `name` | String | Required |
| `streamUrl` | String | Always `https`, or null. The resolved stream URL (`url_resolved`); an `http://` URL on the default port is stored as `https://` and played through the HTTPS stream proxy only if that fails (spike T1.16). Null when the `http://` address has an IP host or a non-standard port: the station then plays only through the proxy (T2.03). HLS over `http` is not stored |
| `streamUpgraded` | Boolean | True when the stream was listed as `http://` and rewritten to `https://` (added in T2.01) |
| `homepage` | String | Optional; `http` or `https` link |
| `favicon` | String | Optional; the logo, `https` only (added in T2.01, spike T1.16) |
| `countryCode` | String | Optional; two uppercase letters (ISO 3166-1) |
| `tags` | Array of String | Genres, used by the radio page filters; lowercase, at most 10 |
| `codec` | String | Optional, for example MP3 or AAC (added in T2.01, spike T1.16) |
| `bitrate` | Number | Optional, as reported by Radio Browser (added in T2.01) |
| `hls` | Boolean | True for an HLS stream (added in T2.01, spike T1.16) |
| `lastCheckOk` | Boolean | Whether the station passed Radio Browser's last check (`lastcheckok`) (added in T2.01, spike T1.16) |
| `featuredOrder` | Number | Position in the featured list (lowest first); index with `name` |
| `addedBy` | Ref User | Required; an Admin |

Stored stations are the Admin's featured list and also serve as the curated fallback stations in risk R1. The details are copied from Radio Browser by the server when an Admin adds a station by its UUID; directory search results are not stored. T2.01 added the fields the radio spike (T1.16, [report](../spikes/t1.16-radio-streaming.md)) recommended.

### 3.8 Track

| Field | Type | Rules |
| --- | --- | --- |
| `title` | String | Required |
| `artist` | String | Required |
| `durationSeconds` | Number | Optional |
| `audio` | Ref Media | Required; an audio file |
| `licence` | Embedded object | Required: `name` (for example the licence title), `sourceUrl` (where the track and its licence were obtained) and `attribution` (credit text if the licence requires one) |
| `addedBy` | Ref User | Required; an Admin |

A track cannot be saved without its licence record. This enforces NFR-08 and the mitigation for risk R2.

### 3.9 Playlist

| Field | Type | Rules |
| --- | --- | --- |
| `owner` | Ref User | Required, indexed; the Reader who owns it |
| `name` | String | Required |
| `tracks` | Array of Ref Track | Ordered; the array order is the play order, so reordering (T2.08) rewrites the array |

The track list is embedded as IDs because one playlist is always read and changed as a whole and its size is bounded by the small demo library.

### 3.10 SavedArticle

| Field | Type | Rules |
| --- | --- | --- |
| `user` | Ref User | Required |
| `article` | Ref Article | Required |

A compound unique index on `user` and `article` stops an article from being saved twice. Saved articles are a separate collection rather than an array in User because the list can grow without limit [1]. `createdAt` gives the "saved on" date.

### 3.11 LiveStory (implemented in T3.01)

| Field | Type | Rules |
| --- | --- | --- |
| `title` | String | Required |
| `status` | String | `active` or `closed`; the LIVE badge shows while a story is active (T3.02) |
| `article` | Ref Article | Optional; the full article about the story, if there is one. It must be published when it is linked, and the API hides the link while the article is not published |
| `createdBy` | Ref User | Required; an Editor or Admin |
| `closedAt` | Date | Set when the story is closed; cleared when it is opened again |
| `lastUpdateAt` | Date | Time of the newest update. Posting writes it, so that posting and closing at the same moment run one after the other |

### 3.12 LiveUpdate (implemented in T3.01)

| Field | Type | Rules |
| --- | --- | --- |
| `story` | Ref LiveStory | Required |
| `body` | String | Required; short text, sanitised like article content, at most 2,000 characters |
| `author` | Ref User | Required; an Editor or Admin |
| `authorName` | String | The byline once the author's account is deleted, as for articles (T2.28) |

Updates are a separate collection because a developing story can collect any number of them [1]. The index on `story` and `_id` returns a story's updates in posting order, because an ObjectId begins with its creation time. A client that reconnects can then ask for every update after the last ID it received (replay of missed updates). T3.03 confirms this replay method when it is built.

### 3.13 ScheduleItem

| Field | Type | Rules |
| --- | --- | --- |
| `kind` | String | `radio_show` or `live_coverage` |
| `title` | String | Required |
| `startsAt` | Date | Required |
| `endsAt` | Date | Required; later than `startsAt` |
| `station` | Ref Station | Required when `kind` is `radio_show` |
| `liveStory` | Ref LiveStory | Optional, for `live_coverage` |
| `createdBy` | Ref User | Required; an Editor or Admin |

Article publish times are not copied here. They stay in `Article.scheduledFor`, and the public schedule page (T3.09) reads both collections. FR-09 requires overlapping slots to be rejected. MongoDB cannot enforce this with an index, so T3.07 checks it in the API before saving. A new slot overlaps an existing slot of the same kind when it starts before the existing slot ends and ends after the existing slot starts.

### 3.14 ExternalArticle (implemented in T2.22)

| Field | Type | Rules |
| --- | --- | --- |
| `source` | String | Required; `guardian` |
| `externalId` | String | Required; the provider's content ID |
| `category` | String | Required; one of the six category slugs, a home-page feed (`world`, `australia`), or `other` for an article opened by ID from another section |
| `title` | String | Required; the headline exactly as published |
| `summary` | String | The provider's trail text as plain text, or null |
| `byline` | String | Or null |
| `imageUrl` | String | HTTPS thumbnail link, or null |
| `body` | String | The article HTML, sanitised before it is stored (text formatting, links, figures and HTTPS images only); never returned by the list endpoint |
| `url` | String | Required; HTTPS link to the original article, shown as the credit link |
| `publishedAt` | Date | Required |
| `fetchedAt` | Date | Required; when this copy was last retrieved |
| `expiresAt` | Date | Required; `fetchedAt` plus 23 hours |

Readers read the full article on the portal. The Guardian Open Platform terms allow the developer key's content, including the full text, to be shown to readers for personal, non-commercial use, unchanged, with the headline, byline and copyright notice kept, a link to the original article and the official "Powered by The Guardian" logo on the same page (shown as text until the logo file is added), and require every item to be replaced or deleted within 24 hours of retrieval [8]. The scheduled refresh replaces each item it still receives, and the TTL index deletes the rest [4]. An article that is no longer stored is fetched again from the provider and stored under the same 24-hour rule, so there is no long-term archive of provider content. The free developer key only reaches recent articles: older ones are refused by the provider (HTTP 403) and can only be read on its own site. ExternalArticle has no reference to Category: it stores the slug, so a missing or renamed category never breaks the feed.

### 3.15 UserChange (implemented in T2.28)

| Field | Type | Rules |
| --- | --- | --- |
| `changedBy` | Ref User | Required; the Admin who made the change |
| `user` | Ref User | Required; whose account changed. The reference stays after a deletion |
| `action` | String | Required; `role`, `suspend`, `unsuspend` or `delete` |
| `from`, `to` | String | The old and new role; for a deletion only `from` |
| `until` | Date | End of a suspension; null means no end date |
| `at` | Date | Required |

Written in the same transaction as the change itself, so neither exists without the other. Records are only added, and no endpoint returns them yet.

## 4. Relationships and indexes

Figure 1 draws the relationships in crow's foot notation. To keep it readable, it does not draw the record-keeping references (`addedBy`, `uploadedBy`, `createdBy`, and `author` on LiveUpdate); they are listed in the schemas above.

| From | To | Cardinality | Field |
| --- | --- | --- | --- |
| User | RefreshSession | One user has zero or more sessions | `RefreshSession.userId` |
| User | UserChange | One user has zero or more account changes, made or received | `UserChange.changedBy`, `UserChange.user` |
| User | Article | One Editor or Admin writes zero or more articles | `Article.author` |
| Category | Article | One category has zero or more articles; each article has exactly one category | `Article.category` |
| Media | Article | One image can be used by zero or more articles; an article has zero or one image | `Article.image` |
| User | SavedArticle | One Reader has zero or more saved articles | `SavedArticle.user` |
| Article | SavedArticle | One article can be saved by zero or more Readers | `SavedArticle.article` |
| User | Playlist | One Reader has zero or more playlists | `Playlist.owner` |
| Playlist | Track | Many to many: a playlist holds zero or more tracks, and a track can be in zero or more playlists | `Playlist.tracks` |
| Media | Track | Each track has exactly one audio file | `Track.audio` |
| Article | LiveStory | A live story links to zero or one article | `LiveStory.article` |
| LiveStory | LiveUpdate | One story has zero or more updates; each update belongs to one story | `LiveUpdate.story` |
| Station | ScheduleItem | A radio show slot is on one station | `ScheduleItem.station` |
| LiveStory | ScheduleItem | A live coverage slot can link to one live story | `ScheduleItem.liveStory` |

Indexes, apart from the unique index MongoDB creates on every `_id`:

| Model | Index | Supports |
| --- | --- | --- |
| User | `email` (unique) | Login and duplicate checks (T1.08) |
| RefreshSession | `tokenHash` (unique); `userId`; `expiresAt` (TTL) | Refresh and logout lookups; removing expired sessions (T1.09) |
| LoginAttempt | `key` (unique); `expiresAt` (TTL) | Throttling checks; removing old counters (T1.09) |
| Category | `name` (unique); `slug` (unique) | Category pages and the `category` filter |
| Article | `{ status, category, publishedAt: -1 }` | Category pages, newest first (FR-02) |
| Article | `{ status, publishedAt: -1 }` | Home page latest news |
| Article | `{ status, scheduledFor }` | The scheduler finding articles due to publish (FR-09) |
| Article | `{ status, isBreaking, publishedAt: -1 }` | Breaking News page and ticker (FR-08) |
| Article | Text index on `title`, `summary` and `content` | Keyword search (FR-07, T2.14). A collection can have only one text index [5] |
| ExternalArticle | Text index on `title` and `summary` | Keyword search across the stored Guardian stories (T2.14) |
| Media | `blobName` (unique) | Creating SAS URLs |
| Station | `radioBrowserUuid` (unique); `featuredOrder` | No duplicate stations; featured list order |
| Playlist | `owner` | A Reader's playlists |
| SavedArticle | `{ user, article }` (unique); `{ user, createdAt: -1 }` | No duplicates; a Reader's saved list, newest first |
| LiveStory | `{ status, createdAt: -1 }` | Active stories for the LIVE badge, newest first |
| LiveUpdate | `{ story, _id }` | Feed order and replay of missed updates (T3.03) |
| ScheduleItem | `{ kind, startsAt }` | Overlap checks and the public schedule |
| ExternalArticle | `{ source, externalId, category }` (unique); `{ category, publishedAt: -1 }`; `expiresAt` (TTL) | No duplicates per category; newest headlines per category; deletion within 24 hours (T2.22) |

Each index is created with the model that needs it, not all in Sprint 1.

## 5. Deleting referenced data

Because MongoDB does not check references, the API applies these rules:

| When | Rule |
| --- | --- |
| A category has articles | It cannot be deleted |
| An article is unpublished | Saved entries stay but are hidden from the Reader's list until it is published again; a live story that links to it keeps the link |
| A media file is used by an article or track | It cannot be deleted: `DELETE /api/media/:id` (Admin or Editor, T2.13) returns 409 while any Article or Track references it, including unpublished articles |
| A track is deleted | It is removed from every playlist that contains it |
| A station is used by a scheduled radio show | It cannot be removed from the featured list until the slot is changed or removed |
| A live story is closed | No new updates can be posted to it; its updates stay readable. It can be opened again |
| A user logs out | Their refresh session is revoked (T1.09) |

**Media reference integrity (T2.12).** `mediaReferences.js` provides `withMediaReference(mediaId, kind, operation)` and `acquireMediaReference(mediaId, kind, session)`. Reference creation and deletion preparation increment the same Media document's `referenceVersion` in a transaction; all dependent writes must use the same session. A replica set or other transaction-capable MongoDB deployment is required. `mediaRemoval.js` handles blob deletion and metadata cleanup with a recoverable `deleting` state, behind `DELETE /api/media/:id` (T2.13). Article and Track writes use the guard; it does not protect writes that bypass it. Reference lookups have no index yet and scan both collections.

**Deleting a user account (T2.28).** In one transaction: the account, its refresh sessions and its playlists are removed; its articles and live updates get `authorName`; a `UserChange` record is added. References to the user in media, tracks, stations and edit history stay as they are. The rules are the team lead's (23/12/2026); the Product Owner has not confirmed them yet.

## 6. Open points

| Point | Settled by |
| --- | --- |
| Which Radio Browser fields to keep for featured stations | Settled in T2.01: the four fields spike T1.16 suggested (`favicon`, `codec`, `hls`, `lastcheckok`) are kept (Section 3.7) |
| Indexes on `Article.image` and `Track.audio` for media deletion checks | When either collection grows large (deletion itself was enabled in T2.13) |
| Whether keyword search uses a text index (as planned) or Atlas Search | Settled in T2.14: a text index. It works locally and in CI, and answers in under 1 s across 1,000 articles |
| Whether overlap checks also apply between a radio show and a live coverage slot, or only within one kind (this model assumes within one kind) | Confirm with the client before T3.07 |
| Which sprint builds saved articles | The client, when prioritising the Product Backlog |

## References

[1] MongoDB, Inc., "Best practices for data modeling in MongoDB," *MongoDB Manual*. [Online]. Available: https://www.mongodb.com/docs/manual/data-modeling/best-practices/

[2] MongoDB, Inc., "Reference data in your MongoDB schema," *MongoDB Manual*. [Online]. Available: https://www.mongodb.com/docs/manual/data-modeling/referencing/

[3] MongoDB, Inc., "Unique indexes," *MongoDB Manual*. [Online]. Available: https://www.mongodb.com/docs/manual/core/index-unique/

[4] MongoDB, Inc., "TTL indexes," *MongoDB Manual*. [Online]. Available: https://www.mongodb.com/docs/manual/core/index-ttl/

[5] MongoDB, Inc., "Text index restrictions," *MongoDB Manual*. [Online]. Available: https://www.mongodb.com/docs/manual/core/indexes/index-types/index-text/text-index-restrictions/

[6] Mongoose, "Populate," *Mongoose documentation*. [Online]. Available: https://mongoosejs.com/docs/populate.html

[7] Radio Browser, "API.radio-browser.info docs." [Online]. Available: https://api.radio-browser.info/

[8] Guardian News & Media Ltd, "Open Platform terms and conditions," *The Guardian*. [Online]. Available: https://www.theguardian.com/open-platform/terms-and-conditions
