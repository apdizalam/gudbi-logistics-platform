// Loads the road network used for delivery estimates into road_edges (pgRouting).
//
//   pnpm routing:import            # downloads Borama's roads from the OpenStreetMap Overpass API
//   pnpm routing:import --file x   # uses a saved Overpass JSON file instead
//   pnpm routing:import --refresh  # downloads again instead of using the cached copy
//
// Only public map data is downloaded: no delivery, address or position leaves this machine. The
// download is cached in database/osm/ (git-ignored). Map data © OpenStreetMap contributors, ODbL.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadConfig, loadDotEnv } from '../config/env.js';
import { buildRoadGraph, type OverpassResponse } from '../modules/routing/road-graph.js';

/** Borama and its surroundings (south, west, north, east). */
export const BORAMA_BBOX = [9.88, 43.12, 9.99, 43.25] as const;
const AREA = 'Borama, Somaliland';
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const CACHE = fileURLToPath(new URL('../../../database/osm/borama-roads.json', import.meta.url));

const DRIVABLE =
  'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|track|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';

async function download(): Promise<OverpassResponse> {
  const [s, w, n, e] = BORAMA_BBOX;
  const query = `[out:json][timeout:90];way["highway"~"^(${DRIVABLE})$"](${s},${w},${n},${e});(._;>;);out body;`;
  const res = await fetch(OVERPASS, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': 'GUDBI-road-import/1.0 (self-hosted routing; development)',
    },
    body: new URLSearchParams({ data: query }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`Overpass API answered ${res.status}`);
  return (await res.json()) as OverpassResponse;
}

async function main(): Promise<void> {
  if (process.argv.includes('--download-only')) {
    const data = await download();
    mkdirSync(dirname(CACHE), { recursive: true });
    writeFileSync(CACHE, JSON.stringify(data));
    console.log(`Saved ${data.elements.length} map elements to ${CACHE}.`);
    return;
  }
  loadDotEnv();
  const config = loadConfig(process.env);
  if (!config.DATABASE_URL) throw new Error('DATABASE_URL is not set (see .env.example).');

  const fileArg = process.argv.indexOf('--file');
  let data: OverpassResponse;
  let source: string;
  if (fileArg > 0) {
    const file = process.argv[fileArg + 1];
    if (!file) throw new Error('Usage: routing:import --file <overpass.json>');
    data = JSON.parse(readFileSync(file, 'utf8')) as OverpassResponse;
    source = `OpenStreetMap (file ${file})`;
  } else if (existsSync(CACHE) && !process.argv.includes('--refresh')) {
    data = JSON.parse(readFileSync(CACHE, 'utf8')) as OverpassResponse;
    source = 'OpenStreetMap via Overpass API (cached download)';
  } else {
    console.log('Downloading road data for', AREA, 'from the Overpass API…');
    data = await download();
    mkdirSync(dirname(CACHE), { recursive: true });
    writeFileSync(CACHE, JSON.stringify(data));
    source = 'OpenStreetMap via Overpass API';
  }

  const edges = buildRoadGraph(data);
  if (edges.length === 0) throw new Error('The download contains no drivable roads.');
  const [s, w, n, e] = BORAMA_BBOX;

  const client = new pg.Client({ connectionString: config.DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('TRUNCATE road_edges RESTART IDENTITY');
    for (let i = 0; i < edges.length; i += 500) {
      const batch = edges.slice(i, i + 500);
      const values: unknown[] = [];
      const rows = batch.map((edge, j) => {
        values.push(
          edge.source,
          edge.target,
          edge.cost,
          edge.reverseCost,
          edge.lengthM,
          edge.highway,
          edge.wayId,
          JSON.stringify({ type: 'LineString', coordinates: edge.coords }),
        );
        const b = j * 8;
        return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, ST_SetSRID(ST_GeomFromGeoJSON($${b + 8}), 4326))`;
      });
      await client.query(
        `INSERT INTO road_edges (source, target, cost, reverse_cost, length_m, highway, osm_way_id, geom)
         VALUES ${rows.join(', ')}`,
        values,
      );
    }
    await client.query(
      `INSERT INTO road_network (id, source, area, bbox, edge_count, imported_at)
       VALUES (1, $1, $2, ST_MakeEnvelope($3, $4, $5, $6, 4326), $7, now())
       ON CONFLICT (id) DO UPDATE SET source = EXCLUDED.source, area = EXCLUDED.area,
         bbox = EXCLUDED.bbox, edge_count = EXCLUDED.edge_count, imported_at = now()`,
      [source, AREA, w, s, e, n, edges.length],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
  const km = edges.reduce((sum, edge) => sum + edge.lengthM, 0) / 1000;
  console.log(`Imported ${edges.length} road segments (${km.toFixed(0)} km) for ${AREA}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
