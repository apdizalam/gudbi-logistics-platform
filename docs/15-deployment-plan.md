# 15 · Deployment Plan

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

Chosen demo hosting (nothing deployed yet). Replaces the "Demo hosting candidates" table below.

- **Web:** one Vercel Hobby project for the unified Next.js app. Without a domain, path routing: /login, /register, /company, /admin, /download. With an owner-approved domain later: gudbi.example, admin., company., auth., download. through hostname middleware. Centralized auth; the backend enforces every permission, so opening another area's path or subdomain never grants access. No domain purchase without owner approval.
- **Backend:** Render free web service (Node/Express/TS, REST, Socket.IO) with HTTPS/WSS, secrets in Render env vars, a health check, client reconnection and a visible "waking up" state for cold starts.
- **Database:** Supabase Free (PostgreSQL + PostGIS), existing node-pg-migrate migrations, owner and runtime roles, RLS tenant isolation, append-only audit log, pg_dump backups with a tested restore. Local development stays on native Windows PostgreSQL.
- **Mobile:** signed release APK through Firebase App Distribution (tester invite link) and GitHub Releases, Android install instructions on /download, isolated demo accounts with fictional data; Flutter Web evaluated. The Android release signing key is created only in this phase, after separate owner approval.
- **Owner decisions (2026-12-20):** one Vercel project for all web areas; no domain or paid service; zero-cost MVP.
- **Rules:** verify free-tier limits and commercial-use terms on the deploy date; no paid services, subscriptions, mapping APIs, SMS or automatic billing; no Docker or WSL. Limits and free alternatives: [18 Cost Planning](18-cost-planning.md). Tasks: 138, 107, 149.

> Free-first. No paid plan is used without your approval. Free tiers change often, so provider limits are checked at deployment time (Phase 10) and recorded here with the date, not assumed now.

## Environments

| Environment | Purpose            | Where                                                                                                          |
| ----------- | ------------------ | -------------------------------------------------------------------------------------------------------------- |
| Local       | Development        | Native PostgreSQL + PostGIS (Windows service), API and both dashboards via pnpm; Flutter on emulator or device |
| CI          | Automated checks   | GitHub Actions; PostgreSQL + PostGIS installed on the runner with apt (no containers)                          |
| Demo        | Portfolio showcase | Free hosting, if available after verification; otherwise a recorded demo plus local instructions               |

## Local setup (target)

GAARSI does not use Docker or containers. The database is a native PostgreSQL + PostGIS install.

```bash
git clone https://github.com/apdizalam/gaarsi-logistics-platform.git
cd gaarsi-logistics-platform
cp .env.example .env          # fill in local values; never commit .env
# PostgreSQL + PostGIS run as a native Windows service: docs/database-setup-windows.md
pnpm install
pnpm db:migrate && pnpm db:seed
pnpm dev                      # API + company + admin dashboards
cd mobile/app && flutter run
```

## CI/CD pipeline (GitHub Actions)

| Workflow       | Trigger                          | Steps                                                                                      |
| -------------- | -------------------------------- | ------------------------------------------------------------------------------------------ |
| `backend.yml`  | Changes in backend/ or database/ | Install → lint → type check → migrate test DB → unit + integration tests → coverage report |
| `web.yml`      | Changes in web/ or packages/     | Install → lint → type check → build both apps → Playwright (on PR)                         |
| `mobile.yml`   | Changes in mobile/               | flutter analyze → flutter test → build APK (on main)                                       |
| `security.yml` | Push, weekly                     | Dependency audit, secret scanning, CodeQL (free for public repos)                          |
| `release.yml`  | Tag `v*`                         | Build artifacts, attach APK, generate OpenAPI file, release notes                          |

## Demo hosting candidates (to verify in Phase 10)

| Component            | Candidate approach                                               | Requirement to verify                                    |
| -------------------- | ---------------------------------------------------------------- | -------------------------------------------------------- |
| PostgreSQL + PostGIS | A managed Postgres free tier that supports the PostGIS extension | PostGIS availability, storage, sleep/inactivity rules    |
| Backend + Socket.IO  | A free Node host that supports long-lived WebSocket connections  | WebSocket support, sleep after inactivity, monthly hours |
| Dashboards           | A free static/Next.js host                                       | Two separate projects allowed; custom paths              |
| Mobile               | APK attached to GitHub Releases                                  | None (no store fees)                                     |
| Map tiles            | OSM tiles for the low-traffic demo only                          | Tile policy; switch to a provider if usage grows         |

## Secrets and configuration

- `.env.example` committed with every variable documented and no real values.
- Real secrets only in local `.env` and in the host's or GitHub's encrypted secrets.
- Required: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGINS`, `TILE_URL`, `TILE_USER_AGENT`; optional: `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_ENABLED`, `FCM_*`.
- Secret scanning runs in CI; any leaked secret is rotated immediately.

## Release process

1. All Phase 09 exit criteria met.
2. Merge `develop` → `main` through a PR with green checks.
3. Tag `v1.0.0` with release notes.
4. Deploy demo (if hosting verified) and run the smoke checklist.
5. Update README badges, screenshots and the Notion project (GitHub URL, Live Demo URL, Status).

## Rollback

App deploys are versioned; roll back to the previous release tag. Migrations are reversible, and destructive migrations require a backup first.
