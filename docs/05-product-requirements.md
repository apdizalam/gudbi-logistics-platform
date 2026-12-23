# 05 · Product Requirements Document

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

These changes override the requirements below where they conflict.

- **Retired:** FR-CUS-01 (customer creates a delivery request) and customer company selection. Creation is FR-CMP-03 only (Company Admin, authorized Staff, partner API). Migration: tasks 136, 139.
- **Customer, new:** incoming deliveries; track by code with a second factor; ETA and remaining road distance from real routing only; driver info; call driver; per-delivery messaging; delivery PIN and receipt confirmation; saved addresses with city/district/neighbourhood/landmark; profile photo (tasks 141, 145, 146, 140).
- **Driver, new:** decline; pickup confirmation; navigation to pickup and destination; PIN verification; proof of delivery; customer contact (tasks 147, 140, 16, 145).
- **Company, new:** staff permissions; customer management; reassign; delayed deliveries; ETA per delivery; confirmation and proof view; Reports with daily/weekly/monthly/yearly/custom ranges and PDF/Excel export computed in PostgreSQL (tasks 86, 142, 143, 144).
- **Web:** one Next.js app with role-based areas; backend-enforced permissions (task 137).
- **AI (FR-AI rewritten):** FR-AI-01 Smart Address Assistant; FR-AI-02 AI Delivery Creation Agent (text, then voice and images); staff confirmation required; never invents coordinates, statuses or values; works with AI off (tasks 84, 91, 90, 148, 94). The customer chat assistant is no longer in scope.
- **Maps:** OpenStreetMap, flutter_map, Nominatim through a backend proxy, Geolocator, PostGIS, Socket.IO, replaceable routing provider (pgRouting now; OSRM/GraphHopper evaluated) (task 135).

> Version 1.0 · 2026-12-14 · Status: Draft for review. Requirement IDs (FR-, NFR-, BR-, SEC-, PRV-) are referenced from tasks and tests.

## 1. Product vision

Make every delivery in Borama visible, coordinated and trustworthy, for the customer waiting for a parcel, the driver carrying it, and the company running the operation, whether or not that company already has its own software.

## 2. Product goals

| ID  | Goal                                                                                                |
| --- | --------------------------------------------------------------------------------------------------- |
| G1  | A customer can request, track and receive a delivery end to end in the app                          |
| G2  | A company can run daily delivery operations entirely from the Company Dashboard                     |
| G3  | Live driver location is visible to authorized viewers within seconds, only during active deliveries |
| G4  | No company can ever read or change another company's data                                           |
| G5  | The platform remains fully usable when AI is unavailable                                            |
| G6  | The codebase, tests and documentation meet a professional portfolio standard                        |

## 3. Target users

Customers sending or receiving parcels in Borama; drivers employed by or contracted to delivery companies; delivery company owners and dispatchers; the GUDBI platform operator (Super Admin).

## 4. User personas

> Personas are illustrative design tools, not real people.

| Persona                                     | Role                       | Context                                                                                       | Needs                                                                                        | Frustrations                                                    |
| ------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Hodan**, 29, shop owner                   | Customer                   | Sends goods to customers across town several times a week; uses her phone for everything      | Quick request, know when it is picked up and delivered, a record of past deliveries          | Calling the driver repeatedly to ask where they are             |
| **Abdirahman**, 34, delivery rider          | Driver                     | Rides a motorbike for one company; often in areas he doesn't know well                        | Clear list of today's jobs, exact location, one-tap status updates, low data and battery use | Vague directions; instructions scattered across calls and chats |
| **Fadumo**, 41, operations manager          | Company Admin              | Runs a small delivery company with about ten drivers; currently uses a notebook and messaging | See all deliveries and drivers at once, assign quickly, simple daily report                  | Not knowing who is free; no record when something goes wrong    |
| **Yusuf**, 38, IT lead at a larger operator | Company Admin (integrated) | Company already has an order system                                                           | Send orders to GUDBI by API and get status back by webhook, without changing systems         | Platforms that require full migration                           |
| **Platform operator**                       | Super Admin                | Runs GUDBI itself                                                                             | Approve trustworthy companies, suspend abuse, see platform health, audit sensitive actions   | Lack of oversight across tenants                                |

