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

| Item                                                                                              |        Size | Source                                                     |
| ------------------------------------------------------------------------------------------------- | ----------: | ---------------------------------------------------------- |
| Current dev database (`gudbi_dev`, schema + demo data + Borama roads)                             |     20.7 MB | M                                                          |
| Empty GUDBI schema with PostGIS (`gudbi_test`, no roads)                                          |     19.4 MB | M                                                          |
| of which PostGIS `spatial_ref_sys`                                                                |      7.0 MB | M                                                          |
| Borama road network: 7,779 edges, 783 km, full bounding box                                       | **2.60 MB** | M                                                          |
| — table data 1.47 MB, TOAST 0.09 MB (geometry values 0.72 MB)                                     |             | M                                                          |
| — spatial index (gist) 0.33 MB, routing indexes source/target 0.25 + 0.25 MB, primary key 0.19 MB |             | M                                                          |
| Optional vertices table (4,838 nodes + gist index); GUDBI does not store one                      |     0.71 MB | M                                                          |
| pgRouting extension itself (functions only, no tables)                                            |      < 2 MB | E: not measured, the local superuser step is still pending |

Import measured in `gudbi_test` (road_edges emptied again afterwards). Database size grew by 2.55 MB.

Connectivity (M): 6 road components. The largest holds 4,828 of 4,838 nodes (99.8%) and 780.9 of 783.3 km; the other 5 are single 2-node fragments. One-way edges: 11.

### Decision: full Borama coverage

Routing data is 2.6 MB, far below the 50 MB threshold, so the whole Borama box is kept. No neighbourhood subset is needed.

### Projected demo usage (estimates)

Per-row sizes are measured in `gudbi_dev`; the volumes are assumptions for a portfolio demo.

| Data                                        | Basis                                           |                   Projected |
| ------------------------------------------- | ----------------------------------------------- | --------------------------: |
| Schema, PostGIS, roads, pgRouting           | measured + < 2 MB                               |                       24 MB |
| Deliveries with ~5 events each              | 5,000 deliveries × ~4.5 KB                      |                       23 MB |
| Driver locations (30-day retention, PRV-03) | 2 drivers × 1 h/day, one fix per 5 s, 324 B/row |                       14 MB |
| Audit logs                                  | 20,000 × ~1.1 KB                                |                       22 MB |
| Messages (task 145)                         | 10,000 × ~0.5 KB                                |                        5 MB |
| Geocode cache (pruned on expiry)            | up to 5,000 answers × ~2 KB                     |                       10 MB |
| Tokens, members, saved places, other        |                                                 |                        5 MB |
| **Total (E)**                               |                                                 | **~103 MB (21% of 500 MB)** |
| Remaining                                   |                                                 |               ~397 MB (79%) |

Proof-of-delivery photos go to file storage (1 GB on Supabase Free), not the database.

Within target: under 200 MB and over 300 MB in reserve.

**Main risk:** driver locations. With 10 drivers sharing positions 8 hours a day, 30-day retention reaches about 18.7 MB a day (E) and would pass 200 MB in about 11 days. Before the hosted demo (task 138), choose a demo-specific retention period or downsampling; that is an owner decision.

## Local test timeouts (2026-12-20)

- Cause (M): CPU load, not a hang. With the Android emulator running, CPU was at 97%. Opening a database connection took about 500 ms and a failed insert about 380 ms; with the emulator stopped, these fell to 41 ms.
- `schema-deliveries` "keeps status, driver, reason and cancellation consistent": 6.8 s under load, **1.1 s** idle. It passes within the 5 s default.
- `db.integration` "applies all migrations, rolls them back, and re-applies them": 7.7 s under load, 3.3–4.0 s idle. Every migration runs up, down and up again, so it now has its own 30 s timeout.
- One earlier local run reported "Another migration is already running" (the migration advisory lock). The suite runs one test file at a time (`fileParallelism: false`), and it did not happen again in later runs.
- GitHub CI on PR #56: 3 of 3 checks pass.
