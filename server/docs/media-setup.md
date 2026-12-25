# T2.12 - Private media storage: developer setup and integration

The KK Factor | BN304 Industry Based Project 2 | Sprint 2

## Scope

The API provides authenticated upload, listing and retrieval of private image and audio files, temporary read-only shared access signature (SAS) URLs, and signed images in public published-article responses. `DELETE /api/media/:id` was added in T2.13, after CMS articles (T2.10) and tracks (T2.05) started using the shared transaction guard.

## Local development (Windows PowerShell)

Install dependencies from the repository root using `npm ci`. Follow the root README for MongoDB, authentication secrets and the normal server startup. Do not overwrite an existing `server/.env` or commit it.

Start the existing Azurite container if available:

```powershell
docker start kkfactor-azurite
```

If the container does not exist, one possible local-only setup is:

```powershell
docker volume create kkfactor-azurite-data
docker run -d --name kkfactor-azurite -p 127.0.0.1:10000:10000 -v kkfactor-azurite-data:/data mcr.microsoft.com/azure-storage/azurite azurite-blob --blobHost 0.0.0.0 --location /data
```

Use the existing container rather than creating a duplicate if the port is occupied. The service uses the emulator's `UseDevelopmentStorage=true` connection string and expects the blob endpoint at localhost:10000. HTTP is supported only for local emulator access. Production mode does not allow Azurite.

Create the private `media` container once from the repository root using the installed Azure Blob SDK:

```powershell
node -e "const {createRequire}=require('node:module'); const r=createRequire(require('node:path').resolve('server/package.json')); const {BlobServiceClient}=r('@azure/storage-blob'); BlobServiceClient.fromConnectionString('UseDevelopmentStorage=true').getContainerClient('media').createIfNotExists().then(()=>console.log('Media container ready')).catch(e=>{console.error(e.message);process.exitCode=1})"
```

An existing container must also be private; check its access policy. The API does not provision containers or change their access level.

Update only these settings in your local `server/.env`:

```dotenv
AZURE_STORAGE_MODE=azurite
AZURE_STORAGE_ACCOUNT_NAME=
AZURE_STORAGE_CONTAINER=media
```

Keep your existing development database and signing secrets. `AZURE_STORAGE_MODE=disabled` is the default in `.env.example`; in that mode media signing/upload fails closed with HTTP 503. The signed URL expiry is fixed at 15 minutes in `server/src/config/env.js`; there is no separate environment variable for it. An empty list can still return 200 without signing any URLs.

## API usage

All four operations require an active Admin or Editor session. A Reader receives 403; missing or invalid authentication receives 401. Upload and deletion additionally require an allowlisted Origin. The frontend should use its existing authenticated API client (with cookies included) and browser-generated multipart boundary.

| Method | Path | Success | Purpose |
| --- | --- | --- | --- |
| POST | `/api/media` | 201 | Upload a single file |
| GET | `/api/media?kind=image&page=1&limit=10` | 200 | List active media |
| GET | `/api/media/:id` | 200 | Retrieve metadata and a fresh signed URL |
| DELETE | `/api/media/:id` | 204 | Permanently delete an unused file (409 while an article or track uses it) |

Upload fields: `file` (required), `kind` (optional, must match detected kind), `altText` (optional, trimmed, maximum 500 characters). JPEG, PNG and WebP images have a 5 MiB policy limit; MP3 audio has a 20 MiB policy limit. Use files below these limits; exact multipart boundary behaviour at 20 MiB has not been separately established. Filename, declared MIME type and binary signature must agree. This is format validation, not malware scanning.

A successful upload or retrieval returns `id`, `originalName`, `kind`, `contentType`, `sizeBytes`, `altText`, `uploadedBy`, `createdAt`, `updatedAt` and `url`. List responses return `media` and `pagination` (`page`, `limit`, `total`, `totalPages`). Search is case-insensitive literal filename matching; blank search means no search filter. Default page is 1, limit is 10; maximum page 1000 and limit 50. Use the returned Media ID, not the temporary URL, when referencing an image or audio file in another record.

SAS URLs are bearer credentials: anyone holding a valid URL can read that particular file until expiry. Do not log URLs, store them as permanent references, or include real SAS query strings in screenshots, PRs or test evidence. Refresh expired URLs through the appropriate authenticated media endpoint or, for a published article image, refetch the public article. Successful API responses containing signed URLs use `Cache-Control: no-store`. Public article responses return `imageUrl: null` if an image is unavailable or cannot be signed. Private article visibility is controlled by the public article API, not by revocation of previously issued SAS URLs.

## Azure delegation key caching

Azure mode uses a process-local cache of user delegation keys; each key request asks for approximately 60 minutes of remaining validity. Reuse checks the actual returned start and expiry dates and requires coverage of the SAS validity window plus a two-minute expiry margin. Concurrent cache misses share one pending request; failures clear that pending request so a later request can retry. SAS URLs remain individual, read-only and short-lived. Azurite does not use this cache. The cache is not persisted or shared between server instances. The mock tests demonstrate one Azure key request for 20 concurrent URLs; this is not an Azure staging benchmark.

