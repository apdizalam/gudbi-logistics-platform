# 12 · API Documentation Plan

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

Planned API changes: customer delivery creation removed (403 for customers); new endpoints for incoming deliveries, track by code, delivery PIN and confirmation, proof of delivery, messages, saved addresses, staff permissions, company customers, reports with PDF/Excel export, address search proxy, AI address assistant and AI delivery extraction. Each is documented in its task before release.

## Approach

- **Contract source:** Zod schemas in each module generate the OpenAPI 3.1 document (`zod-to-openapi`), so validation and documentation cannot drift.
- **Published at:** `/api/docs` (Swagger UI) in development; `docs/api/openapi.json` committed on each release.
- **Socket events:** documented in `docs/api/realtime.md` with payload schemas (AsyncAPI considered for V2).
- **Versioning:** URL prefix `/api/v1`. Breaking changes require `/api/v2`.

## Conventions

| Convention         | Rule                                                                 |
| ------------------ | -------------------------------------------------------------------- |
| Format             | JSON, camelCase fields, ISO 8601 UTC timestamps                      |
| Auth               | `Authorization: Bearer <access token>`; partner API uses `X-API-Key` |
| Pagination         | Cursor-based: `?limit=20&cursor=...` → `{ data, nextCursor }`        |
| Filtering          | `?status=IN_TRANSIT&from=2026-12-01`                                 |
| Errors             | `{ error: { code, message, details?, requestId } }`                  |
| Idempotency        | `Idempotency-Key` header on delivery creation                        |
| Rate limit headers | `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`          |

### Error codes

| HTTP | code                | Meaning                                                                       |
| ---- | ------------------- | ----------------------------------------------------------------------------- |
| 400  | VALIDATION_ERROR    | Zod validation failed                                                         |
| 401  | UNAUTHENTICATED     | Missing or invalid token                                                      |
| 403  | FORBIDDEN           | Authenticated but not allowed                                                 |
| 403  | COMPANY_SUSPENDED   | Company not active                                                            |
| 404  | NOT_FOUND           | Not found **or not visible to the caller** (no existence leak across tenants) |
| 409  | INVALID_TRANSITION  | Delivery status change not allowed                                            |
| 409  | DRIVER_NOT_ELIGIBLE | Assignment rule violated                                                      |
| 429  | RATE_LIMITED        | Too many requests                                                             |
| 503  | AI_UNAVAILABLE      | AI endpoints only; app shows fallback                                         |

## Endpoint plan (v1)

### Auth

| Method | Path                  | Roles                  |
| ------ | --------------------- | ---------------------- |
| POST   | /auth/register        | Public (customer)      |
| POST   | /auth/login           | Public                 |
| POST   | /auth/refresh         | Public (refresh token) |
| POST   | /auth/logout          | Any                    |
| POST   | /auth/change-password | Any                    |
| GET    | /me                   | Any                    |

### Customer

| Method          | Path                    | Purpose                          |
| --------------- | ----------------------- | -------------------------------- |
| GET             | /companies/available    | Active companies serving a point |
| POST            | /deliveries/quote       | Backend fee calculation          |
| POST            | /deliveries             | Create delivery                  |
| GET             | /deliveries/mine        | Own deliveries                   |
| GET             | /deliveries/{id}        | Detail (policy-checked)          |
| GET             | /deliveries/{id}/events | Timeline                         |
| POST            | /deliveries/{id}/cancel | Cancel before pickup             |
| GET/POST/DELETE | /me/places              | Saved places                     |

### Driver

| Method | Path                            | Purpose                                  |
| ------ | ------------------------------- | ---------------------------------------- |
| PATCH  | /driver/me                      | Profile and vehicle                      |
| PATCH  | /driver/availability            | Online/offline                           |
| GET    | /driver/deliveries              | Assigned and active                      |
| GET    | /driver/me                      | Own record, availability, today's count  |
| GET    | /driver/pool                    | Eligible unassigned (if enabled)         |
| POST   | /driver/pool/{id}/claim         | Take a pool delivery (assigned+accepted) |
| POST   | /driver/deliveries/{id}/accept  | Accept                                   |
| POST   | /driver/deliveries/{id}/decline | Decline                                  |
| POST   | /driver/deliveries/{id}/status  | Picked up, in transit, delivered, failed |

### Company

