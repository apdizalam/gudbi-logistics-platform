# Map services and Borama coverage

> Repository guide for task 135. Audit date: 2026-12-20. Map data © OpenStreetMap contributors (ODbL).

## Stack

| Need                        | Service                                                    | Where it runs            |
| --------------------------- | ---------------------------------------------------------- | ------------------------ |
| Map tiles                   | OpenStreetMap via `flutter_map` (mobile) and Leaflet (web) | Client, with attribution |
| Device position             | Geolocator                                                 | Driver app               |
| Live positions              | Socket.IO, REST fallback                                   | Backend                  |
| Spatial data                | PostgreSQL + PostGIS                                       | Backend database         |
| Road routes, distance, ETA  | `ROUTING_PROVIDER`: `pgrouting` (default), `osrm`, `none`  | Backend only             |
| Address and landmark search | `GEOCODER`: `none` (default) or `nominatim`                | Backend only, cached     |

The apps never call a routing or geocoding service directly. Both are behind backend interfaces (`RoutingService`, `Geocoder`), so a provider is changed by configuration, not code.

## Routing providers

- **pgRouting** (default, owner decision 2026-12-19): self-hosted in the GUDBI database over the Borama OSM road import (`pnpm routing:import`). No position leaves the database.
- **OSRM**: adapter for a self-hosted OSRM server (`ROUTING_OSRM_URL`). The public demo server is refused by configuration because it would receive driver positions. OSRM's normal install uses Docker or a native build of its C++ tools on Linux, so it is not used locally (no Docker or WSL).
- **GraphHopper**: evaluated, not added. It is a Java server that could run natively, but it adds a JVM and memory a free host does not have. pgRouting already gives the same answers for Borama's network size.
- **none**: every estimate is reported as unavailable (`ROUTING_UNAVAILABLE`), never guessed.

Recommendation: keep pgRouting. Revisit OSRM only if the routed area grows well beyond Borama.

## Address search (Nominatim)

- `POST /api/v1/geocode/search` `{ q, lang?, limit? }` and `POST /api/v1/geocode/reverse` `{ lat, lng, lang? }`, signed-in users only. POST keeps typed addresses and pins out of URLs and logs.
- Only place text is sent: phone numbers (6+ digits) and e-mail addresses are removed before the search; customer names, PINs and delivery details are never part of the request.
- Usage policy: identifying `GEOCODER_USER_AGENT`, one request a second for the whole backend (queued, with a short queue), results cached in `geocode_cache` (30 days, 1 day for empty answers), attribution returned with every answer.
- Limits: 20 searches per user per minute (`RATE_LIMITED`, 429).
- Fallback: when the provider is off, down, slow or rate limited, the API answers `503 GEOCODING_UNAVAILABLE` with `details.fallback = "MANUAL_PIN"`. The app then asks for a map pin. A pin is always confirmed by the user, and no coordinate is ever invented.

## Borama coverage audit (2026-12-20)

Area: Borama and surroundings, bounding box 9.88–9.99 N, 43.12–43.25 E.

**Roads (from the imported OSM road network):** 2,371 drivable ways, 783 km. Residential 482 km, unclassified 150 km, tertiary 55 km, track 48 km, trunk 40 km, service 8 km. Only 4 one-way streets are tagged.

- Road geometry is good enough for routing, distance and ETA.
- Only 33 ways (1%) have a name. Street addresses cannot be searched; people describe places by landmarks.
- Speeds come from road class (`road-graph.ts`); posted limits are almost never tagged.

**Named places (Overpass, the same box):** 80 named features. They include the city, 23 surrounding villages, 15 schools, 4 hospitals (Borama Regional, Adal, Allaale, Al-Hayatt), 2 Amoud University campuses, Hajji Dahir Stadium, the police station and the municipal and regional government offices. No neighbourhood, suburb or district names inside the town are mapped.

