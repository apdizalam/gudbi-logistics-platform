# 09 · System Architecture

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

(1) The Company and Super Admin dashboards become one Next.js application with shared auth and design system; sections by path now (/login, /register, /company, /admin, /download), hostname routing later if a domain is approved. The backend remains the only authority for roles and company isolation. (2) New backend services: geocoding proxy and routing provider interface; delivery verification (PIN, confirmation, proof storage); messaging over Socket.IO rooms per delivery; reports computed in PostgreSQL with PDF/Excel export; AI provider interface (Gemini free / Ollama) used only by the two AI features. (3) Delivery creation is a company-side operation only. (4) Demo deployment: Vercel (web), Render (API + WSS), Supabase (DB); see [15 Deployment Plan](15-deployment-plan.md).

## High-level architecture

```mermaid
flowchart LR
  subgraph Clients
    M[Flutter app<br/>Customer + Driver]
    C[Company Dashboard<br/>Next.js]
    S[Super Admin Dashboard<br/>Next.js]
    P[Partner system<br/>API key]
  end
  subgraph Backend[Node.js + Express + TypeScript]
    GW[HTTP layer<br/>helmet, CORS, rate limit, request ID]
    AU[Auth + tenant context]
    MOD[Domain modules<br/>deliveries, drivers, companies, ...]
    RT[Socket.IO server]
    AI[AI service]
    NO[Notification service]
    IN[Integration layer<br/>webhooks]
    AD[Audit + logging]
  end
  DB[(PostgreSQL + PostGIS)]
  GEM[Gemini API]
  FCM[Firebase Cloud Messaging]
  OSM[OSM tiles]
  M -- REST + WS --> GW
  C -- REST + WS --> GW
  S -- REST --> GW
  P -- REST --> GW
  GW --> AU --> MOD
  M <-. socket .-> RT
  C <-. socket .-> RT
  RT --> AU
  MOD --> DB
  RT --> DB
  MOD --> AI --> GEM
  MOD --> NO --> FCM
  MOD --> IN --> P
  MOD --> AD --> DB
  M --> OSM
  C --> OSM
```

## Components

| Component             | Responsibility                                                            | Notes                                                                         |
| --------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Flutter app           | Customer and Driver experiences; role decided by the token after login    | One app, two navigation shells                                                |
| Company Dashboard     | Operations for one company                                                | Separate Next.js app, own login page                                          |
| Super Admin Dashboard | Platform oversight                                                        | Separate Next.js app, own login page; deployable on a separate path or domain |
| HTTP layer            | Security headers, CORS allowlist, compression, rate limiting, request IDs | Express middleware chain                                                      |
| Authentication        | Verifies JWT, loads user and active memberships from DB                   | Short cache, invalidated on suspension                                        |
| Authorization         | Role guards plus resource policies (`canViewDelivery(user, delivery)`)    | Central `policies/` folder, unit tested                                       |
| Tenant context        | Sets `companyId` for the request from verified membership                 | Never from body, params or headers set by clients                             |
| Domain modules        | Business logic; repositories always require a tenant context              | See [07 · Modules & Features](07-modules-and-features.md)                     |
| PostgreSQL + PostGIS  | System of record; geography columns, GiST indexes                         | Row-Level Security as a second guard                                          |
| Socket.IO             | Location and status push                                                  | Auth on handshake, authorized room joins                                      |
| AI service            | Prompting, tool execution, fallback, usage limits                         | Read-only, user-scoped tools only                                             |
| Notification service  | In-app records + FCM push                                                 | Event-driven from delivery events                                             |
| Integration layer     | API keys, outgoing webhooks with HMAC and retries                         | Mock partner for demo                                                         |
| Audit and logging     | Append-only audit table; Pino JSON logs                                   | No secrets or tokens in logs                                                  |

## Request lifecycle (REST)

1. Request ID assigned; rate limit checked.
2. JWT verified (signature, expiry, token version).
3. User loaded; account and company status checked (suspended → 403).
4. Role guard checks the route's allowed roles.
5. Tenant context set from the verified membership.
6. Zod validates params, query and body.
7. Service loads the resource **scoped by tenant** and runs the policy check (ownership).
8. Change is written in a transaction together with its `delivery_events` and `audit_logs` rows.
9. Domain event published in-process → Socket.IO fan-out, notifications, webhooks.

## Multi-tenancy model

- **Shared database, shared schema, `company_id` on every tenant-owned row.**
- Tenant-owned tables: deliveries, delivery_events, drivers, company_members, pricing, api_keys, webhooks, company audit entries, location points.
- Customers are platform-level users; their link to a company exists only through their deliveries.

