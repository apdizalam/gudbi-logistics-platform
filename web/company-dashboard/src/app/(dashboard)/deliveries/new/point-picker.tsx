'use client';

import 'leaflet/dist/leaflet.css';
import type { Map as LeafletMap, CircleMarker } from 'leaflet';
import { useEffect, useId, useRef, useState } from 'react';
import type { Point } from '../../../../lib/deliveries';

/** Map tiles (doc 08, OSM tile policy): configurable, so another provider can be swapped in. */
const TILE_URL =
  process.env.NEXT_PUBLIC_GAARSI_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
/** Hargeisa, where GAARSI starts. */
const START: Point = { lat: 9.5624, lng: 44.077 };

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Choose a point by clicking the map, or by typing its latitude and longitude (the keyboard
 * and screen-reader way). Both stay in step; the form submits the two number fields.
 */
export function PointPicker({
  name,
  label,
  kind,
  defaultValue,
  error,
  onChange,
}: {
  name: 'pickup' | 'dropoff';
  label: string;
  kind: 'pickup' | 'dropoff';
  defaultValue?: Point | null;
  error?: string;
  onChange?: (point: Point | null) => void;
}) {
  const [point, setPoint] = useState<Point | null>(defaultValue ?? null);
  const [lat, setLat] = useState(defaultValue ? String(defaultValue.lat) : '');
  const [lng, setLng] = useState(defaultValue ? String(defaultValue.lng) : '');
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<CircleMarker | null>(null);
  const id = useId();
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const choose = (p: Point | null, fromMap: boolean) => {
    setPoint(p);
    if (fromMap && p) {
      setLat(String(p.lat));
      setLng(String(p.lng));
    }
    onChangeRef.current?.(p);
  };

  // Leaflet needs the browser: load it after the first render.
  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then((L) => {
      if (cancelled || !container.current || map.current) return;
      const m = L.map(container.current, { zoomControl: true, attributionControl: true }).setView(
        [START.lat, START.lng],
        13,
      );
      L.tileLayer(TILE_URL, {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(m);
      m.on('click', (e) => choose({ lat: round(e.latlng.lat), lng: round(e.latlng.lng) }, true));
      map.current = m;
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
  }, []);

  // Keep the pin where the point is.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    void import('leaflet').then((L) => {
      if (!point) {
        marker.current?.remove();
        marker.current = null;
        return;
      }
      if (!marker.current) {
        marker.current = L.circleMarker([point.lat, point.lng], {
          radius: 10,
          weight: 3,
          className: `gaarsi-pin gaarsi-pin-${kind}`,
        }).addTo(m);
      } else {
        marker.current.setLatLng([point.lat, point.lng]);
      }
    });
  }, [point, kind]);

  const typed = (nextLat: string, nextLng: string) => {
    const a = Number(nextLat);
    const b = Number(nextLng);
    const valid =
      nextLat.trim() !== '' &&
      nextLng.trim() !== '' &&
      Number.isFinite(a) &&
      Number.isFinite(b) &&
      Math.abs(a) <= 90 &&
      Math.abs(b) <= 180;
    choose(valid ? { lat: a, lng: b } : null, false);
    if (valid) map.current?.panTo([a, b]);
  };

  const inputClass =
    'h-10 w-full rounded-md border border-border bg-surface px-3 tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary aria-invalid:border-error-text';

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div
        ref={container}
        data-testid={`${name}-map`}
        aria-label={`${label}: click the map to place the pin`}
        role="application"
        className="h-56 w-full overflow-hidden rounded-md border border-border bg-muted"
      />
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Latitude
          <input
            name={`${name}Lat`}
            inputMode="decimal"
            value={lat}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setLat(e.target.value);
              typed(e.target.value, lng);
            }}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Longitude
          <input
            name={`${name}Lng`}
            inputMode="decimal"
            value={lng}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setLng(e.target.value);
              typed(lat, e.target.value);
            }}
            className={inputClass}
          />
        </label>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {point ? `Pin placed at ${point.lat}, ${point.lng}.` : 'No point chosen yet.'}
      </p>
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-error-text">
          {error}
        </p>
      )}
    </fieldset>
  );
}