**Nominatim probes:** "Amoud University Borama", "Borama Regional Hospital", "Hajji Dahir Stadium Borama" and "Shabeeley Borama" were found at the right places. Somali generic phrases such as "Isbitaalka Boorama" (Borama hospital) and "Suuqa Boorama" (Borama market) found nothing.

### What this means

1. Routing, ETA and remaining distance can rely on OSM roads.
2. Address search finds major landmarks only. Most deliveries will need a landmark plus a confirmed map pin.
3. District and neighbourhood names must come from GUDBI's own data. Planned tasks: verified saved addresses (task 146) and the Smart Address Assistant (task 91). Contributing missing names back to OpenStreetMap is optional and must follow OSM rules.
4. Re-run this audit before the demo deployment and after any road re-import.

## Storage report (2026-12-20)

Labels: **M** = measured on the local PostgreSQL 16 (`pg_database_size`, `pg_total_relation_size`); **E** = estimate, with its basis given.

### Free-tier limit

- Supabase Free: **500 MB database per project**; free projects pause after a week of inactivity; 2 active projects ([pricing](https://supabase.com/pricing)).
- pgRouting is a supported Supabase extension, enabled from the dashboard or with `create extension pgrouting with schema extensions` ([docs](https://supabase.com/docs/guides/database/extensions/pgrouting)). The version Supabase ships is not confirmed; check `pg_available_extensions` when the project is created (task 138). Supabase installs extensions in the `extensions` schema, so the runtime role must have it on its `search_path`.
- Supabase's own schemas (auth, storage, realtime) also count toward the 500 MB; their size is not known yet and is measured in task 138.

### Measured sizes

| Item                                                                                              |        Size | Source |
| ------------------------------------------------------------------------------------------------- | ----------: | ------ |
| Current dev database (`gudbi_dev`, schema + demo data + Borama roads)                             |     20.7 MB | M      |
| Empty GUDBI schema with PostGIS (`gudbi_test`, no roads)                                          |     19.4 MB | M      |
| of which PostGIS `spatial_ref_sys`                                                                |      7.0 MB | M      |
| Borama road network: 7,779 edges, 783 km, full bounding box                                       | **2.60 MB** | M      |
| — table data 1.47 MB, TOAST 0.09 MB (geometry values 0.72 MB)                                     |             | M      |
| — spatial index (gist) 0.33 MB, routing indexes source/target 0.25 + 0.25 MB, primary key 0.19 MB |             | M      |
| Optional vertices table (4,838 nodes + gist index); GUDBI does not store one                      |     0.71 MB | M      |
| PostGIS extension (empty database 7.78 MB → 15.55 MB)                                             |     7.77 MB | M      |
| pgRouting 4.0.1 extension (functions only)                                                        |     0.48 MB | M      |

Measured twice: in `gudbi_test` (road_edges emptied again afterwards; +2.55 MB) and in the isolated `gudbi_roads_lab` database (PostgreSQL 16.16, PostGIS 3.6.2, pgRouting 4.0.1; +2.61 MB).

Connectivity (M): 6 road components. The largest holds 4,828 of 4,838 nodes (99.8%) and 780.9 of 783.3 km; the other 5 are single 2-node fragments. One-way edges: 11.

### Decision: full Borama coverage

Routing data is 2.6 MB, far below the 50 MB threshold, so the whole Borama box is kept. No neighbourhood subset is needed.

### Projected demo usage (estimates)

Per-row sizes are measured in `gudbi_dev`; the volumes are assumptions for a portfolio demo.

| Data                                                         | Basis                                                      |                  Projected |
| ------------------------------------------------------------ | ---------------------------------------------------------- | -------------------------: |
| Schema, PostGIS, roads, pgRouting                            | measured in the lab: 20.0 MB                               |                      20 MB |
| Deliveries with ~5 events each                               | 5,000 deliveries × ~4.5 KB                                 |                      23 MB |
| Driver location history (one point a minute, 24 h retention) | 10 drivers × 8 h × 60 points × 324 B, at most one day kept |                     1.5 MB |
| Latest location (one record per driver, on `drivers`)        | updated in place                                           |                      ~0 MB |
| Audit logs                                                   | 20,000 × ~1.1 KB                                           |                      22 MB |
| Messages (task 145)                                          | 10,000 × ~0.5 KB                                           |                       5 MB |
| Geocode cache (pruned on expiry)                             | up to 5,000 answers × ~2 KB                                |                      10 MB |
| Tokens, members, saved places, other                         |                                                            |                       5 MB |
| **Total (E)**                                                |                                                            | **~87 MB (17% of 500 MB)** |
| Remaining                                                    |                                                            |              ~413 MB (83%) |

Proof-of-delivery photos go to file storage (1 GB on Supabase Free), not the database.

Within target: under 200 MB and over 300 MB in reserve.

**Driver locations (owner decision 2026-12-20, implemented):** the 5-second positions still go out live over Socket.IO and update one latest record per driver. The history keeps one point a minute (`LOCATION_HISTORY_INTERVAL_S=60`) and is deleted after 24 hours (`LOCATION_RETENTION_HOURS=24`, checked every 15 minutes). That is 12 times fewer rows than storing every fix, and the history never holds more than one day: about 1.5 MB at 10 drivers × 8 hours (E). The same load used to reach about 18.7 MB a day, kept for 30 days. Production can raise the retention to at most 720 hours (30 days, PRV-03). Deliveries, their events, proof of delivery and audit logs are never purged.

## Local test timeouts (2026-12-20)

- Cause (M): CPU load, not a hang. With the Android emulator running, CPU was at 97%. Opening a database connection took about 500 ms and a failed insert about 380 ms; with the emulator stopped, these fell to 41 ms.
- `schema-deliveries` "keeps status, driver, reason and cancellation consistent": 6.8 s under load, **1.1 s** idle. It passes within the 5 s default.
- `db.integration` "applies all migrations, rolls them back, and re-applies them": 7.7 s under load, 3.3–4.0 s idle. Every migration runs up, down and up again, so it now has its own 30 s timeout.
- One earlier local run reported "Another migration is already running" (the migration advisory lock). The suite runs one test file at a time (`fileParallelism: false`), and it did not happen again in later runs.
- GitHub CI on PR #56: 3 of 3 checks pass.

## Real pgRouting tests on Borama roads (2026-12-20)

Database: isolated `gudbi_roads_lab`, created by the owner as superuser and owned by `gudbi_owner`, with all GUDBI migrations and the full Borama import. Routes were requested through the same `RoutingService` the API uses, as the runtime role `gudbi_app`. Landmark coordinates come from OpenStreetMap.

**Measured** means computed by pgRouting on the imported roads: distance, path, reroute decision, query time. **ETA is an estimate**: route length divided by typical speeds per road class (`road-graph.ts`). It is not observed travel time.

| From → to                                        | Road distance | ETA (estimate) | Straight line | Detour factor | Path points | Max distance off road |
| ------------------------------------------------ | ------------: | -------------: | ------------: | ------------: | ----------: | --------------------: |
| Borama Municipal Government → Amoud University   |       5.24 km |        9.9 min |       4.94 km |          1.06 |         114 |                0.00 m |
| Borama Regional Hospital → Hajji Dahir Stadium   |       1.41 km |        2.8 min |       1.17 km |          1.21 |          42 |                0.00 m |
| Adal Hospital → Allaale Hospital                 |       3.30 km |        6.6 min |       2.35 km |          1.40 |          82 |                0.00 m |
| Al-Hayatt Hospital → Borama Municipal Government |       3.56 km |        7.2 min |       3.12 km |          1.14 |          85 |                0.00 m |
| Amoud University → Adal Hospital                 |       5.22 km |        9.8 min |       4.22 km |          1.24 |         111 |                0.00 m |

- **Road-following (M):** every path point lies on an imported road (0.00 m), and every road distance is longer than the straight line.
- **Query time (M):** 42–63 ms once warm; 241–289 ms for the first route after a connection opens. Two runs gave identical distances.
- **One-way roads (M):** on two tagged one-way segments, driving with the direction took 79 m and 73 m. Against it, the route went around the block: 414 m and 420 m. The wrong-way shortcut was never used.
- **Disconnected roads (M):** 6 road components; 99.8% of nodes are in one. A point on an isolated 2-node fragment, and a point 50 km outside the import, both get no route. The API reports this as `NO_ROUTE`; no straight-line estimate is invented.
- **Remaining distance and rerouting (M):** a delivery from the Regional Hospital to the stadium, using the delivery-route service:
  - At the start: 1,414 m left, ETA 2.8 min.
  - Halfway along the route: 698 m left, ETA 1.4 min, progress 0.51, no recomputation.
  - After a detour to Adal Hospital (more than 60 m off the route): recomputed at once (`rerouted: true`), 3,110 m left, ETA 5.9 min.
- **Automated suite:** the pgRouting integration tests (`routing.integration.test.ts`) were run against `gudbi_roads_lab`: 10 passed, and 1 skipped because it only runs without pgRouting. CI runs the same tests with pgRouting on every PR.

`gudbi_roads_lab` is a local measurement database. The API doesn't use it, and the owner can drop it at any time.

## GPS retention migration on `gudbi_dev` (2026-12-20)

- **Backup first (M):** `pg_dump -Fc` of `gudbi_dev` (870,635 bytes), kept outside the repository. Checked with `pg_restore --list`: 217 entries, including 19 table-data entries. The row counts in the dump match the live tables (except `spatial_ref_sys`, which is extension data).
- **Migration (M):** `1798502400000_gps-retention` applied. Every table kept its row count, except `pgmigrations` (14 → 15). No driver's latest location changed.
- **Retention (M):** at the first backend start, the 24-hour policy the owner approved removed 1,397 location history points older than 24 hours. 21 points from that day remained. Deliveries, delivery events, proof of delivery and audit logs were not touched.
- **After the restart (M):** `/health` returned 200 (PostgreSQL 16.16, PostGIS 3.6.2). A smoke test through the API passed:
  - company admin and customer logins;
  - company deliveries (20) and live map (5 drivers, 8 active deliveries);
  - customer deliveries (16) and the driver location;
  - route: `available: false`, `STALE_POSITION`. This is correct, because no driver was moving.
- **Open point:** the owner enabled pgRouting in `gudbi_dev` from their own `psql` session. The backend's connection still lists only `plpgsql` and `postgis`. The reason (for example, a second server, port or database name) is not yet known, so the live demo used `gudbi_roads_lab`.

## Test stability (2026-12-20)

- **Webhook test (fixed):** it waited a fixed 100 ms for the after-commit queueing, which was not always enough. It now waits for the queueing promises themselves. It then passed 16 of 16, three times in a row.
- **Company applications test (not reproduced):** one run reported a failure in "lists applications first". It then passed in 2 full runs and 3 runs on its own, and no name or phone collisions were found. The error output of the failed run was not captured, so the cause is unknown.
- **Full suite (M):** 529 passed, 5 skipped, 0 failed (two runs, no emulator running). eslint, tsc, prettier and the build were clean.

## Live dual-emulator demo (2026-12-21)

**The GPS was simulated.** The demo tool `pnpm --filter backend demo:borama` set the driver emulator's location (`adb emu geo fix`) along pgRouting road paths. This is not a test of a physical phone's GPS. Everything else was real:

- the driver app sent its positions to the backend, as it would from a real GPS;
- the customer app received them through the backend and Socket.IO, and nothing was injected into the customer app.

The backend ran on `gudbi_roads_lab`. The data was fictional and marked as demo: company "Borama Live Couriers (demo)", phones in the reserved +25263900xxxx range, `is_demo = true`.

**Setup**

- Driver: emulator `gaarsi_galaxy_lite` (2 cores, 1,536 MB).
- Customer: emulator `gaarsi_pixel`, read-only (2 cores, 1,536 MB).
- One debug APK, installed on both.
- The company created delivery GQ6YR9JDJRHR (Borama Regional Hospital → Amoud University) through the company API and assigned it to the driver.
- The delivery was linked to the customer's app account with one SQL update in the lab database. This stands in for tasks 136/141, which are not built yet.
- Auto mode: Accept, Picked up, On the way and Delivered were sent through the real driver API.

**Results (M), from the tool's log of the backend's `/route` answers and from screenshots of both apps**

| Step                   | Time        | Observed                                                                                                                                         |
| ---------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Assigned               | 06:40       | Both apps updated without reload ("Assigned to a driver")                                                                                        |
| Accepted               | 06:41       | Customer map turned Live: moving marker and road route to the pickup; "1 min, 360 m left by road"                                                |
| Leg 1 (572 m road)     | 06:41–06:43 | Remaining 547 → 53 m, ETA 69 → 5 s                                                                                                               |
| Picked up, On the way  | 06:43       | Leg 2: 5,337 m left, ETA 603 s                                                                                                                   |
| Deliberate detour      | 06:48–06:50 | Driver left the planned road. Remaining 3,484 → 3,931 m, ETA 358 → 430 s; customer arrival time 6:54 → 6:56, route redrawn from the new position |
| Delivered              | 07:03       | Both apps show Delivered; customer timeline: "Received by Amina Demo"                                                                            |
| Location sharing stops | 07:03       | Customer location request returns none; stored history points 21 → 21 in the 20 s after delivery                                                 |

- **Planned and driven distance:** the planned route was 5,350 m and the detour made the driven leg 6,391 m. The tool reached about 20–25 km/h on average: half speed within 120 m of a stop, and about 1.4 s per one-second tick.
- **`rerouted` flag:** the backend sets `rerouted: true` only on the one answer that triggers an off-route recalculation. The customer app's own 5-second poll usually receives that answer, so the tool's 10-second samples show `false`. The recalculation shows in the rising remaining distance and in the redrawn route on the customer's screen.
- **Interruption:** the tool's own API login expired after 15 minutes, 912 m before the destination, and the tool stopped. The apps were not affected. The tool now logs in again on a 401 and can resume a leg (`--resume-leg 2 --resume-m 5500`). The run was resumed at 5,500 m.
- **One stray position:** during the run, a manual latency check sent one position near the Regional Hospital to the driver emulator. The next tick replaced it within about 1 s.
- **Map tiles:** some OpenStreetMap tiles loaded slowly with both emulators running, and parts of the map stayed grey for a while.

**Laptop resources (M), sampled every 10 s on a 16 GB laptop (i5-8350U):**

| Phase                   | CPU (avg, max) | Free RAM (min, avg) | Both emulators | Backend (Node) |   PostgreSQL |
| ----------------------- | -------------: | ------------------: | -------------: | -------------: | -----------: |
| Boot and login (12 min) |      73%, 100% |        0.86, 2.1 GB |   up to 6.6 GB |       ≤ 0.2 GB |     ≤ 0.2 GB |
| Live drive (22 min)     |       44%, 98% |         1.6, 2.6 GB |     1.8–4.2 GB |   0.09–0.26 GB | 0.16–0.26 GB |

- **Boot is the heavy part.** During its first boot, the Play Store image (`gaarsi_pixel`) froze its system UI while the Play Store updated in the background. The fix was to stop the Play Store for that read-only session.
- **Starting emulators one at a time is needed.** The second emulator only ran well after other applications were closed and about 3 GB was free.
- **Fallback:** if RAM is short, use a USB-connected phone as the customer.

## Live tracking UI re-verification (2026-12-21)

Branch `feature/live-tracking-ui`. The same two-emulator setup as above. GPS was again simulated by the demo tool, and everything else was real. Deliveries: GS44YHUFQCTM (resumed at 3,430 m after an interruption) and GVEVAXMKZUHS (a full run).

**Defects found on the emulators, and their fixes**

| Seen                                                                                                     | Root cause                                                                                                                                                                                                                                                                              | Fix                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full-screen map with blank or blurry areas that never filled. No error logged.                           | flutter_map caches tile images by URL, so all maps showing a tile share one download, owned by the map that asked first. If that map closed (its HTTP client was closed) or let the tile leave its view (the download was aborted), the other maps got a transparent tile and no error. | One app-wide HTTP client, passed to every tile provider so flutter_map never closes it, and downloads are left to finish (`abortObsoleteRequests: false`). |
| After the laptop slept for about 7 h, `/location`, `/route` and `POST /driver/location` returned 401.    | The 15-minute token renewal used a Dart timer. Timers pause while the device sleeps, but the server's token expiry does not.                                                                                                                                                            | A 401 on an authenticated request renews the token at once (once per burst), and the app checks the wall-clock renewal time on resume.                     |
| After an outage, the customer still showed "In transit" once the parcel was delivered.                   | While the socket was down, the poll fetched only the position.                                                                                                                                                                                                                          | The status is also polled every 3rd poll, and immediately when location sharing ends.                                                                      |
| Delivery completed while full screen was open: the app went back to Home instead of the delivery screen. | Each rebuild of the full-screen page during its exit animation scheduled another pop.                                                                                                                                                                                                   | Pop only while the page is still the top route.                                                                                                            |

Each fix has a test that fails without it.

**Verified on the emulators (M)**

- Full screen: every tile loads within about 25 s, including new tiles after zooming out. Status-bar icons are dark, and the whole route is in view.
- Network cut on the customer for 40 s: "Live connection lost. Checking for updates every 10 seconds" and "Could not refresh the estimate. Showing the last one" are shown. When the network returns: "Live", and the position and ETA update (5.2 → 4.8 km, 10 → 9 min).
- Pickup marker turns into a green check after pickup. The route shortens as the driver moves, and remaining distance, ETA and the progress bar update.
- On delivery, full screen closes by itself. The customer stays on the delivery screen ("Parcel delivered", timeline Pending 5:08 → Delivered 5:32 PM). The driver sees the same in Somali.
- Sharing stops after delivery: the customer location request returns none, and stored history points stayed the same in the 20 s after completion (22 → 22, then 21 → 21).
- After a backend restart (new development JWT secret), both apps signed out cleanly to the login screen and signed in again normally.

**Not verified**

- Token renewal after a real sleep. The 401 path is covered by unit tests only.
- The full screen closing by itself once at about 08:00 could not be reproduced (60 s of watching, 12 screenshots).

**Laptop resources (M), every 10 s, 16 GB laptop**

| Phase                                  | CPU (avg, max) | Free RAM (min, avg) | Both emulators |      Node | PostgreSQL |
| -------------------------------------- | -------------: | ------------------: | -------------: | --------: | ---------: |
| Boot and login (14 min)                |      78%, 100% |        0.66, 1.7 GB |   up to 6.9 GB | ≤ 0.22 GB |  ≤ 0.21 GB |
| Drive, including 2 APK builds (22 min) |      88%, 100% |        0.63, 1.5 GB |     1.2–4.3 GB | ≤ 0.24 GB |  ≤ 0.19 GB |

The drive figures include two Gradle builds. Do not build or run the full test suite with both emulators running. The full suite (237 tests) was run with both emulators shut down.

**Build note (Windows):** Gradle needs `JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=<short path inside mobile/app/build>`, because the user profile path contains a space.
