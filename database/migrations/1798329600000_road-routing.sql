-- Up Migration
-- Road routing for delivery estimates (FR-CUS-04: arrival estimate and remaining distance).
--
-- Routes are computed inside this database with pgRouting over OpenStreetMap roads, so no
-- delivery address or driver position is sent to an outside service. pgRouting, like PostGIS, is
-- enabled once by a superuser during setup (scripts/setup-local-db.mjs). These tables need only
-- PostGIS: until pgRouting is enabled and the road network is loaded (`pnpm routing:import`), the
-- API reports estimates as unavailable instead of guessing.

-- One directed-pair edge per road segment between two junctions. Costs are travel seconds for
-- the road class; -1 marks a direction that may not be driven (one-way streets).
CREATE TABLE road_edges (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source        bigint NOT NULL,
  target        bigint NOT NULL,
  cost          double precision NOT NULL,
  reverse_cost  double precision NOT NULL,
  length_m      double precision NOT NULL CHECK (length_m > 0),
  highway       text NOT NULL,
  osm_way_id    bigint NOT NULL,
  geom          geometry(LineString, 4326) NOT NULL
);
CREATE INDEX road_edges_geom_idx ON road_edges USING gist (geom);
CREATE INDEX road_edges_source_idx ON road_edges (source);
CREATE INDEX road_edges_target_idx ON road_edges (target);

-- Where the network came from, for attribution (ODbL) and to tell the area it covers.
CREATE TABLE road_network (
  id           smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  source       text NOT NULL,
  area         text NOT NULL,
  bbox         geometry(Polygon, 4326) NOT NULL,
  edge_count   integer NOT NULL,
  imported_at  timestamptz NOT NULL DEFAULT now()
);

-- Road data is public map data: the runtime role may read it but never change it.
GRANT SELECT ON road_edges, road_network TO gudbi_app;

-- Down Migration
DROP TABLE road_network;
DROP TABLE road_edges;
