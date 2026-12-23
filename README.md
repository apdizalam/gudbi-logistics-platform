# GUDBI

**Smart Deliveries. Real-Time Tracking.**

GUDBI is a multi-company logistics and parcel delivery platform with real-time GPS tracking, initially focused on Borama, Somaliland. Customers request deliveries, drivers run them with live GPS, companies manage operations, and a platform Super Admin oversees everything.

> Status: project foundation in progress. Only the repository structure exists so far; no application has been initialised. Planning documents live in Notion and will be exported to `docs/`.

## Repository structure

| Path                         | Contents                                                      |
| ---------------------------- | ------------------------------------------------------------- |
| `mobile/app/`                | One Flutter app for Customer and Driver roles                 |
| `backend/`                   | Node.js + Express + TypeScript API, Socket.IO, modules, tests |
| `web/company-dashboard/`     | Company Management Dashboard (Next.js)                        |
| `web/super-admin-dashboard/` | Super Admin Dashboard (Next.js), separate app                 |
| `database/`                  | PostgreSQL/PostGIS migrations, seeds, documentation           |
| `brand/`                     | Brand assets and guidelines                                   |
| `design-system/`             | Design tokens, Flutter theme, web theme, component specs      |
| `docs/`                      | Project documentation                                         |
| `.github/`                   | Pull request template and CI workflows                        |

## Technologies

Flutter/Dart (Riverpod, GoRouter, Dio, flutter_map, Geolocator) - Node.js, Express, TypeScript, Socket.IO, Zod - PostgreSQL + PostGIS - Next.js + Tailwind CSS - GitHub Actions.

## Prerequisites

- Git, GitHub CLI, Node.js >= 20, and [pnpm](https://pnpm.io) (for the Node.js/web projects only)
- Flutter SDK (for `mobile/app`, once initialised)
- PostgreSQL with the PostGIS extension, installed natively on Windows (see [docs/database-setup-windows.md](docs/database-setup-windows.md)). The project does not use Docker.

## Setup

```sh
pnpm install
pnpm lint
pnpm format:check
```

Copy `.env.example` to `.env` and fill in values locally. Never commit `.env`.

pnpm workspaces cover `backend` and `web/*` only. The Flutter app is managed with Flutter tooling.

## Branch and PR workflow

- `main` - stable; changes arrive only through a PR from `develop`.
- `develop` - integration branch; PRs target it.
- `frontend` - Flutter and Next.js work. `backend` - API, database, sockets.
- Shared or project-wide work uses a short-lived branch (e.g. `chore/...`) with a PR into `develop`.
- Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`). Never force-push.
