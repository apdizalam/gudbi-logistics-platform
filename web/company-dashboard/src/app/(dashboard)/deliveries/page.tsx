import {
  Card,
  DataTable,
  EmptyState,
  StatusPill,
  deliveryStatuses,
  statusLabels,
  type Column,
} from '@gaarsi/ui';
import { CircleAlert, Package, PackagePlus, Search } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { listDeliveries, type DeliverySummary } from '../../../lib/deliveries';
import { formatDateTime, formatMoney } from '../../../lib/format';
import { linkButton } from '../link-button';
import { PageHeading } from '../section-page';

export const metadata = { title: 'Deliveries' };

const columns: Column<DeliverySummary>[] = [
  {
    key: 'tracking',
    header: 'Tracking code',
    cell: (d) => (
      <Link
        href={`/deliveries/${d.id}`}
        className="font-mono font-semibold text-primary underline-offset-4 hover:underline"
      >
        {d.trackingCode}
      </Link>
    ),
  },
  { key: 'status', header: 'Status', cell: (d) => <StatusPill status={d.status} /> },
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
    key: 'recipient',
    header: 'Recipient',
    cell: (d) => (
      <div>
        <p>{d.recipientName}</p>
        <p className="text-muted-foreground tabular-nums">{d.recipientPhone}</p>
      </div>
    ),
  },
  {
    key: 'driver',
    header: 'Driver',
    cell: (d) =>
      d.driver ? d.driver.fullName : <span className="text-muted-foreground">Not assigned</span>,
  },
  {
    key: 'fee',
    header: 'Fee',
    numeric: true,
    cell: (d) => formatMoney(d.feeAmount, d.currency),
  },
  {
    key: 'created',
    header: 'Created',
    cell: (d) => <span className="whitespace-nowrap">{formatDateTime(d.createdAt)}</span>,
  },
];

type Search = Awaited<PageProps<'/deliveries'>['searchParams']>;
const one = (v: Search[string]) => (typeof v === 'string' ? v.trim() : '');

/** Search and status filter: a plain GET form, so filters live in the address and work without JavaScript. */
function Filters({ q, status }: { q: string; status: string }) {
  return (
    <form
      role="search"
      aria-label="Filter deliveries"
      className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-sm font-semibold">
        Search
        <input
          name="q"
          type="search"
          defaultValue={q}
          maxLength={100}
          placeholder="Tracking code, recipient or phone"
          className="h-10 rounded-md border border-border bg-surface px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Status
        <select
          name="status"
          defaultValue={status}
          className="h-10 rounded-md border border-border bg-surface px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <option value="">All statuses</option>
          {deliveryStatuses.map((s) => (
            <option key={s} value={s}>
              {statusLabels[s]}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className={linkButton('secondary')}>
        <Search aria-hidden size={18} strokeWidth={2} />
        Apply
      </button>
      {(q || status) && (
        <Link href="/deliveries" className={linkButton('ghost')}>
          Clear filters
        </Link>
      )}
    </form>
  );
}

async function Deliveries({
  searchParams,
}: {
  searchParams: PageProps<'/deliveries'>['searchParams'];
}) {
  const params = await searchParams;
  const q = one(params.q).slice(0, 100);
  const status = (deliveryStatuses as readonly string[]).includes(one(params.status))
    ? one(params.status)
    : '';
  const cursor = one(params.cursor);
  const list = await listDeliveries({ q, status, cursor });

  if (!list.ok) {
    return list.unavailable ? (
      <Card>
        <EmptyState
          icon={Package}
          title="Deliveries are not available yet"
          description="This page is ready; it starts showing your deliveries once GAARSI switches on delivery tracking."
        />
      </Card>
    ) : (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="Deliveries could not be loaded"
          description={`${list.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }

  const filtered = Boolean(q || status);
  const keep = new URLSearchParams();
  if (q) keep.set('q', q);
  if (status) keep.set('status', status);
  const next = list.nextCursor
    ? `/deliveries?${new URLSearchParams([...keep, ['cursor', list.nextCursor]])}`
    : null;

  return (
    <>
      <Filters q={q} status={status} />
      <p role="status" className="text-sm text-muted-foreground">
        {list.data.length === 0
          ? filtered
            ? 'No deliveries match these filters.'
            : 'No deliveries yet.'
          : `Showing ${list.data.length} ${list.data.length === 1 ? 'delivery' : 'deliveries'}${cursor ? ' (older)' : ''}${filtered ? ' matching the filters' : ''}.`}
      </p>
      {list.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={Package}
            title={filtered ? 'Nothing matches' : 'No deliveries yet'}
            description={
              filtered
                ? 'Try another search or status.'
                : 'Create a delivery for a customer who called or came in.'
            }
          />
        </Card>
      ) : (
        <DataTable
          caption="Deliveries"
          hideCaption
          columns={columns}
          rows={list.data}
          rowKey={(d) => d.id}
        />
      )}
      {(cursor || next) && (
        <nav aria-label="Pages" className="flex flex-wrap gap-3">
          {cursor && (
            <Link
              href={`/deliveries${keep.size ? `?${keep}` : ''}`}
              className={linkButton('secondary')}
            >
              Back to newest
            </Link>
          )}
          {next && (
            <Link href={next} className={linkButton('secondary')}>
              Older deliveries
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

export default function DeliveriesPage({ searchParams }: PageProps<'/deliveries'>) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeading
          title="Deliveries"
          description="Every delivery your company handles, newest first."
        />
        <Link href="/deliveries/new" className={linkButton('primary')}>
          <PackagePlus aria-hidden size={18} strokeWidth={2} />
          New delivery
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading deliveries…</p>}>
        <Deliveries searchParams={searchParams} />
      </Suspense>
    </>
  );
}
