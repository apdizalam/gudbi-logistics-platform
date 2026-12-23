import { Card, DataTable, EmptyState, type Column } from '@gaarsi/ui';
import { BarChart3, CircleAlert, Download, Search } from 'lucide-react';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { formatMoney } from '../../../lib/format';
import { getReport, localDate, type Report } from '../../../lib/operations';
import { linkButton } from '../link-button';
import { PageHeading } from '../section-page';
import { DayChart } from './day-chart';

export const metadata = { title: 'Reports' };

type Search = Awaited<PageProps<'/reports'>['searchParams']>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const fmt = new Intl.NumberFormat('en-US');
const PRESETS = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
];

function rangeOf(params: Search): { from: string; to: string } {
  const from = typeof params.from === 'string' && DATE.test(params.from) ? params.from : '';
  const to = typeof params.to === 'string' && DATE.test(params.to) ? params.to : '';
  return from && to && from <= to ? { from, to } : { from: localDate(6), to: localDate(0) };
}

function Total({ title, value, children }: { title: string; value: string; children?: ReactNode }) {
  return (
    <Card>
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      <p className="mt-1 font-display text-2xl font-bold text-navy tabular-nums">{value}</p>
      {children && <p className="mt-1 text-sm text-muted-foreground">{children}</p>}
    </Card>
  );
}

const dayColumns: Column<Report['perDay'][number]>[] = [
  { key: 'date', header: 'Day', cell: (d) => <span className="tabular-nums">{d.date}</span> },
  { key: 'total', header: 'Deliveries', numeric: true, cell: (d) => fmt.format(d.total) },
  { key: 'delivered', header: 'Delivered', numeric: true, cell: (d) => fmt.format(d.delivered) },
  { key: 'failed', header: 'Failed', numeric: true, cell: (d) => fmt.format(d.failed) },
  { key: 'cancelled', header: 'Cancelled', numeric: true, cell: (d) => fmt.format(d.cancelled) },
];

const driverColumns: Column<Report['perDriver'][number]>[] = [
  { key: 'name', header: 'Driver', cell: (d) => d.fullName },
  { key: 'total', header: 'Deliveries', numeric: true, cell: (d) => fmt.format(d.total) },
  { key: 'delivered', header: 'Delivered', numeric: true, cell: (d) => fmt.format(d.delivered) },
  { key: 'failed', header: 'Failed', numeric: true, cell: (d) => fmt.format(d.failed) },
  {
    key: 'rate',
    header: 'Completion',
    numeric: true,
    cell: (d) =>
      d.delivered + d.failed
        ? `${Math.round((d.delivered / (d.delivered + d.failed)) * 100)}%`
        : '—',
  },
];

function RangeForm({ from, to }: { from: string; to: string }) {
  const input =
    'h-10 rounded-md border border-border bg-surface px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-primary';
  return (
    <form
      aria-label="Report dates"
      className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        From
        <input type="date" name="from" defaultValue={from} max={localDate(0)} className={input} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        To
        <input type="date" name="to" defaultValue={to} max={localDate(0)} className={input} />
      </label>
      <button type="submit" className={linkButton('secondary')}>
        <Search aria-hidden size={18} strokeWidth={2} />
        Show
      </button>
      <nav aria-label="Quick ranges" className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <Link
            key={p.days}
            href={`/reports?from=${localDate(p.days - 1)}&to=${localDate(0)}`}
            className={linkButton('ghost')}
          >
            {p.label}
          </Link>
        ))}
      </nav>
    </form>
  );
}

async function ReportView({
  searchParams,
}: {
  searchParams: PageProps<'/reports'>['searchParams'];
}) {
  const { from, to } = rangeOf(await searchParams);
  const result = await getReport(from, to);
  const header = (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <RangeForm from={from} to={to} />
      <a href={`/reports/export?from=${from}&to=${to}`} className={linkButton('primary')} download>
        <Download aria-hidden size={18} strokeWidth={2} />
        Download CSV
      </a>
    </div>
  );
  if (!result.ok)
    return (
      <>
        {header}
        <Card>
          <EmptyState
            icon={CircleAlert}
            title="The report could not be loaded"
            description={`${result.error.message} Choose other dates or reload the page.`}
          />
        </Card>
      </>
    );
  const r = result.data;
  return (
    <>
      {header}
      <p role="status" className="text-sm text-muted-foreground">
        {r.range.from} to {r.range.to} (Somaliland time).
      </p>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <Total title="Deliveries" value={fmt.format(r.totals.deliveries)}>
          {fmt.format(r.totals.cancelled)} cancelled
        </Total>
        <Total title="Delivered" value={fmt.format(r.totals.delivered)}>
          {fmt.format(r.totals.failed)} failed
        </Total>
        <Total
          title="Completion rate"
          value={r.totals.completionRate === null ? '—' : `${r.totals.completionRate}%`}
        >
          of deliveries that were delivered or failed
        </Total>
        <Total
          title="Cash collected"
          value={formatMoney(r.totals.revenue.amount, r.totals.revenue.currency)}
        >
          fees of delivered parcels
        </Total>
      </div>
      {r.totals.deliveries === 0 ? (
        <Card>
          <EmptyState
            icon={BarChart3}
            title="No deliveries in these dates"
            description="Choose a longer range, or create deliveries to see them here."
          />
        </Card>
      ) : (
        <>
          <Card title="Deliveries per day">
            <DayChart perDay={r.perDay} />
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold text-primary">
                Show as a table
              </summary>
              <div className="mt-3">
                <DataTable
                  caption="Deliveries per day"
                  hideCaption
                  columns={dayColumns}
                  rows={r.perDay}
                  rowKey={(d) => d.date}
                />
              </div>
            </details>
          </Card>
          <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
            <Card title="Drivers">
              {r.perDriver.length === 0 ? (
                <p className="text-muted-foreground">No delivery had a driver in these dates.</p>
              ) : (
                <DataTable
                  caption="Deliveries per driver"
                  hideCaption
                  columns={driverColumns}
                  rows={r.perDriver}
                  rowKey={(d) => d.driverId}
                />
              )}
            </Card>
            <Card title="Why deliveries failed">
              {r.failureReasons.length === 0 ? (
                <p className="text-muted-foreground">No failed deliveries. Well done.</p>
              ) : (
                <ol aria-label="Failure reasons" className="flex flex-col gap-2">
                  {r.failureReasons.map((f) => (
                    <li key={f.reason} className="flex justify-between gap-3">
                      <span>{f.reason}</span>
                      <span className="font-semibold tabular-nums">{fmt.format(f.count)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}

export default function ReportsPage({ searchParams }: PageProps<'/reports'>) {
  return (
    <>
      <PageHeading
        title="Reports"
        description="Deliveries per day, completion, failure reasons and drivers, with a CSV export."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading the report…</p>}>
        <ReportView searchParams={searchParams} />
      </Suspense>
    </>
  );
}
