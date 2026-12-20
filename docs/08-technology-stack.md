# 08 · Technology Stack

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

Stack additions (planned, not installed):

- **Maps:** OpenStreetMap data and tiles, flutter_map, Nominatim (via a backend proxy with cache and rate limits), Geolocator, PostgreSQL + PostGIS, Socket.IO. Routing behind a provider interface: pgRouting (self-hosted, owner decision 2026-12-19, already built) with OSRM or GraphHopper evaluated in task 135. Docker/WSL stay excluded, so OSRM/GraphHopper count only if they run natively for free. Borama OSM coverage is audited before relying on it.
- **AI:** provider interface with Gemini (free tier) and Ollama + Qwen (local) evaluated on Somali/English accuracy (task 84). No paid AI.
- **Reports:** PDF and .xlsx export with free open-source libraries (chosen in task 144).
- **Web:** one Next.js app (task 137).
- **Hosting:** Vercel Hobby (web), Render free (API + Socket.IO), Supabase Free (PostgreSQL + PostGIS), Firebase App Distribution (APK). Local development stays on native Windows PostgreSQL. See [18 Cost Planning](18-cost-planning.md).

> Free-first. No paid service is used without approval. Service limits below were checked on 2026-12-14 and must be rechecked before each service is adopted, because providers change them.

## Mobile

| Technology       | Purpose                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| Flutter + Dart   | One codebase for the Customer and Driver app (Android first, iOS-ready) |
| Riverpod         | State management and dependency injection; testable providers           |
| GoRouter         | Declarative routing with role-based redirects                           |
| Dio              | HTTP client with interceptors for auth and token refresh                |
| socket_io_client | Realtime tracking and status events                                     |
| flutter_map      | OpenStreetMap tiles and markers without a paid map SDK                  |
| Geolocator       | GPS position stream with permission handling                            |

## Backend

| Technology                          | Purpose                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| Node.js (LTS) + TypeScript (strict) | Runtime and type safety                                            |
| Express.js                          | REST API framework                                                 |
| Socket.IO                           | Realtime channels with rooms and reconnection                      |
| JWT                                 | Stateless access tokens; refresh tokens stored hashed              |
| Zod                                 | Validation for requests, socket payloads and environment variables |

## Database

| Technology | Purpose                                                 |
| ---------- | ------------------------------------------------------- |
| PostgreSQL | Relational store with constraints and transactions      |
| PostGIS    | Geography types, distance, nearby queries, GiST indexes |
| Migrations | Versioned SQL migrations (tool decision recorded below) |

## Web

| Technology             | Purpose                                                        |
| ---------------------- | -------------------------------------------------------------- |
| Next.js + TypeScript   | Two separate apps: Company Dashboard and Super Admin Dashboard |
| Tailwind CSS           | Utility styling mapped to GAARSI design tokens                 |
| Reusable UI components | Shared component package used by both dashboards               |

## Maps

- **Data:** OpenStreetMap.
- **Display:** flutter_map (mobile) and a Leaflet-based map (web).
- **Geo queries:** PostGIS.

**OpenStreetMap tile policy (checked 2026-12-14).** The OSM Foundation's tile servers are donation-funded with limited capacity, and anyone using [tile.openstreetmap.org](http://tile.openstreetmap.org) must follow its tile usage policy. Practical rules for GAARSI:

- Send a valid, identifying User-Agent from the app.
- Always display “© OpenStreetMap contributors” attribution.
- Use the HTTPS tile URL and respect cache headers; no bulk or offline pre-downloading.
- The tile URL is a configuration value, not hard-coded, so a different provider can be swapped in.
- Heavy use (a widely distributed app) is not allowed on the OSM servers without permission. Development and demo use is acceptable; a public launch would require a third-party tile provider or a self-hosted tile server.

Source: [operations.osmfoundation.org/policies/tiles](http://operations.osmfoundation.org/policies/tiles)

## AI

- **Gemini API**, called only from the backend; the key never reaches a client.
- **Free tier status (checked 2026-12-14):** Google offers a non-expiring free tier with per-project limits on requests per minute, tokens per minute and requests per day; exact limits vary by model and are shown in Google AI Studio. Free-tier content may be used by Google to improve its products, while paid-tier content is not.
- **Consequences for GAARSI:**
  - Use a Flash or Flash-Lite model; read the exact model ID from AI Studio at implementation time (older model IDs are retired periodically).
  - Never send personal data to the model (PRV-05).
  - Enforce GAARSI's own per-user daily limit below the provider's limit and degrade to the fallback on any 429 or error.
  - AI is behind a feature flag and off by default in CI.

## Development and quality

| Tool                                             | Purpose                                              |
| ------------------------------------------------ | ---------------------------------------------------- |
| Git + GitHub                                     | Version control, pull requests                       |
| GitHub Actions                                   | CI: lint, type check, tests, build                   |
| Vitest                                           | Backend and web unit tests (fast, native TypeScript) |
| Supertest                                        | Backend HTTP integration tests                       |
| flutter_test + integration_test                  | Mobile unit, widget and integration tests            |
| Playwright                                       | Web dashboard end-to-end tests                       |
| ESLint + Prettier, dart format + flutter analyze | Code style and static analysis                       |

## Additional technologies (documented with justification)

The brief asks that every addition be justified. These are proposed and need your approval before adoption:

| Technology                              | Purpose                                                                          | Why it is needed                                         |
| --------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------- |
| pnpm workspaces                         | Monorepo package management for backend, two web apps and shared packages        | Share UI tokens and types without duplication            |
| node-pg-migrate                         | SQL migrations                                                                   | Plain SQL with PostGIS support, no heavy ORM abstraction |
| Kysely                                  | Type-safe SQL query builder                                                      | Typed queries while keeping full PostGIS SQL access      |
| Argon2 (node)                           | Password hashing                                                                 | Current recommended algorithm (SEC-01)                   |
| Pino                                    | Structured logging                                                               | JSON logs with request IDs (NFR-07)                      |
| Helmet, express-rate-limit              | HTTP security headers, rate limiting                                             | SEC-07, SEC-11                                           |
| Firebase Cloud Messaging                | Push notifications                                                               | Free push delivery to Android/iOS (FR-NOT-02)            |
| Leaflet / react-leaflet                 | Web maps                                                                         | Open-source OSM map for dashboards                       |
| Dedicated test database (`gaarsi_test`) | Real PostGIS database in integration tests (native locally, apt-installed in CI) | Tenant isolation is tested against a real database       |
| OpenAPI (zod-to-openapi) + Swagger UI   | API documentation generated from Zod schemas                                     | Docs stay in sync with validation                        |
| Lucide icons, Inter font                | Icons and typography                                                             | Free, consistent across Flutter and web                  |

## Hosting candidates (free tiers, to verify at Phase 10)

Backend and database hosting choices are deferred to the Deployment Plan; limits must be checked at that time, not assumed now.
