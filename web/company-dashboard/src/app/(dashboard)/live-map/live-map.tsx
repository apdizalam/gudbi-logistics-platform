'use client';

import 'leaflet/dist/leaflet.css';
import { Card, StatusPill, cn, focusRing, type DeliveryStatus } from '@gaarsi/ui';
import type { LayerGroup, Map as LeafletMap } from 'leaflet';
import { Bike, FlaskConical, MapPin, Radio, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { LiveDriver, LiveSnapshot } from '../../../lib/live';

/** Map tiles (doc 08, OSM tile policy): configurable, so another provider can be swapped in. */
const TILE_URL =
  process.env.NEXT_PUBLIC_GAARSI_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
/** Borama, the demo city, when there is nothing to frame yet. */
const START = { lat: 9.9356, lng: 43.1834 };
/** How often the map refreshes (the token stays on the server, so this polls; NFR-04). */
const REFRESH_MS = 5_000;
/** Drivers moving now: the statuses during which positions are shared (BR-07). */
const TRACKED = new Set(['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT']);

const time = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Africa/Mogadishu',
});
const clock = (iso: string) => time.format(new Date(iso));

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * FR-CMP-06: online drivers and active deliveries on one map, refreshed every few seconds,
 * with the same information as lists beside it (the keyboard and screen-reader view).
 */