**Three layers of defense:**

1. **Application:** repositories take a mandatory `TenantContext`; there is no repository method that reads tenant data without it. A lint rule forbids direct table access outside repositories.
2. **Policy:** every resource read passes through a policy function that checks ownership (company, customer or assigned driver).
3. **Database:** PostgreSQL Row-Level Security policies using `current_setting('app.company_id')` set per transaction. Even a missing `WHERE` clause cannot leak data.

**Never trusted:** `companyId` in request bodies, query strings, URL params or socket payloads. URL IDs identify a resource; whether the caller may see it is decided by the server.

Super Admin access to tenant data is read-only, goes through dedicated admin endpoints, and every access is audited.

## Realtime design (Socket.IO)

| Room            | Who may join                                                              | Events                                                                         |
| --------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `delivery:{id}` | The delivery's customer, the assigned driver, staff of the owning company | `delivery:status`, `delivery:location`                                         |
| `company:{id}`  | Staff of that company                                                     | `fleet:location`, `delivery:created`, `delivery:status`, `driver:availability` |
| `user:{id}`     | That user                                                                 | `notification:new`, `assignment:new`                                           |

- Handshake requires a valid access token; expired tokens are rejected and the client refreshes over REST, then reconnects.
- Join requests are checked by the same policy functions as REST.
- Drivers emit `driver:location` only while they have an active delivery; the server ignores and logs emissions otherwise.
- Server throttles fan-out to at most one location event per driver per 2 seconds.
- Suspension or logout disconnects the user's sockets immediately.
- REST stays the source of truth; sockets only push changes. Clients refetch on reconnect.

## AI service design

```mermaid
sequenceDiagram
  participant App as Flutter app
  participant API as Backend AI module
  participant T as Tools (user-scoped, read-only)
  participant G as Gemini API
  App->>API: POST /ai/chat {message}
  API->>API: Check AI enabled + user daily limit
  API->>G: System prompt + message + tool definitions (no personal data)
  G-->>API: Tool call: get_my_delivery_status(trackingCode)
  API->>T: Run with the caller's identity
  T-->>API: Verified facts (status, updated time, area name)
  API->>G: Tool result
  G-->>API: Answer in Somali or English
  API-->>App: Answer + structured facts card
  Note over API,App: Any error, timeout or 429 returns the deterministic fallback built from the same tools
```

- Tools: `list_my_active_deliveries`, `get_my_delivery_status`, `get_my_delivery_timeline`, `suggest_address_from_description`. All run with the caller's permissions.
- The app shows status, time and amounts from the **structured facts card returned by the backend**, not from the model's text, so a model mistake cannot show a wrong status or amount.
- Address clarification returns a candidate area or landmark plus a map pin suggestion; the user must confirm or move the pin before it is saved.

## Notification service

Delivery events → notification rules (who should be told) → in-app notification rows → FCM push for mobile users with a device token. Failed pushes are logged, not retried indefinitely.

## Integration layer

- **Inbound:** `X-API-Key` header; the key maps to exactly one company; keys are stored as SHA-256 hashes with a visible prefix for identification.
- **Outbound webhooks:** JSON payload, `X-Gaarsi-Signature` HMAC-SHA256 with a per-company secret, timestamp to prevent replay, retries with exponential backoff (1 min, 5 min, 30 min), delivery log visible in the dashboard.
- **Mock partner:** a small service in `tools/mock-partner` that creates orders via the API and verifies webhook signatures, used in tests and the demo.

## Audit and logging

- `audit_logs` is append-only (no UPDATE/DELETE grants for the app role): actor, role, company, action, target, metadata, IP, timestamp.
- Application logs: Pino JSON with request ID, user ID, company ID, route, status, latency. Passwords, tokens, API keys and precise locations are redacted.

## Key architecture decisions

| Decision            | Choice                                   | Reason                                                                 |
| ------------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| Tenancy             | Shared schema + company_id + RLS         | Simple to operate, strong when combined with RLS and tests             |
| Two web apps vs one | Two separate Next.js apps                | Separate navigation, permissions and attack surface for platform admin |
| Data access         | Kysely + SQL migrations                  | Full PostGIS power with type safety                                    |
| Realtime            | Socket.IO rooms, REST as source of truth | Reconnection built in; simple recovery                                 |
| AI                  | Tool calling with structured facts       | Prevents invented statuses and amounts                                 |
| Monorepo            | pnpm workspaces                          | Shared tokens, types and API client                                    |
