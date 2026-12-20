# 07 · Modules & Features

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

Removed from the customer module: delivery request form and company selection. Added modules: Delivery verification (PIN, recipient confirmation, proof of delivery), Messaging (per-delivery chat, call via dialer), Customer management and Staff permissions (company), Reports and exports (company), Mapping services (geocoding proxy, routing provider interface, Borama coverage), AI 01 Smart Address Assistant, AI 02 Delivery Creation Agent. The two web dashboards merge into one Next.js app with Public, Auth, Company, Super Admin and Download areas.

## Backend modules (`backend/src/modules/`)

Each module owns its routes, controller, service, repository, Zod schemas and tests.

| Module          | Responsibility        | Key features                                                                      |
| --------------- | --------------------- | --------------------------------------------------------------------------------- |
| `auth`          | Identity and sessions | Register, login, refresh rotation, logout, password change, role claims           |
| `users`         | User profiles         | Profile read/update, saved places, deactivation                                   |
| `companies`     | Tenants               | Registration, approval state, settings, pricing, staff membership                 |
| `drivers`       | Driver management     | Create, availability, vehicle info, load, eligibility checks                      |
| `deliveries`    | Core domain           | Create, fee calculation, state machine, assignment, cancellation, history, events |
| `tracking`      | Location              | Location ingest, latest position, authorized fan-out, retention cleanup           |
| `notifications` | Messaging             | In-app notifications, push dispatch, preferences                                  |
| `ai`            | Assistant             | Chat endpoint, tool layer, address clarification, fallback, usage limits          |
| `integrations`  | External systems      | API keys, webhook config, signed delivery with retries, mock partner              |
| `reports`       | Reporting             | Company and platform aggregates, CSV export                                       |
| `admin`         | Platform              | Company approval and suspension, user management, platform config                 |
| `audit`         | Accountability        | Append-only audit log, query API                                                  |

## Shared backend layers

| Layer           | Contents                                                                            |
| --------------- | ----------------------------------------------------------------------------------- |
| `config/`       | Env parsing with Zod, fail fast on missing variables                                |
| `middleware/`   | Request ID, auth, role guard, tenant context, rate limit, error handler, validation |
| `services/`     | Cross-module services: geo (PostGIS helpers), mailer/push adapters, clock           |
| `sockets/`      | Socket.IO server, auth handshake, room authorization, event handlers                |
| `integrations/` | Provider adapters: Gemini, FCM, webhook sender                                      |

## Mobile app features (`mobile/app/lib/features/`)

| Feature         | Customer                         | Driver                                        |
| --------------- | -------------------------------- | --------------------------------------------- |
| `auth`          | Register, login                  | Login, first-login password set               |
| `home`          | Active deliveries, quick request | Today's jobs, online toggle                   |
| `deliveries`    | Create, detail, timeline, cancel | Assigned list, accept/decline, status actions |
| `tracking`      | Live driver map                  | Location sharing service, active job map      |
| `history`       | Past deliveries                  | Completed jobs                                |
| `places`        | Saved places, map picker         | —                                             |
| `assistant`     | AI chat, address helper          | —                                             |
| `notifications` | Inbox, push handling             | Inbox, push handling                          |
| `profile`       | Profile, language, logout        | Profile, vehicle, logout                      |

Shared: `core/theme` (tokens), `core/network` (Dio, interceptors, token refresh), `core/realtime` (socket client), `core/l10n` (Somali/English), `core/router` (GoRouter with role-based redirects).

## Company Dashboard pages

Overview · Deliveries (list, detail, create) · Assign (queue of pending deliveries with eligible drivers) · Drivers · Live Map · Reports · Notifications · Settings (Profile, Pricing, Staff, Integrations, Audit log).

## Super Admin Dashboard pages

Overview (platform statistics) · Companies (list, applications, detail, suspend/activate) · Users · Platform Configuration (AI, limits, feature flags, service area) · Audit Logs.

## Feature-to-requirement map

| Feature area       | Requirements                                              |
| ------------------ | --------------------------------------------------------- |
| Authentication     | FR-AUTH-01–06, SEC-01–03, SEC-07                          |
| Delivery lifecycle | FR-CUS-01–07, FR-DRV-04–08, FR-CMP-03–05, BR-01–08        |
| Tracking           | FR-CUS-04, FR-DRV-07, FR-CMP-06, BR-07, SEC-08, PRV-01–03 |
| AI                 | FR-AI-01–05, SEC-12, PRV-05                               |
| Platform admin     | FR-ADM-01–08, BR-10, SEC-09                               |
| Integrations       | FR-INT-01–03                                              |
