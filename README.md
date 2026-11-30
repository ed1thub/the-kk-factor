# The KK Factor: Online News Portal

Design and Development of an Online News Portal with Live Radio, Music Player, and Live News Streaming.

BN304 Industry Based Project 2, Group G1_Mel. Client, Product Owner and Supervisor: Dr Osamah A. Mahdi.

## Team

| Member | Role |
| --- | --- |
| Nur Siamul Hasan | Team Lead / Scrum Master |
| Daksh | Frontend & UI/UX Lead |
| Gagan Shrestha | Backend & API Lead |
| Miraj Adhikari | Media & Streaming Lead |
| Navdeep Arora | Data, CMS & QA Lead |
| Anas Delowar | Floating role (extra hand for all members); security reviewer and Sprint 1 security testing |

## Project objectives

From the project proposal:

- An online news portal with categories, search and real-time updates
- Live radio streaming, so users can listen to broadcast stations in the application
- A music player with playlists, audio controls and background playback
- A content management system (CMS) for administrators to manage articles, media and live content schedules
- A responsive, user-friendly UI/UX across all devices
- Scalability and security, including user authentication and role management

## Technology stack

- Front end: React, built with Vite
- Back end: Node.js and Express, with Socket.IO for real-time updates over WebSockets
- Database: MongoDB Atlas (a local MongoDB in Docker for development)
- Streaming: radio stations from the Radio Browser API; Icecast/SHOUTcast streams played through the HTML5 Audio API
- Hosting: Azure Static Web Apps (front end), Azure App Service (API) and Azure Blob Storage (media)
- Source control and CI/CD: Git, GitHub and GitHub Actions (CI runs lint, tests, the client build and a Gitleaks secret scan on every pull request; merges to `main` deploy to Azure staging)

Every merge to `main` that passes CI is deployed automatically to the Azure staging environment (T1.18 and T1.19, see [docs/staging.md](docs/staging.md)). Socket.IO and streaming are added in later sprints. This README is updated as each one lands.

## Repository structure

```
client/     React (Vite) front end
server/     Express API
docs/       Requirements, architecture diagrams, wireframes, threat model, test plan, Definition of Done and staging environment
.github/    Pull request template, code owners, and the CI and deployment workflows
```

## Documentation

| Document | Contents |
| --- | --- |
| [docs/requirements.md](docs/requirements.md) | Requirements traced to the proposal, user roles and the client's decisions (T1.04) |
| [docs/architecture/](docs/architecture/) | System architecture, network topology, CMS editorial workflow and CI/CD diagrams, with design notes (T1.05) |
| [server/docs/openapi.yaml](server/docs/openapi.yaml) | OpenAPI contract for the Sprint 1 API (T1.22) |
| [docs/staging.md](docs/staging.md) | Azure staging environment, security settings and verification (T1.18, T1.19) |
| [docs/security/threat-model.md](docs/security/threat-model.md) | STRIDE threat model and security test cases (T1.23) |
| [docs/test-plan.md](docs/test-plan.md) | Sprint 1 test plan (T1.20) |
| [docs/definition-of-done.md](docs/definition-of-done.md) | Definition of Ready and Definition of Done with checklists (T1.20) |
| [docs/wireframes/index.html](docs/wireframes/index.html) | Low-fidelity clickable wireframes of the Home, Category, Article, Login and Registration screens (T1.07). Download the file and open it in a browser |

## Local setup

### Prerequisites

- Node.js 22 LTS, version 22.12 or later (`.nvmrc` is provided; run `nvm use` if you use nvm)
- Docker Desktop (for the local MongoDB)
- Git

### First run

```bash
git clone https://github.com/ed1thub/the-kk-factor.git
cd the-kk-factor
npm install                          # installs client and server (npm workspaces)
cp server/.env.example server/.env   # Windows PowerShell: copy server\.env.example server\.env
npm run db:up                        # starts MongoDB in Docker on localhost:27017
npm run dev                          # starts the API and the client together
```

- Client: http://localhost:5173
- API health check: http://localhost:4000/api/health (also reachable through the client at http://localhost:5173/api/health)

The home page shows the API and database status. "Database: connected" means everything is wired up.

### Useful scripts (run from the repository root)

| Script | What it does |
| --- | --- |
| `npm run dev` | Runs the API (port 4000) and client (port 5173) with auto-reload |
| `npm run db:up` / `npm run db:down` | Starts or stops the local MongoDB container |
| `npm test` | Runs the API tests (Jest and Supertest) |
| `npm run lint` | Lints the client and server (warnings fail the check) |
| `npm run build` | Builds the client for production |

### Environment variables

Each app has a `.env.example` listing every variable it needs. Copy it to `.env` (server) or `.env.local` (client) and fill in values. Real `.env` files are ignored by Git and must never be committed.

### API layout

```
server/
  src/
    app.js          Express app: security headers, CORS allowlist, JSON body limit, routes
    server.js       Starts the app and connects to MongoDB
    config/         Environment variables (env.js) and database connection (db.js)
    routes/         Route files, mounted under /api (healthRoutes.js and authRoutes.js; article routes to come)
    controllers/    Request handlers (healthController.js and authController.js; more to come)
    middleware/     Shared middleware (errorMiddleware.js and validateAuth.js; JWT and role middleware to come)
    models/         Mongoose schemas (User.js; more to come)
  scripts/          One-off scripts such as the database seed
  docs/             API documentation, including the OpenAPI contract
  tests/            Jest and Supertest tests
```

Each folder that is still empty has a short README saying which task fills it.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open your first branch. Testing and quality rules are in [docs/test-plan.md](docs/test-plan.md) and [docs/definition-of-done.md](docs/definition-of-done.md). In short: never commit to `main` directly, create one branch per task, and open a pull request that fills in the template.