export function LiveMap({ initial }: { initial: LiveSnapshot }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [connected, setConnected] = useState(true);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layers = useRef<LayerGroup | null>(null);
  const framed = useRef(false);

  // Refresh while the tab is visible.
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/live-map/data', { cache: 'no-store' });
        if (cancelled) return;
        if (!res.ok) {
          setConnected(false);
          return;
        }
        setSnapshot((await res.json()) as LiveSnapshot);
        setConnected(true);
      } catch {
        if (!cancelled) setConnected(false);
      }
    };
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  // Leaflet needs the browser: create the map after the first render.
  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then((L) => {
      if (cancelled || !container.current || map.current) return;
      const m = L.map(container.current, { zoomControl: true }).setView([START.lat, START.lng], 13);
      L.tileLayer(TILE_URL, {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(m);
      layers.current = L.layerGroup().addTo(m);
      map.current = m;
      setSnapshot((s) => ({ ...s })); // draw what we already have
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layers.current = null;
    };
  }, []);

  // Draw routes, pins and drivers for the latest snapshot.
  useEffect(() => {
    const m = map.current;
    const group = layers.current;
    if (!m || !group) return;
    void import('leaflet').then((L) => {
      group.clearLayers();
      const points: [number, number][] = [];
      const names = new Map(snapshot.drivers.map((d) => [d.id, d.fullName]));
      for (const d of snapshot.deliveries) {
        const tracked = TRACKED.has(d.status);
        L.polyline(
          [
            [d.pickup.lat, d.pickup.lng],
            [d.dropoff.lat, d.dropoff.lng],
          ],
          {
            className: tracked ? 'gaarsi-route gaarsi-route-active' : 'gaarsi-route',
            weight: tracked ? 3 : 2,
            dashArray: '8 6',
          },
        ).addTo(group);
        const label = `${escapeHtml(d.trackingCode)}${d.driverId ? ` · ${escapeHtml(names.get(d.driverId) ?? '')}` : ''}`;
        L.circleMarker([d.pickup.lat, d.pickup.lng], {
          radius: 6,
          weight: 2,
          className: 'gaarsi-pin gaarsi-pin-pickup',
        })
          .bindTooltip(`Pickup ${label}`)
          .addTo(group);
        L.circleMarker([d.dropoff.lat, d.dropoff.lng], {
          radius: 6,
          weight: 2,
          className: 'gaarsi-pin gaarsi-pin-dropoff',
        })
          .bindTooltip(`Destination ${label}`)
          .addTo(group);
        points.push([d.pickup.lat, d.pickup.lng], [d.dropoff.lat, d.dropoff.lng]);
      }
      for (const driver of snapshot.drivers) {
        if (!driver.location) continue;
        L.marker([driver.location.lat, driver.location.lng], {
          icon: L.divIcon({
            className: 'gaarsi-driver-icon',
            html: `<span class="gaarsi-driver${driver.activeDeliveries ? ' gaarsi-driver-busy' : ''}" aria-hidden="true"></span>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          }),
          keyboard: false,
          title: driver.fullName,
        })
          .bindTooltip(
            `<strong>${escapeHtml(driver.fullName)}</strong><br>${escapeHtml(driver.vehicleType)} · seen ${clock(driver.location.recordedAt)}`,
            { direction: 'top', offset: [0, -14] },
          )
          .addTo(group);
        points.push([driver.location.lat, driver.location.lng]);
      }
      // Frame everything once; after that, leave the view to the dispatcher.
      if (!framed.current && points.length) {
        m.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15 });
        framed.current = true;
      }
    });
  }, [snapshot]);

  const focus = (driver: LiveDriver) => {
    if (driver.location) map.current?.flyTo([driver.location.lat, driver.location.lng], 16);
  };

  const online = snapshot.drivers.filter((d) => d.availability === 'ONLINE');
  const offline = snapshot.drivers.length - online.length;
  const moving = snapshot.deliveries.filter((d) => TRACKED.has(d.status)).length;
  const demo = snapshot.deliveries.some((d) => d.isDemo);
  const names = new Map(snapshot.drivers.map((d) => [d.id, d.fullName]));

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 text-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold" role="status">
            {connected ? (
              <>
                <Radio aria-hidden size={16} className="text-accent-text" />
                Live · updated {clock(snapshot.at)}
              </>
            ) : (
              <>
                <WifiOff aria-hidden size={16} className="text-muted-foreground" />
                Connection lost · last update {clock(snapshot.at)}
              </>
            )}
          </span>
          <span className="text-muted-foreground">
            {online.length} online · {moving} on the road · {snapshot.deliveries.length} active
          </span>
          {demo && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-surface px-2.5 py-0.5 text-xs font-semibold text-warning-text">
              <FlaskConical aria-hidden size={14} />
              Includes demo records
            </span>
          )}
        </div>
        <div
          ref={container}
          role="region"
          aria-label="Map of online drivers and active deliveries. The same information is listed beside the map."
          className="h-[32rem] w-full bg-muted"
        />
        <ul className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="gaarsi-driver gaarsi-driver-busy gaarsi-legend" />
            Driver on a delivery
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="gaarsi-driver gaarsi-legend" />
            Driver free
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="gaarsi-legend-pin gaarsi-legend-pickup" />
            Pickup
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="gaarsi-legend-pin gaarsi-legend-dropoff" />
            Destination
          </li>
        </ul>
      </Card>

      <div className="grid content-start gap-4">
        <Card>
          <h2 className="font-display text-base font-semibold">Drivers online ({online.length})</h2>
          {online.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No driver is online. Drivers appear here when they go online in the app.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {online.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-2">
                  <Bike aria-hidden size={18} className="shrink-0 text-navy" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{d.fullName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {d.activeDeliveries
                        ? `${d.activeDeliveries} active ${d.activeDeliveries === 1 ? 'delivery' : 'deliveries'}`
                        : 'Free'}
                      {' · '}
                      {d.location ? `seen ${clock(d.location.recordedAt)}` : 'no position yet'}
                    </p>
                  </div>
                  {d.location && (
                    <button
                      type="button"
                      onClick={() => focus(d)}
                      className={cn(
                        'inline-flex h-8 items-center gap-1 rounded-md border border-border px-2 text-xs font-semibold hover:bg-muted',
                        focusRing,
                      )}
                    >
                      <MapPin aria-hidden size={14} />
                      Show<span className="sr-only"> {d.fullName} on the map</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {offline > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {offline} offline (not shown on the map).
            </p>
          )}
        </Card>

        <Card>
          <h2 className="font-display text-base font-semibold">
            Active deliveries ({snapshot.deliveries.length})
          </h2>
          {snapshot.deliveries.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No active deliveries right now.</p>
          ) : (
            <ul className="mt-2 max-h-96 divide-y divide-border overflow-y-auto">
              {snapshot.deliveries.map((d) => (
                <li key={d.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/deliveries/${d.id}`}
                      className={cn('font-mono text-sm font-semibold hover:underline', focusRing)}
                    >
                      {d.trackingCode}
                    </Link>
                    <StatusPill status={d.status as DeliveryStatus} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {d.driverId ? (names.get(d.driverId) ?? 'Driver') : 'Waiting for a driver'}
                    {d.isDemo && ' · demo'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
