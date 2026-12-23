// BR-01: the delivery lifecycle, and who may make each change (permissions matrix, doc 06).
//   PENDING → ASSIGNED → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED
//   CANCELLED from PENDING, ASSIGNED, ACCEPTED (BR-06: customers only before pickup)
//   FAILED from PICKED_UP or IN_TRANSIT, with a reason
//   ASSIGNED → PENDING: the driver declines, the assignment times out (BR-05), or the company
//   takes it back. Reassigning (task 64) moves an ASSIGNED or ACCEPTED delivery to another
//   driver, as ASSIGNED.

export const STATUSES = [
  'PENDING',
  'ASSIGNED',
  'ACCEPTED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
  'FAILED',
] as const;
export type DeliveryStatus = (typeof STATUSES)[number];

/** Who is acting: the delivery's customer, its company's admin or staff, its driver, or a job. */
export type Actor = 'CUSTOMER' | 'COMPANY' | 'DRIVER' | 'SYSTEM';

/** A driver is busy with these (capacity, BR-04; GPS sharing from ACCEPTED, BR-07). */
export const ACTIVE_FOR_DRIVER: readonly DeliveryStatus[] = [
  'ASSIGNED',
  'ACCEPTED',
  'PICKED_UP',
  'IN_TRANSIT',
];
export const FINISHED: readonly DeliveryStatus[] = ['DELIVERED', 'CANCELLED', 'FAILED'];
export const CANCELLABLE: readonly DeliveryStatus[] = ['PENDING', 'ASSIGNED', 'ACCEPTED'];

const RULES: Partial<Record<DeliveryStatus, Partial<Record<DeliveryStatus, readonly Actor[]>>>> = {
  PENDING: { ASSIGNED: ['COMPANY'], CANCELLED: ['CUSTOMER', 'COMPANY'] },
  ASSIGNED: {
    ASSIGNED: ['COMPANY'],
    ACCEPTED: ['DRIVER'],
    PENDING: ['DRIVER', 'SYSTEM', 'COMPANY'],
    CANCELLED: ['CUSTOMER', 'COMPANY'],
  },
  ACCEPTED: {
    ASSIGNED: ['COMPANY'],
    PICKED_UP: ['DRIVER'],
    CANCELLED: ['CUSTOMER', 'COMPANY'],
  },
  PICKED_UP: { IN_TRANSIT: ['DRIVER'], FAILED: ['DRIVER'] },
  IN_TRANSIT: { DELIVERED: ['DRIVER'], FAILED: ['DRIVER'] },
};

/** May `actor` move a delivery from `from` to `to`? */
export function canTransition(from: DeliveryStatus, to: DeliveryStatus, actor: Actor): boolean {
  return RULES[from]?.[to]?.includes(actor) ?? false;
}

/** Every status `actor` may move a delivery to from `from` (e.g. the driver's next buttons). */
export function nextStatuses(from: DeliveryStatus, actor: Actor): DeliveryStatus[] {
  return Object.entries(RULES[from] ?? {})
    .filter(([, actors]) => actors.includes(actor))
    .map(([to]) => to as DeliveryStatus);
}
