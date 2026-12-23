import { Card, DataTable, EmptyState, type Column } from '@gaarsi/ui';
import { CircleAlert, Lock, Plus } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { listStaff, type StaffMember } from '../../../../lib/settings';
import { currentUser } from '../../../../lib/session';
import { linkButton } from '../../link-button';
import { PageHeading } from '../../section-page';
import { SettingsNav } from '../settings-nav';
import { RoleBadge, StaffAccountBadge } from './staff-badges';

export const metadata = { title: 'Staff accounts' };

const columns: Column<StaffMember>[] = [
  {
    key: 'person',
    header: 'Name',
    cell: (m) => (
      <div>
        <p className="font-semibold">
          {m.fullName}
          {m.isYou && <span className="font-normal text-muted-foreground"> (you)</span>}
        </p>
        <p className="text-muted-foreground tabular-nums">{m.phone}</p>
      </div>
    ),
  },
  { key: 'role', header: 'Role', cell: (m) => <RoleBadge member={m} /> },
  { key: 'account', header: 'Account', cell: (m) => <StaffAccountBadge member={m} /> },
  {
    key: 'actions',
    header: 'Actions',
    hideHeader: true,
    numeric: true,
    cell: (m) =>
      m.isYou ? null : (
        <Link href={`/settings/staff/${m.id}`} className={linkButton('ghost')}>
          Manage<span className="sr-only"> {m.fullName}</span>
        </Link>
      ),
  },
];

const NOTICES: Record<string, string> = {
  deactivated: 'deactivated. They have been signed out and can no longer sign in.',
  reactivated: 'reactivated. They can sign in again.',
};

async function Staff({
  searchParams,
}: {
  searchParams: PageProps<'/settings/staff'>['searchParams'];
}) {
  const { company } = await currentUser();
  if (company.role !== 'COMPANY_ADMIN') {
    return (
      <Card>
        <EmptyState
          icon={Lock}
          title="Only Company Admins manage staff accounts"
          description="Ask a Company Admin if someone needs an account or a different role."
        />
      </Card>
    );
  }
  const [list, params] = await Promise.all([listStaff(), searchParams]);
  if (!list.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="Staff accounts could not be loaded"
          description={`${list.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const notice = Object.keys(NOTICES)
    .map((kind) => {
      const id = params[kind];
      const member = typeof id === 'string' && list.staff.find((m) => m.id === id);
      return member ? `${member.fullName} was ${NOTICES[kind]}` : null;
    })
    .find(Boolean);

  return (
    <>
      <SettingsNav current="/settings/staff" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-xl text-sm text-muted-foreground">
          Company Admins can change settings and accounts. Staff (dispatchers) handle deliveries and
          drivers day to day but cannot change settings. Drivers are on the Drivers page.
        </p>
        <Link href="/settings/staff/new" className={linkButton('primary')}>
          <Plus aria-hidden size={18} strokeWidth={2} />
          Add staff account
        </Link>
      </div>
      {notice && (
        <p role="status" className="rounded-md bg-success-surface px-4 py-3 text-success-text">
          {notice}
        </p>
      )}
      <DataTable
        caption="Staff accounts"
        hideCaption
        columns={columns}
        rows={list.staff}
        rowKey={(m) => m.id}
      />
    </>
  );
}

export default function StaffPage({ searchParams }: PageProps<'/settings/staff'>) {
  return (
    <>
      <PageHeading
        title="Settings"
        description="Who can sign in to this dashboard, and their role."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading staff accounts…</p>}>
        <Staff searchParams={searchParams} />
      </Suspense>
    </>
  );
}
