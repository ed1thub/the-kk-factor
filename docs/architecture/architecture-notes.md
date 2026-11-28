# The KK Factor — Architecture Notes

## Scope and evidence
Prepared from the uploaded repository ZIP, especially `README.md`, `docker-compose.yml`,
`docs/staging.md`, the GitHub Actions workflows, and the current `client/` and `server/` source.

## Implemented in the inspected snapshot
- **Frontend:** React 19 application built with Vite and served by Azure Static Web Apps Standard.
- **API:** Node.js 22 / Express 5 on Azure App Service (Linux B1).
- **Routing:** Static Web Apps forwards same-site `/api/*` requests to the linked App Service.
- **Current endpoint:** `GET /api/health`, returning API status and MongoDB connection status.
- **Database:** MongoDB Atlas M0 in AWS Sydney, accessed via Mongoose. Local development uses MongoDB 8 in Docker Compose.
- **API middleware:** Helmet, CORS allowlist with credentials, JSON body limit, 404 and centralized error handling.
- **CI:** GitHub Actions runs lint/test/build and a separate Gitleaks scan on pull requests and pushes to `main`.
- **Deployment:** After successful CI on a push to `main`, GitHub Actions deploys the client to Static Web Apps and the API to App Service. Azure sign-in uses OIDC / Microsoft Entra ID. A post-deployment HTTPS smoke test checks `/api/health` and database connectivity.

## Planned / documented but not implemented in the inspected source
- Authentication, cookie sessions and role-based access (Admin, Editor, Reader): described in planning/config comments, but no auth routes or implementation were present in the inspected route tree.
- Article/news routes and full page shell: the current client is explicitly a scaffold; `App.jsx` only displays API health.
- Azure Blob Storage private `media` container: documented as a staging resource for Sprint 2 media upload (T2.12); no current application integration was present in the inspected source.

## Important distinction
The staging document describes the intended overall deployment and lists Azure resources, while the current source tree only exposes the health endpoint. The diagrams therefore use dashed boxes/arrows for planned integrations and features.

## Security handling
The uploaded ZIP contained `server/.env`. Its values were intentionally not read into the diagrams or copied into these deliverables. Keep `.env` files out of shared archives and version control; rotate any real credential that may have been shared.