| Method          | Path                                      | Purpose                                 |
| --------------- | ----------------------------------------- | --------------------------------------- |
| POST            | /companies/register                       | Public application                      |
| GET             | /company/dashboard                        | Summary counts                          |
| GET/POST        | /company/deliveries                       | List, create on behalf                  |
| GET             | /company/deliveries/{id}                  | Detail                                  |
| POST            | /company/deliveries/{id}/assign           | Assign or reassign                      |
| POST            | /company/deliveries/{id}/unassign         | Back to the queue (ASSIGNED → PENDING)  |
| GET             | /company/deliveries/{id}/eligible-drivers | PostGIS ranked list                     |
| GET/POST/PATCH  | /company/drivers                          | Manage drivers                          |
| GET             | /company/live                             | Active deliveries and driver positions  |
| GET             | /company/reports/summary                  | Reports; `?format=csv`                  |
| GET/PATCH       | /company/settings                         | Profile, pricing, rules                 |
| GET/POST/PATCH  | /company/staff                            | Staff accounts (deactivate, not delete) |
| GET/POST/DELETE | /company/api-keys                         | Integration keys                        |
| GET/PUT/DELETE  | /company/webhook                          | Webhook URL and signing secret          |
| GET             | /company/webhooks/log                     | Webhook attempts                        |
| GET             | /company/audit-logs                       | Company audit log                       |

### Super Admin (`/admin/*`, SUPER_ADMIN only)

| Method    | Path                              | Purpose                             |
| --------- | --------------------------------- | ----------------------------------- |
| GET       | /admin/stats                      | Platform statistics                 |
| GET       | /admin/companies                  | List and filter                     |
| POST      | /admin/companies/{id}/approve     | Approve                             |
| POST      | /admin/companies/{id}/reject      | Reject with reason                  |
| POST      | /admin/companies/{id}/suspend     | Suspend                             |
| POST      | /admin/companies/{id}/activate    | Reactivate                          |
| GET/PATCH | /admin/users                      | Search, deactivate, revoke sessions |
| POST      | /admin/users/{id}/revoke-sessions | End every session of a user         |
| GET/PATCH | /admin/config                     | Platform configuration              |
| GET       | /admin/audit-logs                 | Platform audit log                  |

### AI, notifications, partner, system

| Method | Path                               | Purpose                            |
| ------ | ---------------------------------- | ---------------------------------- |
| POST   | /ai/chat                           | Assistant (customer)               |
| POST   | /ai/clarify-address                | Address suggestion                 |
| GET    | /notifications                     | Inbox                              |
| POST   | /notifications/read                | Mark read                          |
| POST   | /me/device-tokens                  | Register FCM token                 |
| POST   | /partner/deliveries                | Partner creates delivery (API key) |
| GET    | /partner/deliveries/{trackingCode} | Partner reads status               |
| GET    | /health                            | Liveness and DB check              |

## Partner integration (FR-INT-01 to 03)

- **Keys.** A Company Admin creates a key in the dashboard. It is shown once
  (`gk_<prefix>_<secret>`); GAARSI keeps only its SHA-256 hash. Send it as
  `Authorization: Bearer gk_…` or `X-Api-Key: gk_…`. Revoked keys, suspended companies and a
  platform with `features.partnerApi` off get `401` / `403`.
- **Webhooks.** `PUT /company/webhook {url}` returns a signing secret once (`whsec_…`; stored
  encrypted with `WEBHOOK_ENCRYPTION_KEY`). Every delivery change is POSTed as JSON
  (`delivery.created`, `delivery.status_changed`) with `X-Gaarsi-Event`, `X-Gaarsi-Webhook-Id`
  and `X-Gaarsi-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`. Answer
  `2xx` within 5 s; otherwise GAARSI retries after 1, 5, 30, 120 and 360 minutes, then marks
  the attempt FAILED (visible in `/company/webhooks/log`). URLs must be https to public
  addresses in production.
- **Verifying** (Node): recompute the HMAC over `` `${t}.${rawBody}` `` with the secret, compare
  in constant time, and reject timestamps older than 5 minutes. `verifyWebhook()` in
  `backend/src/modules/integrations/crypto.ts` does exactly this.
- **Mock partner** (the only integration, FR-INT-03): `pnpm --filter backend mock:partner`
  receives and verifies webhooks on `http://localhost:4800/webhooks`; `mock:partner create`
  and `mock:partner status <code>` call the partner API (`PARTNER_API_KEY`,
  `PARTNER_WEBHOOK_SECRET` from the environment).

## Realtime events

| Event               | Direction        | Payload                                                          |
| ------------------- | ---------------- | ---------------------------------------------------------------- |
| `join:delivery`     | client → server  | `{ deliveryId }` (authorized)                                    |
| `join:company`      | client → server  | none (company from token)                                        |
| `driver:location`   | driver → server  | `{ deliveryId, lat, lng, accuracy, speed, heading, recordedAt }` |
| `delivery:location` | server → room    | `{ deliveryId, lat, lng, recordedAt }`                           |
| `delivery:status`   | server → room    | `{ deliveryId, status, at }`                                     |
| `fleet:location`    | server → company | `{ driverId, lat, lng, recordedAt }`                             |
| `notification:new`  | server → user    | notification object                                              |

## Documentation deliverables

- OpenAPI document with examples for every endpoint, including error responses.
- Authentication guide (tokens, refresh, roles).
- Partner integration guide (API keys, webhook signature verification with code sample).
- Request collection (Bruno) generated from OpenAPI.