## 5. Problem statement

See **[03 · Problem Statement](03-problem-statement.md)**.

## 6. Proposed solution

See **[04 · Proposed Solution](04-proposed-solution.md)**.

## 7. Functional requirements

Priority: **M** = MVP must-have, **V2** = Version 2, **F** = future.

### 7.1 Authentication and accounts

| ID         | Requirement                                                                                                        | Priority |
| ---------- | ------------------------------------------------------------------------------------------------------------------ | -------- |
| FR-AUTH-01 | Customers register with name, phone number and password; email optional                                            | M        |
| FR-AUTH-02 | All roles log in and receive a short-lived access token (15 min) and a rotating refresh token (30 days, revocable) | M        |
| FR-AUTH-03 | Drivers cannot self-register; a Company Admin creates them and they set a password on first login                  | M        |
| FR-AUTH-04 | Companies apply through a registration form; accounts stay Pending until a Super Admin approves                    | M        |
| FR-AUTH-05 | Super Admin accounts are created only by seed script or by another Super Admin                                     | M        |
| FR-AUTH-06 | Users can log out (revokes refresh token) and change password                                                      | M        |
| FR-AUTH-07 | Password reset via verified phone OTP or email                                                                     | V2       |
| FR-AUTH-08 | Two-factor authentication for Super Admin and Company Admin                                                        | V2       |

### 7.2 Customer (Flutter)

| ID        | Requirement                                                                                                                                                                                          | Priority |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-CUS-01 | Create a delivery request: choose an active company, pickup and destination (map pin, saved place or typed landmark description), recipient name and phone, parcel description, size category, notes | M        |
| FR-CUS-02 | See a confirmation summary with the fee calculated by the backend from the company's pricing settings before submitting                                                                              | M        |
| FR-CUS-03 | View current deliveries with status and a timeline of status changes                                                                                                                                 | M        |
| FR-CUS-04 | Track the assigned driver on a live map while the delivery is active                                                                                                                                 | M        |
| FR-CUS-05 | View delivery history with search and filter by status                                                                                                                                               | M        |
| FR-CUS-06 | Receive notifications on assignment, pickup, nearby, delivered, failed                                                                                                                               | M        |
| FR-CUS-07 | Cancel a delivery before pickup                                                                                                                                                                      | M        |
| FR-CUS-08 | Use the AI assistant to ask about own deliveries and to clarify an address                                                                                                                           | M        |
| FR-CUS-09 | Save frequent places (home, shop)                                                                                                                                                                    | M        |
| FR-CUS-10 | Rate a completed delivery                                                                                                                                                                            | V2       |

### 7.3 Driver (Flutter)

| ID        | Requirement                                                                                                    | Priority |
| --------- | -------------------------------------------------------------------------------------------------------------- | -------- |
| FR-DRV-01 | Log in with company-issued credentials                                                                         | M        |
| FR-DRV-02 | View and edit own profile (photo, phone, vehicle type, plate)                                                  | M        |
| FR-DRV-03 | Toggle availability (online/offline)                                                                           | M        |
| FR-DRV-04 | View assigned deliveries with pickup, destination, landmark notes and recipient contact                        | M        |
| FR-DRV-05 | Accept or decline an assignment; when the company enables the open pool, accept eligible unassigned deliveries | M        |
| FR-DRV-06 | Update status: Picked up → In transit → Delivered, or Failed with a reason                                     | M        |
| FR-DRV-07 | Share GPS automatically only while a delivery is Accepted, Picked up or In transit                             | M        |
| FR-DRV-08 | Complete a delivery with a confirmation (recipient name; optional photo in V2)                                 | M        |
| FR-DRV-09 | View delivery history                                                                                          | M        |
| FR-DRV-10 | Navigate to pickup/destination via the device's map app                                                        | M        |
| FR-DRV-11 | Proof of delivery photo and signature                                                                          | V2       |

### 7.4 Company Admin and Staff (Web)

