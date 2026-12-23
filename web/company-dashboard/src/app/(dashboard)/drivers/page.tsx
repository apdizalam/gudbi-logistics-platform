import { Card, DataTable, EmptyState, type Column } from '@gaarsi/ui';
import { CircleAlert, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { listDrivers, type Driver } from '../../../lib/drivers';
import { currentUser } from '../../../lib/session';
import { PageHeading } from '../section-page';
import { AccountBadge, AvailabilityBadge } from './driver-badges';
import { linkButton } from '../link-button';

export const metadata = { title: 'Drivers' };

const columns = (canEdit: boolean): Column<Driver>[] => [
  {
    key: 'driver',
    header: 'Driver',
    cell: (d) => (
      <div>
        <p className="font-semibold">{d.fullName}</p>
        <p className="text-muted-foreground tabular-nums">{d.phone}</p>
      </div>
    ),
  },
  {
    key: 'vehicle',
    header: 'Vehicle',
    cell: (d) => (
      <div>
        <p>{d.vehicleType}</p>
        <p className="text-muted-foreground">{d.plateNumber ?? 'No plate'}</p>
      </div>
    ),
  },
  { key: 'availability', header: 'Availability', cell: (d) => <AvailabilityBadge driver={d} /> },
  {
    key: 'load',
    header: 'Current load',
    numeric: true,
    // Active deliveries per driver arrive with the delivery tasks.
    cell: () => (
      <span title="Shown once deliveries are live">
        <span aria-hidden>—</span>
        <span className="sr-only">Not available yet</span>
      </span>
    ),
  },
  { key: 'account', header: 'Account', cell: (d) => <AccountBadge driver={d} /> },
  ...(canEdit
    ? [
        {
          key: 'actions',
          header: 'Actions',
          hideHeader: true,
          numeric: true,
          cell: (d: Driver) => (
            <Link href={`/drivers/${d.id}`} className={linkButton('ghost')}>
              Edit<span className="sr-only"> {d.fullName}</span>
            </Link>
          ),
        },
      ]
    : []),
];

const NOTICES: Record<string, string> = {
  deactivated: 'deactivated. They have been signed out and can no longer take deliveries.',
  reactivated: 'reactivated. They can sign in and go online again.',
};

async function Drivers({ searchParams }: { searchParams: PageProps<'/drivers'>['searchParams'] }) {
  const [{ company }, list, params] = await Promise.all([
    currentUser(),
    listDrivers(),
    searchParams,
  ]);
  const isAdmin = company.role === 'COMPANY_ADMIN';

  if (!list.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="Drivers could not be loaded"
          description={`${list.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const { drivers } = list;
  const notice = Object.keys(NOTICES)
    .map((kind) => {
      const id = params[kind];
      const driver = typeof id === 'string' && drivers.find((d) => d.id === id);
      return driver ? `${driver.fullName} was ${NOTICES[kind]}` : null;
    })
    .find(Boolean);
  const active = drivers.filter((d) => d.membershipStatus === 'ACTIVE');
  const online = active.filter((d) => d.availability === 'ONLINE').length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p data-testid="driver-summary" className="text-sm text-muted-foreground">
          {active.length} active {active.length === 1 ? 'driver' : 'drivers'} · {online} online now
        </p>
        {isAdmin && (
          <Link href="/drivers/new" className={linkButton('primary')}>
            <Plus aria-hidden size={18} strokeWidth={2} />
            Add driver
          </Link>
        )}
      </div>
      {notice && (
        <p role="status" className="rounded-md bg-success-surface px-4 py-3 text-success-text">
          {notice}
        </p>
      )}
      {drivers.length === 0 ? (
        <Card>
          <EmptyState
            icon={Users}
            title="No drivers yet"
            description={
              isAdmin
                ? 'Add your first driver. They get a temporary password to sign in to the GAARSI app.'
                : 'A Company Admin adds drivers.'
            }
          />
        </Card>
      ) : (
        <DataTable
          caption="Your drivers"
          hideCaption
          columns={columns(isAdmin)}
          rows={drivers}
          rowKey={(d) => d.id}
        />
      )}
    </>
  );
}

export default function DriversPage({ searchParams }: PageProps<'/drivers'>) {
  return (
    <>
      <PageHeading
        title="Drivers"
        description="Your company's drivers, whether they are online, and their accounts."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading drivers…</p>}>
        <Drivers searchParams={searchParams} />
      </Suspense>
    </>
  );
}
