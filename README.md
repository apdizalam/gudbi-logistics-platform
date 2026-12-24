<div align="center">

# GUDBI

### Smart Deliveries. Real-Time Tracking.

A multi-company delivery management and live GPS tracking platform, built first for **Borama, Somalia**.

[![Backend CI](https://github.com/apdizalam/gudbi-logistics-platform/actions/workflows/backend.yml/badge.svg?branch=main)](https://github.com/apdizalam/gudbi-logistics-platform/actions/workflows/backend.yml)
[![Web CI](https://github.com/apdizalam/gudbi-logistics-platform/actions/workflows/web.yml/badge.svg?branch=main)](https://github.com/apdizalam/gudbi-logistics-platform/actions/workflows/web.yml)
[![Mobile CI](https://github.com/apdizalam/gudbi-logistics-platform/actions/workflows/mobile.yml/badge.svg?branch=main)](https://github.com/apdizalam/gudbi-logistics-platform/actions/workflows/mobile.yml)

![Flutter](https://img.shields.io/badge/Flutter-mobile-172554?style=flat-square&logo=flutter&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-dashboards-172554?style=flat-square&logo=nextdotjs&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js%20%2B%20TypeScript-API-172554?style=flat-square&logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL%20%2B%20PostGIS-database-172554?style=flat-square&logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-real--time-172554?style=flat-square&logo=socketdotio&logoColor=white)
![Status](https://img.shields.io/badge/status-in%20active%20development-FF8A24?style=flat-square)

[Overview](#project-overview) · [Showcase](#application-showcase) · [Features](#core-features) · [Architecture](#system-architecture) · [Getting started](#getting-started) · [Status](#development-status)

</div>

---

## Project Overview

GUDBI is a delivery management and real-time tracking platform for businesses. It is **not a marketplace**: GUDBI does not sell products or take orders. A shop or delivery company receives an order through its usual channels (in person, by phone, WhatsApp or its own website) and uses GUDBI to run the delivery from dispatch to hand-over.

The platform has four kinds of user:

| User                    | Where they work                      | What they do                                                                 |
| ----------------------- | ------------------------------------ | ---------------------------------------------------------------------------- |
| **Customer**            | Flutter mobile app                   | Follows a parcel live on the map, with road-based ETA and a status timeline  |
| **Driver**              | The same Flutter app, driver role    | Receives assignments, updates status and shares GPS during active deliveries |
| **Company Admin/Staff** | Company Management Dashboard (web)   | Creates and assigns deliveries, manages drivers, monitors the fleet, reports |
| **Super Admin**         | Super Admin Dashboard (separate web) | Approves and suspends companies, manages platform users and configuration    |

Every client talks to one Node.js backend that owns identity, roles and company isolation, and stores everything in PostgreSQL with PostGIS. Live positions travel over Socket.IO, and road routes and ETAs are computed by pgRouting on an OpenStreetMap road network of Borama.

GUDBI is an AI-powered multi-company logistics platform designed for businesses in Borama, Somalia. Its core differentiator is the integration of specialized AI agents into delivery operations, combining intelligent address interpretation and automated delivery preparation with real-time GPS tracking and centralized dispatch.

The project is a software engineering portfolio project, started in December 2026. It is planned and tracked in Notion, with requirements, architecture and decisions exported to [`docs/`](docs/).

## Problem Statement

Businesses in Borama already receive orders, but the delivery itself is mostly coordinated by phone calls and messages. That creates recurring problems:

- **No shared view of a delivery.** Customers, drivers and the company each hold a different piece of the picture, and status is passed along by whoever answers the phone.
- **No live location or ETA.** The customer cannot see where the parcel is, and the company cannot see its fleet without calling each driver.
- **Manual, unrecorded assignment.** It is hard to know which driver is free, to share work fairly, or to show later who was responsible for a delivery.
- **Informal addresses.** Locations are often described by landmarks ("behind the market, the green gate"), which slows the last mile and is hard for software to geocode.
- **Little operational reporting.** Without structured records, simple questions such as completion rate, failure reasons or average delivery time go unanswered.
- **Two kinds of company.** Some operators have no software at all; others already have a system they will not replace.

These are design assumptions for a portfolio project, stated without invented statistics. Validating them with local businesses is a planned step.

## Proposed Solution

GUDBI connects everyone involved in a delivery through one secure, multi-tenant backend:

1. **The company creates the delivery** in its dashboard, or through its own system using a company API key.
2. **The company assigns a driver**, who sees the job in the mobile app and accepts it.
3. **The driver collects and delivers the parcel**, updating each status with one tap. GPS is shared only while the delivery is active.
4. **The customer follows the parcel live**: position on the map, the road route ahead, remaining distance, ETA and a full timeline.
5. **The company monitors and reports** from the dashboard. Companies with their own software receive signed webhooks instead.
6. **The Super Admin** approves companies before they can operate and oversees the platform.

The backend validates every status change against a strict lifecycle (`PENDING → ASSIGNED → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED`, with `FAILED` and `CANCELLED`), records it as an event and pushes it to everyone authorized to see it.

**AI-powered logistics — core differentiator:** The Smart Address Assistant is designed to interpret Somali landmark descriptions and suggest locations for confirmation. The AI Delivery Creation Agent is designed to prepare structured delivery drafts from customer messages, reducing repetitive work and errors.

> **Business model update (2026-12-20).** The official model is now company-created deliveries only. The current mobile app still contains the earlier customer delivery-request flow; moving creation entirely to companies is planned (task 136). See [Development Status](#development-status).

## Application Showcase

> **About these images.** The five images below are **design concept mockups** of the GUDBI mobile app, prepared for presentation. They are not screenshots of the running app and use fictional demo data. They show the intended look and journey; a few elements in them (in-app chat, social sign-in, the notification bell) are not implemented, as noted under each image.

### 1. Brand and launch screen

<p align="center">
  <img src="docs/assets/screenshots/01-splash-screen-concept.png" alt="GUDBI launch screen concept: the white GUDBI wordmark on a navy background, underlined by an orange route line that ends in a location pin, shown on a phone" width="360">
</p>

The launch screen introduces GUDBI's visual identity: a navy base, the white wordmark and an orange route line running from a starting point to a destination pin. The same line, a journey from pickup to drop-off, is the brand's core idea, and it returns throughout the app in routes, progress bars and markers. Navy (`#172554`) and orange (`#FF8A24`) are the official brand colours, defined once as design tokens and shared by the Flutter app and both web dashboards.

### 2. Onboarding in Somali

<p align="center">
  <img src="docs/assets/screenshots/02-onboarding-somali-concept.jpg" alt="Four phone screens in Somali: the GUDBI splash screen, then three onboarding pages titled Dir xirmadaada, La soco safarka and Hubi inay gaadhay, each with an illustration and an orange button" width="100%">
</p>

First-time users see three short onboarding pages that explain the whole service before they sign in: **send** a parcel (_Dir xirmadaada_), **follow** its journey on the map (_La soco safarka_) and **confirm** it arrived (_Hubi inay gaadhay_). The screens are shown in Somali, the first language of GUDBI's users; every string in the app is available in Somali and English, and the language can be changed at any time from the top bar or the profile. Users can skip onboarding or go straight to log in.

### 3. From onboarding to the customer home

<p align="center">
  <img src="docs/assets/screenshots/03-onboarding-to-home-concept.jpg" alt="Five phone screens showing the full first-run sequence in Somali, ending on the customer home screen with the greeting Salaan, Aamina, a new delivery button and an active delivery card" width="100%">
</p>

This sequence continues the first-run experience to the place customers return to every day: the home screen. After signing in, the customer is greeted by name and sees their active deliveries as cards with the tracking code, company, pickup, destination and current status, plus a button to open live tracking. The bottom navigation gives one-tap access to Home, Deliveries (full history with search and status filters) and Profile.

### 4. Home and live tracking

<p align="center">
  <img src="docs/assets/screenshots/04-home-and-live-tracking-concept.png" alt="Two phone screens: the customer home with an in-transit delivery from Borama Regional Hospital to Sheikh Abdirahman School, and the live tracking map with a motorbike on an orange road route, 10 minutes and 5.3 km left, estimated arrival 8:10 AM" width="100%">
</p>

Live tracking is the centre of GUDBI. Opening an in-transit delivery shows a map-first screen built on OpenStreetMap: the driver's motorbike marker turns with its heading, the road route ahead is drawn from the backend's pgRouting answer (never a straight line), and the pickup becomes a green check once the parcel is collected. The sheet below gives the time left, the remaining road distance, the estimated arrival time and how recently the driver's position was updated, so a stale position is never presented as live. Map controls zoom, re-centre on the driver, fit the whole route or open a full-screen map.

_Not yet implemented in this mockup:_ the Chat tab (in-app messaging is planned, task 145) and the notification bell.

### 5. The complete customer and driver journey

<p align="center">
  <img src="docs/assets/screenshots/05-customer-and-driver-journey-concept.png" alt="Overview board of sixteen numbered GUDBI screens: the customer flow from splash, onboarding, login and registration to home, choosing a company, pickup and destination, delivery details, live tracking, delivery status and chat, and the driver flow from company account login to the driver dashboard and profile" width="100%">
</p>

This overview places every main screen on one board. The **customer flow** runs from opening the app through onboarding, registration or login, to following a delivery live and seeing its completed timeline. The **driver flow** shows that drivers sign in with an account issued by their company, see their assignments, pick up the parcel, update its status and complete the delivery.

How this board relates to the current product:

- Screens 08–10 (choose a company, pickup and destination, delivery details) show the customer delivery request, which exists in the app today but is being replaced by company-created deliveries (task 136).
- Screen 13 (chat) is planned (task 145). The Google and Apple buttons on the login screen are a design idea, not a planned feature; login uses phone number and password.

## Core Features

✅ implemented and covered by CI · 🔜 planned

### Customer (mobile)

- ✅ Registration, login with phone number and password, automatic session renewal
- ✅ Onboarding, home with active deliveries, delivery history with search and status filters
- ✅ Live tracking: driver marker with heading, road route, remaining distance, ETA, progress, live/stale/offline states, full-screen map
- ✅ Automatic status timeline; polling fallback when the live connection drops
- ✅ Somali and English, switchable at any time
- ✅ Delivery request flow (company, map-pin pickup and destination, parcel details, price quote), to be retired by task 136
- 🔜 Incoming deliveries addressed to me and tracking by code (task 141)
- 🔜 Delivery PIN and receipt confirmation (task 140), in-app messaging and calling the driver (task 145)

### Driver (mobile)

- ✅ Company-issued account, forced password change on first login
- ✅ Online/offline availability, assignment list, accept, pickup, in transit, delivered or could not deliver
- ✅ GPS shared every 5 seconds only during an active delivery, and stopped on completion
- ✅ Road route to the pickup and destination, driver history, vehicle details
- 🔜 PIN verification and proof of delivery

### Company Management Dashboard (web)

- ✅ Overview, deliveries list and detail, creating deliveries, assignment queue
- ✅ Driver management: create, edit, deactivate and reactivate driver accounts
- ✅ Staff accounts, company settings and pricing
- ✅ Live fleet map over Socket.IO
- ✅ Delivery reports with CSV export, company audit log
- ✅ Integrations: company API keys and HMAC-signed webhooks, tested against a mock partner
- 🔜 Live monitoring with ETA and delays, proof of delivery (task 143); PDF and Excel reports (task 144)

### Super Admin Dashboard (web)

- ✅ Company approval, activation and suspension
- ✅ Platform users, platform statistics, configuration and audit log

### Platform

- ✅ Tenant isolation enforced in the API and by PostgreSQL row-level security, with a generated isolation test suite
- ✅ Append-only audit log, rate limiting, security headers, CORS allowlist
- ✅ Road routing with pgRouting over Borama's OpenStreetMap roads, with automatic re-routing when the driver leaves the route
- ✅ Address search through a backend Nominatim proxy with caching and rate limits; manual map pin always available
- ✅ GPS retention policy: one history point per minute, deleted after 24 hours (configurable)

## User Roles and Workflow

```mermaid
sequenceDiagram
    autonumber
    participant SA as Super Admin
    participant CO as Company Admin / Staff
    participant DR as Driver
    participant CU as Customer
    SA->>CO: Approves the company account
    CO->>DR: Creates the driver account
    CO->>CO: Creates the delivery
    CO->>DR: Assigns the delivery
    DR->>CO: Accepts and picks up the parcel
    DR-->>CU: Live GPS, route and ETA (Socket.IO)
    DR->>CU: Delivers the parcel
    CO-->>CO: Sees the confirmation, history and reports
```

- **Super Admin.** Reviews new company registrations; a company can sign in only after approval and can be suspended at any time.
- **Company Admin and Staff.** Run one company's operations. The backend scopes every request to that company; another company's data is never reachable, even with a modified request.
- **Driver.** Drivers **cannot register themselves**. Each driver account is created and managed by their company, which can edit or deactivate it. The driver signs in with the company-issued credentials, sets a new password on first login, goes online and works through their assignments.
- **Customer.** Registers in the mobile app and follows their deliveries. Customers see only deliveries that involve them, and see the driver's position only while the delivery is active.

One Flutter app serves both customers and drivers; the role in the signed-in account decides which navigation shell opens.

## AI Integration

> **Status: planned, not implemented.** Both features below are designed and scheduled (tasks 84, 91, 90, 148 and 94), but no AI code exists yet. GUDBI works fully without AI, and will keep a manual path for every AI-assisted step.

GUDBI's MVP includes exactly two AI features, each aimed at a specific source of friction in local deliveries:

**01 · Smart Address Assistant.** Many delivery locations are described in words, in Somali or English, rather than by a street address. The assistant will turn such a description into a structured address, propose candidate locations and landmarks, ask clarifying questions when the description is ambiguous, and produce short final-mile instructions for the driver. The user always confirms the location on the map, and the assistant never invents exact coordinates.

**02 · AI Delivery Creation Agent.** Company staff often receive orders as WhatsApp messages. "Create with AI" in the Company Dashboard will read pasted text first, and later voice notes and invoice or receipt images, and fill in the delivery form. Nothing is created until a staff member reviews and confirms the form.

Design rules for both: AI runs only on the backend behind a replaceable provider interface (Google Gemini is the selected AI provider; a local Ollama model remains an alternative under evaluation), API keys never reach a client, personal data is not sent to the model, the AI never invents statuses, locations or amounts, and every failure falls back to the manual flow. A dedicated AI safety test suite is planned.

## Technology Stack

| Category                    | Technologies                                                                                                                                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mobile application**      | Flutter (stable 3.50), Dart, Riverpod, GoRouter, Dio, flutter_map, Geolocator, socket_io_client, flutter_secure_storage, Lucide icons                                       |
| **Web dashboards**          | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Leaflet, shared `@gudbi/ui` component and `@gudbi/ui-tokens` design-token packages                                        |
| **Backend and APIs**        | Node.js (20+), Express 5, TypeScript (strict), Zod, JWT access and refresh tokens (jose), Argon2 password hashing, Pino logging, Helmet, express-rate-limit                 |
| **Database and geospatial** | PostgreSQL 16, PostGIS 3, pgRouting, node-pg-migrate (plain SQL migrations), row-level security                                                                             |
| **Real-time communication** | Socket.IO with authorized rooms per company and per delivery; REST polling as fallback                                                                                      |
| **Maps and routing**        | OpenStreetMap tiles and data, pgRouting road routing (default), optional self-hosted OSRM adapter, Nominatim geocoding via a backend proxy                                  |
| **AI and LLM integration**  | Google Gemini API; backend AI provider interface; Ollama under evaluation                                                                                      |
| **Testing and deployment**  | Vitest, Supertest, flutter_test, Playwright, ESLint, Prettier, `flutter analyze`, GitHub Actions; planned free hosting: Vercel, Render, Supabase, Firebase App Distribution |

All services are chosen to keep development and the demo at zero monthly cost. The project does not use Docker; PostgreSQL runs natively.

## System Architecture

```mermaid
flowchart TB
  APP["Flutter app<br/>Customer + Driver"]
  CD["Company Dashboard<br/>Next.js"]
  SAD["Super Admin Dashboard<br/>Next.js"]
  PS["Partner system<br/>company API key"]

  subgraph API["Backend · Node.js + Express + TypeScript"]
    HTTP["REST API<br/>auth · roles · company context"]
    RT["Socket.IO<br/>delivery and company rooms"]
    MOD["Domain modules<br/>deliveries · drivers · companies<br/>reports · integrations · audit"]
    GEO["Routing and geocoding"]
    AI["AI service (planned)"]
  end

  DB[("PostgreSQL<br/>PostGIS · pgRouting")]
  NOM["Nominatim"]
  LLM["LLM provider (planned)"]
  OSM["OpenStreetMap tiles"]

  APP -- REST --> HTTP
  CD -- REST --> HTTP
  SAD -- REST --> HTTP
  PS -- REST --> HTTP
  APP <-- live GPS --> RT
  CD <-- fleet map --> RT
  HTTP --> MOD
  RT --> MOD
  MOD --> DB
  MOD --> GEO
  GEO --> DB
  GEO --> NOM
  MOD -. signed webhooks .-> PS
  MOD -.-> AI -.-> LLM
  APP -. tiles .-> OSM
  CD -. tiles .-> OSM
```

- **The backend is the only authority.** Every REST request and socket event is authenticated, and the user's role and company membership are loaded from the database; company IDs sent by a client are never trusted. The API connects as a restricted database role, so PostgreSQL row-level security enforces company isolation as a second layer.
- **Live tracking.** The driver app sends its position every 5 seconds over Socket.IO. The backend checks that the driver is assigned to an active delivery, stores the latest position, keeps one history point per minute, and broadcasts to the delivery's room (customer) and the company's room (fleet map).
- **Routes and ETA.** The backend computes road routes with pgRouting inside the database, recalculates when the driver leaves the route, and returns distance, duration, ETA and progress. No delivery position is sent to an outside routing service.
- **Resilience.** Clients reconnect with backoff and fall back to REST polling; the map shows how old the last position is rather than pretending it is live.
- **Integrations.** Companies with their own systems create deliveries with an API key and receive status events as HMAC-SHA256-signed webhooks, with timestamps against replay and retries with backoff.

More detail: [09 System Architecture](docs/09-system-architecture.md) · [11 Database Design](docs/11-database-design.md) · [Map services report](docs/map-services-borama.md).

## Project Structure

```text
gudbi-logistics-platform/
├── mobile/app/                  Flutter app (Customer and Driver), not part of the pnpm workspace
│   ├── lib/core/                config, design system, map, network, realtime, router, l10n
│   ├── lib/features/            auth, customer, driver, deliveries, new_delivery, history, profile, home
│   └── test/                    unit, widget and golden tests
├── backend/                     Express + TypeScript API and Socket.IO server
│   ├── src/modules/             auth, company, deliveries, tracking, routing, geocoding,
│   │                            integrations, admin, audit, onboarding, health, me
│   ├── src/sockets/             real-time rooms and events
│   ├── src/tools/               road import, demo data, GPS demo drive, mock partner
│   └── tests/                   unit and integration tests (Vitest + Supertest)
├── web/
│   ├── company-dashboard/       Company Management Dashboard (Next.js, port 3001)
│   ├── super-admin-dashboard/   Super Admin Dashboard (Next.js, port 3002)
│   └── e2e/                     Playwright end-to-end and accessibility tests
├── packages/                    shared web packages: ui, ui-tokens, web-auth
├── database/migrations/         versioned SQL migrations (PostGIS, tenancy, RLS, routing, ...)
├── design-system/               design tokens and their generators
├── brand/                       brand assets and guidelines
├── docs/                        product, architecture and planning documents
├── scripts/                     local database setup, raw colour check
└── .github/workflows/           backend, web and mobile CI
```

## Getting Started

### Prerequisites

- **Node.js 20+** and **pnpm**
- **PostgreSQL 16** with **PostGIS 3** and **pgRouting**, installed natively (Windows guide: [docs/database-setup-windows.md](docs/database-setup-windows.md))
- **Flutter** stable 3.50 or newer, with an Android emulator or device, for the mobile app

### 1. Install and configure

```sh
git clone https://github.com/apdizalam/gudbi-logistics-platform.git
cd gudbi-logistics-platform
pnpm install
cp .env.example .env
```

`.env.example` documents every variable and contains placeholders only. Never commit `.env`. In development, empty JWT secrets are replaced with random values for that run.

### 2. Set up the database

```sh
node scripts/setup-local-db.mjs   # creates gudbi_dev and gudbi_test, enables PostGIS and pgRouting,
                                  # and writes the database URLs into .env
pnpm db:migrate                   # applies all migrations
pnpm db:seed                      # creates the first Super Admin (asks for the password)
pnpm routing:import               # optional: imports Borama's OpenStreetMap roads for road routing
pnpm db:demo                      # optional: fictional Borama demo data
```

The setup script asks for the `postgres` superuser password and never prints or stores it.

### 3. Run the services

```sh
pnpm --filter backend dev                  # API and Socket.IO on http://localhost:4000
pnpm --filter company-dashboard dev        # http://localhost:3001
pnpm --filter super-admin-dashboard dev    # http://localhost:3002
```

Add both dashboard origins to `CORS_ORIGINS` in `.env`, for example `http://localhost:3001,http://localhost:3002`.

### 4. Run the mobile app

```sh
cd mobile/app
flutter pub get
flutter run                                         # Android emulator: API at http://10.0.2.2:4000
flutter run --dart-define=API_BASE_URL=https://...  # any other backend
```

### Quality checks

```sh
pnpm lint && pnpm typecheck && pnpm test                    # backend, web and shared packages
cd mobile/app && flutter analyze && flutter test            # mobile
```

Backend integration tests run against the separate `gudbi_test` database when `TEST_DATABASE_URL` is set. CI runs the same checks on every pull request: the backend suite against a real PostgreSQL + PostGIS + pgRouting database, both dashboards with Playwright, and the Flutter analysis and tests, with a release APK built on `main`.

## Development Status

GUDBI is in active development. The foundations, authentication, both web dashboards, the delivery lifecycle and real-time tracking are built and tested; the business-model migration, delivery verification, AI features and deployment are next.

| Phase                               | Status                                                  |
| ----------------------------------- | ------------------------------------------------------- |
| 01 Planning and documentation       | Written; under owner review                             |
| 02 Project foundation               | ✅ Done                                                 |
| 03 Authentication and authorization | ✅ Done                                                 |
| 04 Mobile application               | Core customer and driver app done; 5 tasks planned      |
| 05 Web dashboards                   | Both dashboards done; unification and new pages planned |
| 06 Delivery management              | Lifecycle, assignment and pricing done; 4 tasks planned |
| 07 Real-time tracking               | Live GPS and road routing done; map services in review  |
| 08 AI and notifications             | 🔜 Planned                                              |
| 09 Testing and stabilization        | 🔜 Planned (CI already runs on every change)            |
| 10 Landing page and release         | 🔜 Planned                                              |

**Planned next**

- Company-only delivery creation; customers see incoming deliveries and track by code (tasks 136, 141)
- Delivery PIN, recipient confirmation and proof of delivery (task 140)
- In-app messaging and calling the driver (task 145)
- One unified Next.js web app for landing, login, company and admin areas (task 137)
- Live monitoring with ETA and delays; PDF and Excel reports (tasks 143, 144)
- Smart Address Assistant and AI Delivery Creation Agent (tasks 84, 91, 90, 148, 94)
- Free demo deployment: Vercel, Render, Supabase and an APK through Firebase App Distribution (task 138 and related)

**Known limitations**

- The public OpenStreetMap tile servers are suitable for development and demos only; a public launch needs a tile provider or a self-hosted tile server.
- Borama's neighbourhood names are not in OpenStreetMap, so addresses rely on landmarks and map pins.
- Live tracking has been verified on Android emulators with simulated GPS, not yet on physical devices.

## Contributing

`main` is stable and changes reach it only through a pull request from `develop`. Work happens on short-lived branches with pull requests into `develop`, using Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`). Every pull request must pass the backend, web and mobile CI checks.

---

<div align="center">
<sub>Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · Fonts: Plus Jakarta Sans and Inter (SIL Open Font License) · Icons: Lucide (ISC)</sub>
</div>
