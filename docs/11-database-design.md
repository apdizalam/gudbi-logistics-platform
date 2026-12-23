# 11 · Database Design

> Source of truth: Notion. Exported 2026-12-14; planning update 2026-12-20.

## Update 2026-12-20

Planned schema changes (reversible migrations, designed in each task): delivery PIN hash, attempt counter and lockout, recipient confirmation event (task 140); proof-of-delivery file records (task 16); per-delivery messages with retention (task 145); company customers and customer saved addresses with consent flag (tasks 142, 146); staff permission flags (task 142); geocoding cache (task 135); AI usage counters per company and user (task 84). Customer-created delivery rows are kept readable; the customer create path is removed (task 136). All new company-scoped tables get company_id and RLS; the audit log stays append-only for the runtime role.

> PostgreSQL 16 + PostGIS 3. UUID primary keys, `timestamptz` everywhere, `created_at`/`updated_at` on every table. Geography columns use SRID 4326.

## Entity relationship

```mermaid
erDiagram
  USERS ||--o{ COMPANY_MEMBERS : "belongs via"
  COMPANIES ||--o{ COMPANY_MEMBERS : has
  COMPANIES ||--o{ DRIVERS : employs
  USERS ||--o| DRIVERS : is
  COMPANIES ||--|| COMPANY_SETTINGS : has
  USERS ||--o{ SAVED_PLACES : saves
  USERS ||--o{ DELIVERIES : requests
  COMPANIES ||--o{ DELIVERIES : owns
  DRIVERS ||--o{ DELIVERIES : "assigned to"
  DELIVERIES ||--o{ DELIVERY_EVENTS : logs
  DELIVERIES ||--o{ LOCATION_POINTS : tracks
  DRIVERS ||--o{ LOCATION_POINTS : sends
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ REFRESH_TOKENS : has
  USERS ||--o{ DEVICE_TOKENS : has
  COMPANIES ||--o{ API_KEYS : has
  COMPANIES ||--o{ WEBHOOK_DELIVERIES : sends
  USERS ||--o{ AUDIT_LOGS : performs
  USERS ||--o{ AI_REQUESTS : makes
```

## Tables

### Identity

| Table            | Key columns                                                                                                                                                                                              | Notes                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `users`          | id, full_name, phone (unique), email (unique, nullable), password_hash, platform_role (`CUSTOMER`, `SUPER_ADMIN`, `NONE`), status (`ACTIVE`, `DISABLED`), preferred_language (`so`, `en`), token_version | Company roles live in `company_members` |
| `refresh_tokens` | id, user_id, token_hash, family_id, expires_at, revoked_at, replaced_by                                                                                                                                  | Rotation with reuse detection           |
| `device_tokens`  | id, user_id, fcm_token, platform, last_seen_at                                                                                                                                                           | Push targets                            |

### Tenancy

| Table              | Key columns                                                                                                                                                                                       | Notes                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `companies`        | id, name, slug (unique), contact_phone, contact_email, status (`PENDING`, `ACTIVE`, `SUSPENDED`, `REJECTED`), status_reason, service_area (geography Polygon, nullable), approved_by, approved_at |                              |
| `company_members`  | id, company_id, user_id, role (`COMPANY_ADMIN`, `COMPANY_STAFF`, `DRIVER`), status                                                                                                                | Unique (company_id, user_id) |
| `company_settings` | company_id (PK), base_fee, per_km_fee, currency (default `USD`), max_concurrent_per_driver (3), assignment_timeout_min (10), open_pool_enabled, webhook_url, webhook_secret_encrypted             | Amounts as `numeric(10,2)`   |
| `drivers`          | id, company_id, user_id (unique), vehicle_type, plate_number, availability (`OFFLINE`, `ONLINE`), last_location (geography Point), last_location_at                                               | GiST index on last_location  |

### Deliveries

