import { Card, EmptyState, StatusPill, statusLabels } from '@gaarsi/ui';
import { CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  ASSIGNABLE,
  ASSIGN_ERRORS,
  CANCELLABLE,
  SIZE_LABELS,
  getDelivery,
  type DeliveryEvent,
} from '../../../../lib/deliveries';
import { formatDateTime, formatDistance, formatMoney } from '../../../../lib/format';
import { AssignPanel } from './assign-panel';
import { CancelDelivery } from './cancel-delivery';

export const metadata = { title: 'Delivery' };

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
      {items.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-sm text-muted-foreground">{term}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const roleNames: Record<string, string> = {
  CUSTOMER: 'Customer',
  DRIVER: 'Driver',
  COMPANY_ADMIN: 'Company Admin',
  COMPANY_STAFF: 'Staff',
  SYSTEM: 'GAARSI',
  PARTNER_API: 'Partner system',
};

/** The timeline (BR-02): every status change, oldest first. */
function Timeline({ events }: { events: DeliveryEvent[] | null }) {
  if (events === null)
    return (
      <p className="text-muted-foreground">
        The timeline could not be loaded. Reload the page to try again.
      </p>
    );
  if (events.length === 0) return <p className="text-muted-foreground">No status changes yet.</p>;
  return (
    <ol
      aria-label="Status changes"
      className="relative flex flex-col gap-5 border-l-2 border-border pl-6"
    >
      {events.map((e) => (
        <li key={e.id} className="relative">
          <span
            aria-hidden
            className="absolute top-1.5 -left-[31px] size-3 rounded-full border-2 border-surface bg-navy"
          />
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={e.toStatus} />
            <time dateTime={e.createdAt} className="text-sm text-muted-foreground">
              {formatDateTime(e.createdAt)}
            </time>
          </div>
          <p className="mt-1 text-sm">
            {e.fromStatus
              ? `${statusLabels[e.fromStatus]} → ${statusLabels[e.toStatus]}`
              : 'Created'}
            {e.actor && (
              <>
                {' '}
                by {e.actor.fullName}
                <span className="text-muted-foreground">
                  {' '}
                  ({roleNames[e.actor.role] ?? e.actor.role})
                </span>
              </>
            )}
          </p>
          {e.note && <p className="mt-1 text-sm text-muted-foreground">“{e.note}”</p>}
        </li>
      ))}
    </ol>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: PageProps<'/deliveries/[id]'>['params'];
  searchParams: PageProps<'/deliveries/[id]'>['searchParams'];
}) {
  const [{ id }, flags] = await Promise.all([params, searchParams]);
  const found = await getDelivery(id);
  if (!found.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="This delivery could not be loaded"
          description={`${found.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const { delivery: d, events } = found;
  if (!d) notFound();
  const notice =
    flags.created !== undefined
      ? `Delivery ${d.trackingCode} was created. Give the customer this tracking code.`
      : flags.cancelled !== undefined
        ? `Delivery ${d.trackingCode} was cancelled.`
        : flags.assigned !== undefined && d.driver
          ? `Assigned to ${d.driver.fullName}. They are asked to accept it in the GAARSI app.`
          : flags.unassigned !== undefined
            ? 'The driver was taken off. The delivery is back in the queue.'
            : null;
  const error =
    typeof flags.error === 'string'
      ? (ASSIGN_ERRORS[flags.error] ?? 'That did not work. Reload the page and try again.')
      : null;

  return (
    <>
      <div>
        <Link
          href="/deliveries"
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          ← All deliveries
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold text-foreground">
            <span className="sr-only">Delivery </span>
            <span className="font-mono">{d.trackingCode}</span>
          </h1>
          <StatusPill status={d.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Created {formatDateTime(d.createdAt)}</p>
      </div>
      {notice && (
        <p role="status" className="rounded-md bg-success-surface px-4 py-3 text-success-text">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
          {error}
        </p>
      )}
      {d.status === 'FAILED' && d.failureReason && (
        <p className="rounded-md bg-error-surface px-4 py-3 text-error-text">
          Failed: {d.failureReason}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_minmax(18rem,24rem)]">
        <div className="flex flex-col gap-6">
          <Card title="Route">
            <Facts
              items={[
                [
                  'Pickup',
                  <>
                    {d.pickupText}
                    {d.pickupLandmark && (
                      <span className="block text-sm text-muted-foreground">
                        Landmark: {d.pickupLandmark}
                      </span>
                    )}
                  </>,
                ],
                [
                  'Drop-off',
                  <>
                    {d.dropoffText}
                    {d.dropoffLandmark && (
                      <span className="block text-sm text-muted-foreground">
                        Landmark: {d.dropoffLandmark}
                      </span>
                    )}
                  </>,
                ],
                ['Distance', formatDistance(d.distanceM)],
              ]}
            />
          </Card>
          <Card title="Parcel and people">
            <Facts
              items={[
                ['Parcel', d.parcelDescription],
                ['Size', SIZE_LABELS[d.sizeCategory]],
                ...(d.notes ? ([['Notes', d.notes]] as [string, ReactNode][]) : []),
                [
                  'Recipient',
                  <>
                    {d.recipientName}{' '}
                    <span className="text-muted-foreground tabular-nums">{d.recipientPhone}</span>
                  </>,
                ],
                [
                  'Customer',
                  d.customer ? (
                    <>
                      {d.customer.fullName}{' '}
                      <span className="text-muted-foreground tabular-nums">{d.customer.phone}</span>
                    </>
                  ) : (
                    '—'
                  ),
                ],
                [
                  'Driver',
                  d.driver ? (
                    <>
                      {d.driver.fullName}
                      {d.driver.phone && (
                        <span className="text-muted-foreground tabular-nums">
                          {' '}
                          {d.driver.phone}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground">Not assigned yet</span>
                  ),
                ],
                [
                  'Fee',
                  <>
                    {formatMoney(d.feeAmount, d.currency)}{' '}
                    <span className="text-muted-foreground">· cash on delivery</span>
                  </>,
                ],
              ]}
            />
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          {ASSIGNABLE.includes(d.status) && (
            <Suspense fallback={<p className="text-muted-foreground">Loading drivers…</p>}>
              <AssignPanel delivery={d} />
            </Suspense>
          )}
          <Card title="Timeline">
            <Timeline events={events} />
          </Card>
          {CANCELLABLE.includes(d.status) && (
            <CancelDelivery id={d.id} trackingCode={d.trackingCode} />
          )}
        </div>
      </div>
    </>
  );
}

export default function DeliveryPage({ params, searchParams }: PageProps<'/deliveries/[id]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading delivery…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
