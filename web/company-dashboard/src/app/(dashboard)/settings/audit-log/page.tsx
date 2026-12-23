import { Card, DataTable, EmptyState, type Column } from '@gaarsi/ui';
import { CircleAlert, Lock, ScrollText } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { formatDateTime } from '../../../../lib/format';
import { getAuditLog, type CompanyAuditEntry } from '../../../../lib/operations';
import { currentUser } from '../../../../lib/session';
import { linkButton } from '../../link-button';
import { PageHeading } from '../../section-page';
import { SettingsNav } from '../settings-nav';

export const metadata = { title: 'Audit log' };

const ROLES: Record<string, string> = {
  COMPANY_ADMIN: 'Company Admin',
  COMPANY_STAFF: 'Staff',
  DRIVER: 'Driver',
  SUPER_ADMIN: 'GAARSI Super Admin',
  CUSTOMER: 'Customer',
};

/** Filters by area: the part of the action name before the dot. */
const AREAS = [
  { value: '', label: 'Everything' },
  { value: 'delivery', label: 'Deliveries' },
  { value: 'driver', label: 'Drivers' },
  { value: 'member', label: 'Staff' },
  { value: 'company', label: 'Company and settings' },
  { value: 'api_key', label: 'API keys' },
  { value: 'auth', label: 'Sign-ins' },
];

function columns(actions: Record<string, string>): Column<CompanyAuditEntry>[] {
  return [
    {
      key: 'when',
      header: 'When',
      cell: (e) => <span className="whitespace-nowrap">{formatDateTime(e.createdAt)}</span>,
    },
    {
      key: 'what',
      header: 'What happened',
      cell: (e) => (
        <span>
          {actions[e.action] ?? e.action}
          <code className="block font-mono text-xs text-muted-foreground">{e.action}</code>
        </span>
      ),
    },
    {
      key: 'who',
      header: 'By',
      cell: (e) =>
        e.actor ? (
          <span>
            {e.actor.fullName}
            {e.actorRole && (
              <span className="block text-xs text-muted-foreground">
                {ROLES[e.actorRole] ?? e.actorRole}
              </span>
            )}
          </span>
        ) : (
          <span className="text-muted-foreground">GAARSI (automatic)</span>
        ),
    },
    {
      key: 'target',
      header: 'On',
      cell: (e) =>
        e.targetType === 'delivery' && e.targetId ? (
          <Link
            href={`/deliveries/${e.targetId}`}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            Delivery
          </Link>
        ) : (
          <span className="text-muted-foreground">{e.targetType ?? '—'}</span>
        ),
    },
  ];
}

async function Log({
  searchParams,
}: {
  searchParams: PageProps<'/settings/audit-log'>['searchParams'];
}) {
  const { company } = await currentUser();
  if (company.role !== 'COMPANY_ADMIN')
    return (
      <Card>
        <EmptyState
          icon={Lock}
          title="Only Company Admins see the audit log"
          description="It records who changed what in your company account."
        />
      </Card>
    );
  const params = await searchParams;
  const area = AREAS.some((a) => a.value === params.area) ? String(params.area ?? '') : '';
  const cursor = typeof params.cursor === 'string' ? params.cursor : undefined;
  const result = await getAuditLog({ action: area || undefined, cursor });
  return (
    <>
      <SettingsNav current="/settings/audit-log" />
      <form
        aria-label="Filter the audit log"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-4"
      >
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Show
          <select
            name="area"
            defaultValue={area}
            className="h-10 rounded-md border border-border bg-surface px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {AREAS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={linkButton('secondary')}>
          Apply
        </button>
      </form>
      {!result.ok ? (
        <Card>
          <EmptyState
            icon={CircleAlert}
            title="The audit log could not be loaded"
            description={`${result.error.message} Reload the page to try again.`}
          />
        </Card>
      ) : result.data.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={ScrollText}
            title="Nothing recorded yet"
            description="Changes appear here as they happen."
          />
        </Card>
      ) : (
        <>
          <DataTable
            caption="Audit log"
            hideCaption
            columns={columns(result.data.actions)}
            rows={result.data.data}
            rowKey={(e) => e.id}
          />
          {(cursor || result.data.nextCursor) && (
            <nav aria-label="Pages" className="flex flex-wrap gap-3">
              {cursor && (
                <Link
                  href={`/settings/audit-log${area ? `?area=${area}` : ''}`}
                  className={linkButton('secondary')}
                >
                  Back to newest
                </Link>
              )}
              {result.data.nextCursor && (
                <Link
                  href={`/settings/audit-log?${new URLSearchParams({ ...(area ? { area } : {}), cursor: result.data.nextCursor })}`}
                  className={linkButton('secondary')}
                >
                  Older entries
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </>
  );
}

export default function AuditLogPage({ searchParams }: PageProps<'/settings/audit-log'>) {
  return (
    <>
      <PageHeading
        title="Audit log"
        description="Who changed what in your company account: deliveries, drivers, staff, keys and settings."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading the audit log…</p>}>
        <Log searchParams={searchParams} />
      </Suspense>
    </>
  );
}
