'use server';

import { redirect } from 'next/navigation';
import { backend } from '../../../lib/backend';
import type { Delivery, Point, Quote, SizeCategory } from '../../../lib/deliveries';

const PHONE = /^\+[1-9][0-9]{7,14}$/;
const SIZES: SizeCategory[] = ['SMALL', 'MEDIUM', 'LARGE'];

export type DeliveryField =
  | 'customerName'
  | 'customerPhone'
  | 'pickupText'
  | 'pickupLandmark'
  | 'pickup'
  | 'dropoffText'
  | 'dropoffLandmark'
  | 'dropoff'
  | 'recipientName'
  | 'recipientPhone'
  | 'parcelDescription'
  | 'sizeCategory'
  | 'notes';

export interface CreateDeliveryState {
  errors?: Partial<Record<DeliveryField, string>>;
  message?: string;
  values?: Record<string, string>;
}

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.trim() : '';
};
const phoneOf = (v: string) => v.replace(/[\s\-()]/g, '');

/** A map point from its two fields, or null when missing or out of range. */
function pointOf(form: FormData, prefix: 'pickup' | 'dropoff'): Point | null {
  const lat = Number(text(form, `${prefix}Lat`));
  const lng = Number(text(form, `${prefix}Lng`));
  if (!text(form, `${prefix}Lat`) || !text(form, `${prefix}Lng`)) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

const isPoint = (p: unknown): p is Point =>
  typeof p === 'object' &&
  p !== null &&
  Number.isFinite((p as Point).lat) &&
  Number.isFinite((p as Point).lng) &&
  Math.abs((p as Point).lat) <= 90 &&
  Math.abs((p as Point).lng) <= 180;

/** The fee for a route, calculated by the backend (BR-08: the client never sets it). */
export async function quoteFee(
  pickup: Point,
  dropoff: Point,
): Promise<{ quote?: Quote; message?: string }> {
  if (!isPoint(pickup) || !isPoint(dropoff)) return { message: 'Choose both points first.' };
  const result = await backend<Quote>('POST', '/deliveries/quote', {
    pickup: { lat: pickup.lat, lng: pickup.lng },
    dropoff: { lat: dropoff.lat, lng: dropoff.lng },
  });
  if (result.ok) return { quote: result.data };
  if (result.error.status === 404 || result.error.status === 501)
    return { message: 'The fee is calculated when the delivery is created.' };
  return { message: result.error.message };
}

/**
 * FR-CMP-03: a delivery created for a customer who called or came in. The company is the
 * signed-in user's (BR-03, set by the backend); the fee is the backend's (BR-08). The
 * Idempotency-Key makes a double submit create one delivery.
 */
export async function createDelivery(
  _prev: CreateDeliveryState,
  form: FormData,
): Promise<CreateDeliveryState> {
  const values: Record<string, string> = {};
  for (const [k, v] of form.entries())
    if (typeof v === 'string' && !k.startsWith('$')) values[k] = v;

  const errors: CreateDeliveryState['errors'] = {};
  const need = (field: DeliveryField, max: number, message: string) => {
    const v = text(form, field);
    if (!v) errors[field] = message;
    else if (v.length > max) errors[field] = `Use at most ${max} characters.`;
    return v;
  };
  const optional = (field: DeliveryField, max: number) => {
    const v = text(form, field);
    if (v.length > max) errors[field] = `Use at most ${max} characters.`;
    return v || null;
  };

  const customerName = need('customerName', 120, 'Enter the customer’s name.');
  const customerPhone = phoneOf(text(form, 'customerPhone'));
  if (!PHONE.test(customerPhone))
    errors.customerPhone = 'Enter the number in international format, e.g. +252634000000.';
  const pickupText = need('pickupText', 200, 'Describe where to pick up.');
  const pickupLandmark = optional('pickupLandmark', 120);
  const pickup = pointOf(form, 'pickup');
  if (!pickup) errors.pickup = 'Choose the pickup point on the map.';
  const dropoffText = need('dropoffText', 200, 'Describe where to deliver.');
  const dropoffLandmark = optional('dropoffLandmark', 120);
  const dropoff = pointOf(form, 'dropoff');
  if (!dropoff) errors.dropoff = 'Choose the drop-off point on the map.';
  const recipientName = need('recipientName', 120, 'Enter the recipient’s name.');
  const recipientPhone = phoneOf(text(form, 'recipientPhone'));
  if (!PHONE.test(recipientPhone))
    errors.recipientPhone = 'Enter the number in international format, e.g. +252634000000.';
  const parcelDescription = need('parcelDescription', 200, 'Say what is being delivered.');
  const sizeCategory = text(form, 'sizeCategory') as SizeCategory;
  if (!SIZES.includes(sizeCategory)) errors.sizeCategory = 'Choose a parcel size.';
  const notes = optional('notes', 500);
  if (Object.keys(errors).length || !pickup || !dropoff) return { errors, values };

  const key = text(form, 'idempotencyKey');
  const result = await backend<{ delivery: Delivery }>(
    'POST',
    '/company/deliveries',
    {
      customer: { fullName: customerName, phone: customerPhone },
      pickup: { ...pickup, text: pickupText, landmark: pickupLandmark },
      dropoff: { ...dropoff, text: dropoffText, landmark: dropoffLandmark },
      recipientName,
      recipientPhone,
      parcelDescription,
      sizeCategory,
      notes,
    },
    /^[0-9a-f-]{36}$/i.test(key) ? { 'Idempotency-Key': key } : undefined,
  );
  if (!result.ok) {
    if (result.error.status === 404 || result.error.status === 501)
      return {
        message: 'Creating deliveries is not available yet. Nothing was saved.',
        values,
      };
    return { message: result.error.message, values };
  }
  redirect(`/deliveries/${result.data.delivery.id}?created=1`);
}

/** Cancel before pickup (BR-01); the backend refuses later statuses with 409. */
export async function cancelDelivery(id: string, reason: string): Promise<{ message?: string }> {
  const note = reason.trim().slice(0, 300);
  const result = await backend('POST', `/deliveries/${encodeURIComponent(id)}/cancel`, {
    reason: note || undefined,
  });
  if (!result.ok)
    return {
      message:
        result.error.code === 'INVALID_TRANSITION'
          ? 'This delivery can no longer be cancelled: it has already been picked up or finished.'
          : result.error.message,
    };
  redirect(`/deliveries/${id}?cancelled=1`);
}

const code = (c: string) => (/^[A-Z_]{3,40}$/.test(c) ? c : 'ERROR');

/** FR-CMP-05: assign or reassign to an eligible driver. The outcome is shown on the page. */
export async function assignDriver(id: string, driverId: string): Promise<void> {
  const result = await backend('POST', `/company/deliveries/${encodeURIComponent(id)}/assign`, {
    driverId,
  });
  if (!result.ok) redirect(`/deliveries/${id}?error=${code(result.error.code)}#assign`);
  redirect(`/deliveries/${id}?assigned=1`);
}

/** Takes the driver off an assignment not accepted yet; it goes back to the queue. */
export async function unassignDriver(id: string): Promise<void> {
  const result = await backend('POST', `/company/deliveries/${encodeURIComponent(id)}/unassign`);
  if (!result.ok)
    redirect(
      `/deliveries/${id}?error=${result.error.code === 'INVALID_TRANSITION' ? 'ALREADY_ACCEPTED' : code(result.error.code)}#assign`,
    );
  redirect(`/deliveries/${id}?unassigned=1`);
}
