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