| ID        | Requirement                                                                                               | Priority |
| --------- | --------------------------------------------------------------------------------------------------------- | -------- |
| FR-CMP-01 | Secure login; access limited to own company                                                               | M        |
| FR-CMP-02 | Dashboard: today's deliveries by status, active drivers, alerts (unassigned, delayed, failed)             | M        |
| FR-CMP-03 | Manage deliveries: list, search, filter, view detail and timeline, create on behalf of a customer, cancel | M        |
| FR-CMP-04 | Manage drivers: create, edit, deactivate, see availability and current load                               | M        |
| FR-CMP-05 | Assign and reassign a driver to a delivery                                                                | M        |
| FR-CMP-06 | Live map of active deliveries and online drivers                                                          | M        |
| FR-CMP-07 | Basic reports: deliveries per day, completion rate, failure reasons, per-driver counts, CSV export        | M        |
| FR-CMP-08 | Company settings: profile, service area, pricing (base + per km), open pool on/off, staff accounts        | M        |
| FR-CMP-09 | Integration settings: create and revoke API keys, set webhook URL, view delivery log                      | M        |
| FR-CMP-10 | Staff roles with limited permissions (dispatcher can assign but not change settings)                      | M        |

### 7.5 Super Admin (separate Web app)

| ID        | Requirement                                                                               | Priority |
| --------- | ----------------------------------------------------------------------------------------- | -------- |
| FR-ADM-01 | Secure login, separate app and domain path from the Company Dashboard                     | M        |
| FR-ADM-02 | List, search and view companies                                                           | M        |
| FR-ADM-03 | Approve or reject company registrations with a reason                                     | M        |
| FR-ADM-04 | Activate or suspend companies; suspension blocks company logins and new deliveries        | M        |
| FR-ADM-05 | Manage platform users: search, view, deactivate, reset sessions                           | M        |
| FR-ADM-06 | Platform statistics: companies by status, deliveries per day, active drivers, AI usage    | M        |
| FR-ADM-07 | Platform configuration: AI on/off, AI daily limits, supported service area, feature flags | M        |
| FR-ADM-08 | Review audit logs with filters (actor, action, company, date)                             | M        |

### 7.6 AI assistant

| ID       | Requirement                                                                                                            | Priority |
| -------- | ---------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-AI-01 | Customer chat in Somali or English, replying in the language used                                                      | M        |
| FR-AI-02 | Delivery questions are answered only from data returned by backend tools scoped to the requesting user                 | M        |
| FR-AI-03 | Address clarification: turns a landmark description into a structured suggestion that the user must confirm on the map | M        |
| FR-AI-04 | If AI is disabled, rate-limited or failing, return a deterministic fallback response                                   | M        |
| FR-AI-05 | Every AI request is logged (user, tools called, latency, outcome) without storing full personal data                   | M        |

### 7.7 Notifications and integrations

| ID        | Requirement                                                                               | Priority |
| --------- | ----------------------------------------------------------------------------------------- | -------- |
| FR-NOT-01 | In-app notification list for every role                                                   | M        |
| FR-NOT-02 | Push notifications to the mobile app for delivery events                                  | M        |
| FR-NOT-03 | SMS notifications                                                                         | F        |
| FR-INT-01 | Company API keys (hashed at rest, shown once) to create and read the company's deliveries | M        |
| FR-INT-02 | Signed outgoing webhooks (HMAC-SHA256) on delivery status changes, with retries           | M        |
| FR-INT-03 | Integration demonstrated with a mock partner system only                                  | M        |

## 8. Non-functional requirements

| ID     | Requirement                                                                                                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| NFR-01 | Usability: core customer task (request a delivery) completes in under 2 minutes for a first-time user in moderated testing      |
| NFR-02 | Accessibility: WCAG 2.1 AA contrast; screen-reader labels on all interactive elements; 48dp touch targets                       |
| NFR-03 | Localization: Somali and English UI strings from day one (no hard-coded text)                                                   |
| NFR-04 | Reliability: realtime reconnects automatically; status changes are never lost if the socket drops (REST is the source of truth) |
| NFR-05 | Maintainability: TypeScript strict mode; lint and format checks in CI; modular backend by domain                                |
| NFR-06 | Testability: backend services at least 80% line coverage; every endpoint has an authorization test                              |
| NFR-07 | Observability: structured JSON logs with request IDs; health endpoint                                                           |
| NFR-08 | Low-bandwidth friendliness: compressed responses, paginated lists, map tiles cached on device within the tile policy            |
| NFR-09 | Portability: the whole stack runs locally from a documented native setup (PostgreSQL + PostGIS service, `pnpm dev`, Flutter)    |