| Table             | Key columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Notes                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `deliveries`      | id, company_id, customer_id (or contact_name + contact_phone for walk-in customers), driver_id (nullable), tracking_code (unique), status, pickup_point (geography Point), pickup_text, pickup_landmark, dropoff_point, dropoff_text, dropoff_landmark, recipient_name, recipient_phone, parcel_description, size_category, notes, distance_m, fee_amount, currency, payment_method (`CASH`), assigned_at, accepted_at, picked_up_at, delivered_at, failure_reason, cancelled_by, idempotency_key, created_by, is_demo | Status check constraint; fee set only by backend                                                              |
| `delivery_events` | id, delivery_id, company_id, actor_user_id, from_status, to_status, note, location (geography Point, nullable), created_at                                                                                                                                                                                                                                                                                                                                                                                             | Append-only timeline                                                                                          |
| `location_points` | id, delivery_id, driver_id, company_id, point (geography Point), accuracy_m, speed, heading, recorded_at                                                                                                                                                                                                                                                                                                                                                                                                               | One point/min; kept `LOCATION_RETENTION_HOURS` (demo 24 h, max 30 days, PRV-03); latest position on `drivers` |
| `saved_places`    | id, user_id, label, point, address_text, landmark                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Customer-owned                                                                                                |

### Platform

| Table                | Key columns                                                                                                            | Notes                     |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `notifications`      | id, user_id, type, title, body, data (jsonb), read_at                                                                  |                           |
| `api_keys`           | id, company_id, name, prefix, key_hash, last_used_at, revoked_at, created_by                                           | Key shown once            |
| `webhook_deliveries` | id, company_id, event_type, payload, status, attempts, next_attempt_at, last_response_code                             | Retry queue               |
| `audit_logs`         | id, actor_user_id, actor_role, company_id (nullable), action, target_type, target_id, metadata (jsonb), ip, created_at | Append-only               |
| `ai_requests`        | id, user_id, intent, tools_called, model, latency_ms, outcome (`OK`, `FALLBACK`, `LIMITED`, `ERROR`), created_at       | No message content stored |
| `platform_config`    | key (PK), value (jsonb), updated_by, updated_at                                                                        | AI flag, limits           |

## Constraints and integrity

- Foreign keys with `ON DELETE RESTRICT` for business data; cascade only for tokens and notifications.
- `deliveries.status` CHECK in the allowed set; transitions enforced in the service and covered by tests (a DB trigger is considered for V2).
- A driver assigned to a delivery must belong to the same company: enforced by a composite foreign key `(driver_id, company_id) → drivers(id, company_id)`.
- `fee_amount >= 0`, `distance_m >= 0`.
- Unique: `users.phone`, `companies.slug`, `deliveries.tracking_code`, `(company_id, user_id)` in members.

## Indexes

| Index                                                                          | Purpose                   |
| ------------------------------------------------------------------------------ | ------------------------- |
| `deliveries (company_id, status, created_at DESC)`                             | Dashboard lists           |
| `deliveries (customer_id, created_at DESC)`                                    | Customer history          |
| `deliveries (driver_id, status)`                                               | Driver's active jobs      |
| GiST `drivers.last_location`                                                   | Nearby / eligible drivers |
| GiST `deliveries.pickup_point`, `dropoff_point`                                | Geo queries               |
| `location_points (delivery_id, recorded_at)`                                   | Route replay              |
| `delivery_events (delivery_id, created_at)`                                    | Timeline                  |
| `audit_logs (company_id, created_at DESC)`, `(actor_user_id, created_at DESC)` | Audit review              |

## Row-Level Security

Enabled on every tenant-owned table. The app connects as role `gudbi_app` (not the table owner). Each transaction runs `SET LOCAL app.company_id` and `SET LOCAL app.user_id`. Policies allow rows where `company_id = current_setting('app.company_id')::uuid`. Customer-facing queries use a separate policy on `customer_id = app.user_id`. Admin reads use a dedicated read role behind audited endpoints.

## Migrations and seeds

- `database/migrations/`: numbered, reversible SQL migrations (node-pg-migrate).
- `database/seeds/`: development seed with 1 Super Admin, 2 active companies (to test isolation), 1 pending company, 3 drivers per company, 5 customers and sample deliveries at Borama coordinates. **Fictional data only.**
- `database/documentation/`: generated schema diagram and this design.

## Example PostGIS queries

```sql
-- Eligible drivers within 5 km of pickup, closest first
SELECT d.id, ST_Distance(d.last_location, $1::geography) AS meters
FROM drivers d
WHERE d.company_id = current_setting('app.company_id')::uuid
  AND d.availability = 'ONLINE'
  AND ST_DWithin(d.last_location, $1::geography, 5000)
ORDER BY d.last_location <-> $1::geography
LIMIT 10;

-- Straight-line distance for fee calculation
SELECT ST_Distance($1::geography, $2::geography) AS distance_m;
```