The API uses the shared 3,000 requests/minute/IP rate limit (T2.15, raised in T1.20). A 429 includes `Retry-After`. There is no dedicated upload concurrency limit in this implementation; review memory usage and deployment upload limits before broad rollout.

## Integration tests

The normal backend suite requires no optional integration flags. For full local verification, ensure MongoDB and Azurite are running. The transactional tests also require a writable replica set. In the existing development setup, MongoDB standalone is on localhost:27017, the `kkfactor-rs` replica set on localhost:27018 and Azurite on localhost:10000. The test helpers use their own test fixtures; review their database/container settings before running on any different environment. Never point integration tests at staging or production data.

```powershell
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
docker exec kkfactor-mongo-rs mongosh --port 27018 --quiet --eval "db.hello().isWritablePrimary"
$env:RUN_AUTH_INTEGRATION = '1'
$env:RUN_MEDIA_INTEGRATION = '1'
$env:RUN_MEDIA_API_INTEGRATION = '1'
$env:RUN_MEDIA_REFERENCE_INTEGRATION = '1'
$env:RUN_MEDIA_REMOVAL_INTEGRATION = '1'
try {
    npm run test -w server -- --runInBand
} finally {
    Remove-Item Env:RUN_AUTH_INTEGRATION, Env:RUN_MEDIA_INTEGRATION, Env:RUN_MEDIA_API_INTEGRATION, Env:RUN_MEDIA_REFERENCE_INTEGRATION, Env:RUN_MEDIA_REMOVAL_INTEGRATION -ErrorAction SilentlyContinue
}
node --test server/integration/cmsMedia.integration.cjs
npm run lint -w server
```

Since T2.17 (20/12/2026), the CI job runs these suites too, with its own MongoDB and Azurite. Each suite makes its own storage container, so no `media` container has to exist first.

Reported local verification on 12 December 2026 after the latest main merge and caching change: 494 Jest tests passed, 14 skipped, 0 failed (22 passing suites, four skipped); six mocked caching tests passed, and the separate storage suite passed all six tests with `RUN_MEDIA_INTEGRATION=1` (including a real Azurite test). Lint reported zero warnings and errors. These are the figures of that day. Azure staging was checked on 13/12/2026 ([T2.12 evidence](../../docs/test-evidence/sprint-2/t2.12-media-staging.md)), and CI has run the integration suites since T2.17. The earlier 11 December integration run passed 440 Jest tests, with one skipped Azurite test; that skip has now been identified.

## Azure staging checklist (for deployment owner)

Applied on staging on 13/12/2026; what was checked and what was not is in the [T2.12 evidence](../../docs/test-evidence/sprint-2/t2.12-media-staging.md). Kept as the checklist for the next environment (T3.14).

- Enable the App Service system-assigned runtime managed identity (distinct from the deployment identity) and provision a private storage container (no anonymous blob access).
- Grant that identity only the blob data permissions it needs and permission to obtain a user delegation key at storage-account scope. A straightforward starting point for a dedicated project storage account is Storage Blob Data Contributor at account scope; review narrower role assignments with the deployment owner.
- Set the following App Service environment settings (use the real account name only in the deployment configuration):

```dotenv
NODE_ENV=production
AZURE_STORAGE_MODE=azure
AZURE_STORAGE_ACCOUNT_NAME=<storage-account-name>
AZURE_STORAGE_CONTAINER=media
```

- Ensure the app can reach Blob Storage and browsers can reach the generated HTTPS SAS URLs; verify any needed Blob Storage CORS rules for the frontend's actual media requests. Do not enable anonymous access to solve a browser configuration problem.
- Confirm Admin/Editor upload, Reader rejection, private anonymous blob rejection, signed reads, audio range requests, expiry and renewed URLs, public published article images, and safe handling of storage errors. Check that request-size limits in the deployment path accommodate the upload policy.
- Confirm the staging MongoDB deployment supports transactions before integrating reference-changing writes.
- Record redacted evidence and CI/peer/security review outcomes. Never copy private environment values, signing secrets, session cookies or SAS query strings into the repository.

## Reference safety and remaining dependencies

The shared guard in `server/src/services/mediaReferences.js` must be used for new image/audio references. `withMediaReference(mediaId, kind, operation)` acquires the shared write guard on the active Media document inside a MongoDB transaction; the operation must use the same session for its database write. Keep external side effects outside retryable transaction callbacks. Verify the helper interface against the branch source during integration.

Media removal checks Article and Track references and uses a recoverable deletion state. The DELETE route (T2.13) relies on every writer of `Article.image` and `Track.audio` using the guard, so keep new writers on it. If Blob Storage fails during a deletion, the record stays in the `deleting` state. The media library still lists it, marked `deleting: true` (T1.20), so pressing Delete again finishes it; the cover picker leaves it out and it cannot be used in an article or a track. `Article.image` and `Track.audio` have no index, so each deletion scans both collections; add indexes if they grow large. Confirm the staging transaction configuration, upload resource limits and real MP3 handling as part of review. T2.10 and T2.05 are merged and use the guard.