## 9. User roles and permissions

| Capability                     | Customer                 | Driver                  | Company Staff                      | Company Admin                      | Super Admin              |
| ------------------------------ | ------------------------ | ----------------------- | ---------------------------------- | ---------------------------------- | ------------------------ |
| Create delivery                | Own                      | —                       | Own company                        | Own company                        | —                        |
| View delivery                  | Own                      | Assigned to them        | Own company                        | Own company                        | All (read-only, audited) |
| Assign driver                  | —                        | —                       | Own company                        | Own company                        | —                        |
| Update delivery status         | Cancel own before pickup | Assigned, per lifecycle | Cancel, mark failed                | Cancel, mark failed                | —                        |
| View live location             | Own active delivery      | Self                    | Own company drivers on active jobs | Own company drivers on active jobs | — (aggregate only)       |
| Manage drivers                 | —                        | Own profile             | View                               | Own company                        | Deactivate account       |
| Company settings and API keys  | —                        | —                       | —                                  | Own company                        | —                        |
| Reports                        | —                        | Own history             | Own company                        | Own company                        | Platform-wide            |
| Approve or suspend companies   | —                        | —                       | —                                  | —                                  | Yes                      |
| Platform config and audit logs | —                        | —                       | —                                  | Own company audit log              | Yes                      |

## 10. Business rules

| ID    | Rule                                                                                                                                                                                                                                                                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-01 | Delivery lifecycle: `PENDING → ASSIGNED → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED`. Side exits: `CANCELLED` (from PENDING, ASSIGNED, ACCEPTED), `FAILED` (from PICKED_UP or IN_TRANSIT, reason required). Declined assignment returns to PENDING. No other transitions are allowed. |
| BR-02 | Every status change records actor, timestamp, previous and new status, and optional location in `delivery_events`                                                                                                                                                                         |
| BR-03 | A delivery belongs to exactly one company, set from the customer's company choice or the API key's company, never from a client-supplied ID                                                                                                                                               |
| BR-04 | A driver can be assigned only if they belong to the same company, are active, online, and under the company's maximum concurrent deliveries (default 3)                                                                                                                                   |
| BR-05 | An assignment not accepted within the company's timeout (default 10 minutes) returns to PENDING and alerts the dispatcher                                                                                                                                                                 |
| BR-06 | Customers can cancel only before PICKED_UP                                                                                                                                                                                                                                                |
| BR-07 | GPS sharing starts at ACCEPTED and stops at DELIVERED, FAILED or CANCELLED, or when the driver goes offline                                                                                                                                                                               |
| BR-08 | Fees are calculated on the backend (base fee + per-km rate on straight-line PostGIS distance in MVP) and stored on the delivery; clients never send the fee                                                                                                                               |
| BR-09 | Payment in MVP is recorded as cash on delivery only; no online payment                                                                                                                                                                                                                    |
| BR-10 | Only companies in ACTIVE status can receive deliveries or log in; SUSPENDED blocks access immediately, including open sockets                                                                                                                                                             |
| BR-11 | Tracking codes are random, non-sequential and at least 10 characters                                                                                                                                                                                                                      |

## 11. Security requirements

| ID     | Requirement                                                                                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SEC-01 | Passwords hashed with Argon2id (bcrypt cost 12 as fallback)                                                                                                              |
| SEC-02 | JWT access tokens signed with a strong secret from environment; refresh tokens stored hashed and rotated on use with reuse detection                                     |
| SEC-03 | Every request resolves the user, role and company membership on the server; tenant scope comes from the token's verified membership, never from request bodies or params |
| SEC-04 | Resource ownership checks on every read and write (company, customer or driver ownership)                                                                                |
| SEC-05 | Database queries for tenant data always filter by company_id through a shared repository layer; PostgreSQL Row-Level Security added as defense in depth                  |
| SEC-06 | Input validation with Zod on every endpoint and socket event                                                                                                             |
| SEC-07 | Rate limiting on auth (5 attempts/min/IP+account), AI and public endpoints                                                                                               |
| SEC-08 | Socket.IO connections authenticate with the access token; room joins are authorized per delivery or company                                                              |
| SEC-09 | Audit log for sensitive actions: logins, approvals, suspensions, role changes, assignment changes, API key creation                                                      |
| SEC-10 | Secrets only in environment variables; `.env` never committed; secret scanning in CI                                                                                     |
| SEC-11 | Security headers (Helmet), strict CORS allowlist, HTTPS in any deployment                                                                                                |
| SEC-12 | AI prompts treat user text as untrusted; the model can only call read-only, user-scoped tools                                                                            |

