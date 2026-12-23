'use client';

import { Button, Card, Select, TextField } from '@gaarsi/ui';
import { PackagePlus } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import type { Point, Quote } from '../../../../lib/deliveries';
import { formatDistance, formatMoney } from '../../../../lib/format';
import { linkButton } from '../../link-button';
import { createDelivery, quoteFee, type CreateDeliveryState } from '../actions';
import { PointPicker } from './point-picker';

const pointFrom = (v: Record<string, string>, prefix: string): Point | null => {
  const lat = Number(v[`${prefix}Lat`]);
  const lng = Number(v[`${prefix}Lng`]);
  return v[`${prefix}Lat`] && v[`${prefix}Lng`] && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : null;
};

/** The backend's fee for the chosen route (BR-08), fetched when both points are set. */
function FeeEstimate({ pickup, dropoff }: { pickup: Point | null; dropoff: Point | null }) {
  const [state, setState] = useState<{ key: string; quote?: Quote; message?: string }>();
  const key = pickup && dropoff ? `${pickup.lat},${pickup.lng}|${dropoff.lat},${dropoff.lng}` : '';
  useEffect(() => {
    if (!pickup || !dropoff) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await quoteFee(pickup, dropoff);
      if (current) setState({ key, ...result });
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  let text = 'Choose both points to see the fee.';
  if (key && state?.key !== key) text = 'Calculating the fee…';
  else if (key && state?.quote)
    text = `Fee: ${formatMoney(state.quote.feeAmount, state.quote.currency)} for ${formatDistance(state.quote.distanceM)} (cash on delivery).`;
  else if (key && state?.message) text = state.message;
  return (
    <p
      data-testid="fee-estimate"
      aria-live="polite"
      className="rounded-md bg-navy-surface px-4 py-3 text-navy"
    >
      {text}
    </p>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <h2 className="font-display text-lg font-bold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Form({ idempotencyKey }: { idempotencyKey: () => string }) {
  const [state, action, pending] = useActionState<CreateDeliveryState, FormData>(
    createDelivery,
    {},
  );
  const v = state.values ?? {};
  const e = state.errors ?? {};
  const [pickup, setPickup] = useState<Point | null>(() => pointFrom(v, 'pickup'));
  const [dropoff, setDropoff] = useState<Point | null>(() => pointFrom(v, 'dropoff'));

  return (
    <Card>
      {/* React resets a form after its action; a new key brings back what was typed. */}
      <form
        key={JSON.stringify(v)}
        action={action}
        onSubmit={(event) => {
          const field = event.currentTarget.elements.namedItem('idempotencyKey');
          if (field instanceof HTMLInputElement) field.value = idempotencyKey();
        }}
        noValidate
        aria-label="New delivery"
        className="flex max-w-3xl flex-col gap-8"
      >
        <input type="hidden" name="idempotencyKey" defaultValue="" />
        {state.message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {state.message}
          </p>
        )}
        {Object.keys(e).length > 0 && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            Some details are missing or wrong. They are marked below.
          </p>
        )}
        <Section title="Customer">
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              label="Customer name"
              name="customerName"
              required
              maxLength={120}
              defaultValue={v.customerName}
              error={e.customerName}
            />
            <TextField
              label="Customer phone"
              name="customerPhone"
              type="tel"
              required
              placeholder="+252634000000"
              hint="They can follow the delivery in the GAARSI app with this number."
              defaultValue={v.customerPhone}
              error={e.customerPhone}
            />
          </div>
        </Section>
        <Section title="Pickup">
          <TextField
            label="Pickup address"
            name="pickupText"
            required
            maxLength={200}
            hint="Street, area or building, as people say it."
            defaultValue={v.pickupText}
            error={e.pickupText}
          />
          <TextField
            label="Pickup landmark (optional)"
            name="pickupLandmark"
            maxLength={120}
            defaultValue={v.pickupLandmark}
            error={e.pickupLandmark}
          />
          <PointPicker
            name="pickup"
            kind="pickup"
            label="Pickup point"
            defaultValue={pickup}
            error={e.pickup}
            onChange={setPickup}
          />
        </Section>
        <Section title="Drop-off">
          <TextField
            label="Drop-off address"
            name="dropoffText"
            required
            maxLength={200}
            defaultValue={v.dropoffText}
            error={e.dropoffText}
          />
          <TextField
            label="Drop-off landmark (optional)"
            name="dropoffLandmark"
            maxLength={120}
            defaultValue={v.dropoffLandmark}
            error={e.dropoffLandmark}
          />
          <PointPicker
            name="dropoff"
            kind="dropoff"
            label="Drop-off point"
            defaultValue={dropoff}
            error={e.dropoff}
            onChange={setDropoff}
          />
        </Section>
        <Section title="Recipient and parcel">
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              label="Recipient name"
              name="recipientName"
              required
              maxLength={120}
              defaultValue={v.recipientName}
              error={e.recipientName}
            />
            <TextField
              label="Recipient phone"
              name="recipientPhone"
              type="tel"
              required
              placeholder="+252634000000"
              defaultValue={v.recipientPhone}
              error={e.recipientPhone}
            />
          </div>
          <TextField
            label="What is being delivered"
            name="parcelDescription"
            required
            maxLength={200}
            defaultValue={v.parcelDescription}
            error={e.parcelDescription}
          />
          <Select
            label="Parcel size"
            name="sizeCategory"
            required
            placeholder="Choose a size"
            options={[
              { value: 'SMALL', label: 'Small (fits in a bag)' },
              { value: 'MEDIUM', label: 'Medium (a box)' },
              { value: 'LARGE', label: 'Large (needs a car)' },
            ]}
            defaultValue={v.sizeCategory ?? ''}
            error={e.sizeCategory}
          />
          <TextField
            label="Notes for the driver (optional)"
            name="notes"
            maxLength={500}
            defaultValue={v.notes}
            error={e.notes}
          />
        </Section>
        <FeeEstimate pickup={pickup} dropoff={dropoff} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" icon={PackagePlus} loading={pending}>
            Create delivery
          </Button>
          <Link href="/deliveries" className={linkButton('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}

/**
 * One idempotency key per form, made at the first submit (in the browser) and kept for
 * retries: a double submit or a retry after an error creates one delivery.
 */
export function CreateDeliveryForm() {
  const key = useRef<string | null>(null);
  return <Form idempotencyKey={() => (key.current ??= crypto.randomUUID())} />;
}
