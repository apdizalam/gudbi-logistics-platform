import { Card, DataTable, EmptyState, type Column } from '@gaarsi/ui';
import { CircleAlert, PartyPopper, UserRoundCheck } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { listDeliveries, type DeliverySummary } from '../../../lib/deliveries';
import { formatDateTime, formatMoney, formatWaiting, minutesSince } from '../../../lib/format';
import { linkButton } from '../link-button';
import { PageHeading } from '../section-page';

export const metadata = { title: 'Assign' };

/** Waiting longer than this is flagged (the same 15 minutes as the overview's alert). */
const LATE_MINUTES = 15;

function columns(): Column<DeliverySummary>[] {
  return [
    {
      key: 'tracking',
      header: 'Tracking code',
      cell: (d) => <span className="font-mono font-semibold">{d.trackingCode}</span>,
    },
    {
      key: 'waiting',
      header: 'Waiting',
      cell: (d) => {
        const minutes = minutesSince(d.createdAt);
        return (
          <span className="whitespace-nowrap">
            {formatWaiting(minutes)}
            {minutes >= LATE_MINUTES && (
              <span className="ml-2 rounded-full bg-warning-surface px-2 py-0.5 text-xs font-semibold text-warning-text">
                Late
              </span>
            )}
            <span className="block text-xs text-muted-foreground">
              since {formatDateTime(d.createdAt)}
            </span>
          </span>
        );
      },
    },
    {
      key: 'route',
      header: 'Route',
      cell: (d) => (
        <div className="max-w-xs">
          <p className="truncate">
            <span className="sr-only">From </span>
            {d.pickupText}
          </p>
          <p className="truncate text-muted-foreground">
            <span aria-hidden>→ </span>
            <span className="sr-only">to </span>
            {d.dropoffText}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      cell: (d) => d.customer?.fullName ?? <span className="text-muted-foreground">—</span>,
    },
    {
      key: 'fee',
      header: 'Fee',
      numeric: true,
      cell: (d) => formatMoney(d.feeAmount, d.currency),
    },
    {
      key: 'action',
      header: 'Action',
      cell: (d) => (
        <Link href={`/deliveries/${d.id}#assign`} className={linkButton('primary')}>
          <UserRoundCheck aria-hidden size={18} strokeWidth={2} />
          Choose driver<span className="sr-only"> for {d.trackingCode}</span>
        </Link>
      ),
    },
  ];
}

async function Queue() {
  const list = await listDeliveries({ status: 'PENDING', limit: 50 });
  if (!list.ok)
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="The queue could not be loaded"
          description={
            list.unavailable
              ? 'Deliveries are not available on this server yet.'
              : `${list.error.message} Reload the page to try again.`
          }
        />
      </Card>
    );
  // Oldest first: whoever has waited longest is served first.
  const queue = [...list.data].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <>
      <p role="status" className="text-sm text-muted-foreground">
        {queue.length === 0
          ? 'No deliveries are waiting for a driver.'
          : `${queue.length}${list.nextCursor ? '+' : ''} ${queue.length === 1 ? 'delivery is' : 'deliveries are'} waiting for a driver, longest wait first.`}
      </p>
      {queue.length === 0 ? (
        <Card>
          <EmptyState
            icon={PartyPopper}
            title="All caught up"
            description="Every delivery has a driver. New requests appear here as they arrive."
          />
        </Card>
      ) : (
        <DataTable
          caption="Deliveries waiting for a driver"
          hideCaption
          columns={columns()}
          rows={queue}
          rowKey={(d) => d.id}
        />
      )}
    </>
  );
}

export default function AssignPage() {
  return (
    <>
      <PageHeading
        title="Assign"
        description="Deliveries waiting for a driver. Choose one to see the nearest available drivers."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading the queue…</p>}>
        <Queue />
      </Suspense>
    </>
  );
}