## 12. Privacy requirements

| ID     | Requirement                                                                                                                                                               |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PRV-01 | Location is collected only from drivers during active deliveries, with clear in-app explanation and OS permission                                                         |
| PRV-02 | Customers see only the driver location for their own active delivery; access ends when the delivery ends                                                                  |
| PRV-03 | Raw location points are kept for 30 days at most, then reduced to the delivery summary. Demo: one history point a minute, kept 24 h (`LOCATION_RETENTION_HOURS`, 1–720 h) |
| PRV-04 | Recipient phone numbers are visible only to the assigned driver and company staff                                                                                         |
| PRV-05 | No personal data (names, phone numbers) is sent to the AI provider; delivery context is passed as minimal, redacted facts                                                 |
| PRV-06 | Users can request account deletion; personal fields are anonymized while delivery records needed for company reporting are kept                                           |
| PRV-07 | A plain-language privacy notice in Somali and English                                                                                                                     |

## 13. Performance requirements

| ID      | Target (local demo environment)                                                                      |
| ------- | ---------------------------------------------------------------------------------------------------- |
| PERF-01 | p95 REST response under 300 ms for list and detail endpoints at 50 concurrent users                  |
| PERF-02 | Driver location visible to the customer within 3 seconds of the update                               |
| PERF-03 | Driver location update interval: every 5–10 s while moving, reduced when stationary, to save battery |
| PERF-04 | Mobile cold start under 3 s on a mid-range Android device                                            |
| PERF-05 | Nearby-driver query (PostGIS, GiST index) under 50 ms for 1,000 drivers                              |

## 14. MVP scope

See **[06 · MVP Scope](06-mvp-scope.md)**.

## 15. Out of scope for MVP

Online payment gateways · advanced route optimization · machine-learning ETA prediction · warehouse management · complex financial accounting · loyalty systems · advanced analytics · production integrations with real external companies without authorization · dark mode · SMS · proof-of-delivery photos and signatures.

## 16. Future enhancements

See **[16 · Future Enhancements](16-future-enhancements.md)**.

## 17. Acceptance criteria (release level)

1. A new customer can register, create a delivery, watch the driver move on the map and see it marked Delivered, on a real Android device.
2. A driver can log in, go online, accept an assignment, progress it through every status and complete it; GPS stops automatically afterwards.
3. A Company Admin can create a driver, assign a delivery, watch it live, and export a report.
4. A Super Admin can approve a company, suspend it, and see the suspension take effect immediately (including socket disconnect).
5. The automated tenant-isolation suite shows that Company A cannot read, list, update or track anything belonging to Company B, through REST or Socket.IO.
6. With AI disabled, the assistant shows the fallback and all other flows still pass.
7. All CI checks pass on `main`: lint, type check, unit, integration and E2E tests.
8. README, architecture docs, API docs and demo instructions let a reviewer run the project locally.

## 18. Success metrics

As a portfolio project, success is measured by quality signals rather than business numbers:

| Metric                                                              | Target                                    |
| ------------------------------------------------------------------- | ----------------------------------------- |
| Release acceptance criteria met                                     | 8 of 8                                    |
| Backend service test coverage                                       | ≥ 80% lines                               |
| Cross-tenant access attempts that succeed in tests                  | 0                                         |
| Critical or high security issues open at release                    | 0                                         |
| Performance targets PERF-01 to PERF-05                              | Met and recorded with evidence            |
| Moderated usability test (5 people) completing “request a delivery” | ≥ 4 of 5 without help                     |
| Documentation                                                       | Every module has README and API reference |
