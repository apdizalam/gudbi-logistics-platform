import { Button, Card, DataTable, EmptyState, Select, TextField, type Column } from '@gaarsi/ui';
import { CircleAlert, Filter, ScrollText } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { listCompanies } from '../../../lib/companies';
import { formatDateTime } from '../../../lib/format';
import { listAuditLogs, type AuditEntry } from '../../../lib/platform';
import { ROLE_LABELS } from '../../../lib/roles';
import { linkButton } from '../link-button';
import { PageHeading } from '../section-page';

export const metadata = { title: 'Audit logs' };

const ACTION = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A metadata value in words: short and on one line. */
const show = (v: unknown): string =>
  v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);

function Details({ entry }: { entry: AuditEntry }) {
  const items = Object.entries(entry.metadata);
  if (!items.length && !entry.targetType) return <span className="text-muted-foreground">—</span>;
  return (
    <dl className="flex flex-col gap-0.5 text-sm">
      {entry.targetType && (
        <div>
          <dt className="inline text-muted-foreground">Target: </dt>
          <dd className="inline break-all">
            {entry.targetType}
            {entry.targetId ? ` ${entry.targetId}` : ''}
          </dd>
        </div>
      )}
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="inline text-muted-foreground">{k}: </dt>
          <dd className="inline break-all">{show(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

const columns = (actions: Record<string, string>): Column<AuditEntry>[] => [
  {
    key: 'when',
    header: 'When',
    cell: (e) => (
      <span className="whitespace-nowrap tabular-nums">{formatDateTime(e.createdAt)}</span>
    ),
  },
  {
    key: 'action',
    header: 'Action',
    cell: (e) => (
      <div>
        <p className="font-semibold">{actions[e.action] ?? e.action}</p>
        <p className="font-mono text-xs text-muted-foreground">{e.action}</p>
      </div>
    ),
  },
  {
    key: 'actor',
    header: 'By',
    cell: (e) =>
      e.actor ? (
        <div>
          <Link
            href={`/users/${e.actor.id}`}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {e.actor.fullName}
          </Link>
          {e.actorRole && (
            <p className="text-muted-foreground">{ROLE_LABELS[e.actorRole] ?? e.actorRole}</p>
          )}
        </div>
      ) : (
        <span className="text-muted-foreground">System</span>
      ),
  },
  {
    key: 'company',
    header: 'Company',
    cell: (e) =>
      e.company ? (
        <Link
          href={`/companies/${e.company.id}`}
          className="text-primary underline-offset-4 hover:underline"
        >
          {e.company.name}
        </Link>
      ) : (
        <span className="text-muted-foreground">Platform</span>
      ),
  },
  { key: 'details', header: 'Details', cell: (e) => <Details entry={e} /> },
];

type Filters = { action?: string; actor?: string; companyId?: string; from?: string; to?: string };

const href = (filters: Filters, cursor?: string) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...filters, cursor })) if (v) p.set(k, v);
  const qs = p.toString();
  return qs ? `/audit-logs?${qs}` : '/audit-logs';
};

async function Log({ searchParams }: { searchParams: PageProps<'/audit-logs'>['searchParams'] }) {
  const params = await searchParams;
  const str = (k: string) => (typeof params[k] === 'string' ? (params[k] as string).trim() : '');
  const filters: Filters = {
    action: ACTION.test(str('action')) ? str('action') : undefined,
    actor: str('actor').slice(0, 100) || undefined,
    companyId: UUID.test(str('companyId')) ? str('companyId') : undefined,
    from: DAY.test(str('from')) ? str('from') : undefined,
    to: DAY.test(str('to')) ? str('to') : undefined,
  };
  const cursor = str('cursor') || undefined;
  const [log, companies] = await Promise.all([
    listAuditLogs({ ...filters, cursor }),
    listCompanies(),
  ]);
  const filtered = Object.values(filters).some(Boolean);

  // Action groups first (e.g. every company action), then each action.
  const catalogue = log.ok ? log.actions : {};
  const groups = [...new Set(Object.keys(catalogue).map((a) => a.split('.')[0]!))].sort();
  const actionOptions = [
    { value: '', label: 'All actions' },
    ...groups.map((g) => ({ value: g, label: `All ${g.replace(/_/g, ' ')} actions` })),
    ...Object.entries(catalogue)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([value, label]) => ({ value, label })),
  ];
  if (filters.action && !actionOptions.some((o) => o.value === filters.action))
    actionOptions.push({ value: filters.action, label: filters.action });

  return (
    <>
      <form
        role="search"
        aria-label="Filter audit logs"
        className="flex flex-wrap items-end gap-3"
        key={JSON.stringify(filters)}
      >
        <Select
          label="Action"
          name="action"
          options={actionOptions}
          defaultValue={filters.action ?? ''}
        />
        <TextField
          label="By"
          name="actor"
          type="search"
          placeholder="Name or phone"
          defaultValue={filters.actor ?? ''}
          className="w-full max-w-56"
        />
        <Select
          label="Company"
          name="companyId"
          options={[
            { value: '', label: 'All companies' },
            ...(companies.ok ? companies.companies : []).map((c) => ({
              value: c.id,
              label: c.name,
            })),
          ]}
          defaultValue={filters.companyId ?? ''}
        />
        <TextField label="From" name="from" type="date" defaultValue={filters.from ?? ''} />
        <TextField label="To" name="to" type="date" defaultValue={filters.to ?? ''} />
        <Button type="submit" variant="secondary" icon={Filter}>
          Filter
        </Button>
        {filtered && (
          <Link href="/audit-logs" className={linkButton('ghost')}>
            Clear filters
          </Link>
        )}
      </form>
      {!log.ok ? (
        <Card>
          <EmptyState
            icon={CircleAlert}
            title="The audit log could not be loaded"
            description={`${log.error.message} Check the filters or reload the page.`}
          />
        </Card>
      ) : log.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={ScrollText}
            title={filtered ? 'No entries match these filters' : 'No entries yet'}
            description="Every sign-in and every change by an admin is recorded here."
          />
        </Card>
      ) : (
        <>
          <DataTable
            caption="Audit log entries"
            hideCaption
            columns={columns(log.actions)}
            rows={log.data}
            rowKey={(e) => e.id}
          />
          <nav aria-label="Audit log pages" className="flex flex-wrap gap-3">
            {cursor && (
              <Link href={href(filters)} className={linkButton('secondary')}>
                Newest entries
              </Link>
            )}
            {log.nextCursor && (
              <Link href={href(filters, log.nextCursor)} className={linkButton('secondary')}>
                Older entries
              </Link>
            )}
          </nav>
        </>
      )}
    </>
  );
}

export default function AuditLogsPage({ searchParams }: PageProps<'/audit-logs'>) {
  return (
    <>
      <PageHeading
        title="Audit logs"
        description="Every sign-in and admin change across the platform, newest first. Entries cannot be changed or removed."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading the audit log…</p>}>
        <Log searchParams={searchParams} />
      </Suspense>
    </>
  );
}
