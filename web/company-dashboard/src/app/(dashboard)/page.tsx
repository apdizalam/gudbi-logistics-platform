import { Card, EmptyState, StatusPill, deliveryStatuses, statusLabels } from '@gaarsi/ui';
import {
  CircleAlert,
  Clock,
  Hourglass,
  Package,
  PackageX,
  Truck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { formatMoney } from '../../lib/format';
import { getDashboard } from '../../lib/operations';
import { currentUser } from '../../lib/session';
import { PageHeading } from './section-page';

export const metadata = { title: 'Overview' };

const fmt = new Intl.NumberFormat('en-US');

function Stat({
  icon: Icon,
  title,
  value,
  testId,
  children,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <Card>
      <div className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <Icon aria-hidden size={18} strokeWidth={2} />
          {title}
        </h2>
        <p data-testid={testId} className="font-display text-3xl font-bold text-navy tabular-nums">
          {value}
        </p>
        {children && <div className="text-sm text-muted-foreground">{children}</div>}
      </div>
    </Card>
  );
}

/** FR-CMP-02: one line per thing that needs a dispatcher, linking to where it is handled. */
function Alert({
  icon: Icon,
  count,
  children,
  href,
  action,
}: {
  icon: LucideIcon;
  count: number;
  children: ReactNode;
  href: string;
  action: string;
}) {
  const urgent = count > 0;
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-full ${urgent ? 'bg-warning-surface text-warning-text' : 'bg-muted text-muted-foreground'}`}
      >
        <Icon aria-hidden size={18} strokeWidth={2} />
      </span>
      <p className="min-w-0 flex-1">
        <span className="font-semibold tabular-nums">{fmt.format(count)}</span> {children}
      </p>
      {urgent && (
        <Link
          href={href}
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          {action}
        </Link>
      )}
    </li>
  );
}

async function Welcome() {
  const { me } = await currentUser();
  return <p className="text-foreground">Welcome back, {me.user.fullName.split(' ')[0]}.</p>;
}

async function Today() {
  const result = await getDashboard();
  if (!result.ok)
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="Today's numbers could not be loaded"
          description={
            result.error.status === 404
              ? 'This server does not offer the overview yet.'
              : `${result.error.message} Reload the page to try again.`
          }
        />
      </Card>
    );
  const { today, drivers, alerts, revenueToday, thresholds } = result.data;
  const delivered = today.byStatus.DELIVERED ?? 0;
  const statuses = deliveryStatuses.filter((s) => (today.byStatus[s] ?? 0) > 0);
  return (
    <>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          icon={Package}
          title="Deliveries today"
          value={fmt.format(today.total)}
          testId="stat-today"
        >
          {fmt.format(delivered)} delivered so far
        </Stat>
        <Stat
          icon={Truck}
          title="Drivers online"
          value={`${fmt.format(drivers.online)} / ${fmt.format(drivers.total)}`}
          testId="stat-drivers"
        >
          <Link
            href="/drivers"
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            Manage drivers
          </Link>
        </Stat>
        <Stat
          icon={Hourglass}
          title="Waiting for a driver"
          value={fmt.format(today.byStatus.PENDING ?? 0)}
          testId="stat-pending"
        >
          created today and not yet assigned
        </Stat>
        <Stat
          icon={Wallet}
          title="Cash collected today"
          value={formatMoney(revenueToday.amount, revenueToday.currency)}
          testId="stat-revenue"
        >
          fees of delivered parcels
        </Stat>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Needs attention">
          <ul aria-label="Alerts" className="flex flex-col divide-y divide-border">
            <Alert icon={Clock} count={alerts.unassigned} href="/assign" action="Assign drivers">
              {alerts.unassigned === 1 ? 'delivery has' : 'deliveries have'} waited over{' '}
              {thresholds.unassignedMinutes} minutes for a driver
            </Alert>
            <Alert
              icon={Hourglass}
              count={alerts.delayed}
              href="/deliveries?status=IN_TRANSIT"
              action="See deliveries"
            >
              {alerts.delayed === 1 ? 'delivery is' : 'deliveries are'} still on the way after{' '}
              {thresholds.delayedMinutes / 60} hours
            </Alert>
            <Alert
              icon={PackageX}
              count={alerts.failedToday}
              href="/deliveries?status=FAILED"
              action="See failures"
            >
              {alerts.failedToday === 1 ? 'delivery' : 'deliveries'} failed today
            </Alert>
          </ul>
        </Card>
        <Card title="Today by status">
          {statuses.length === 0 ? (
            <p className="text-muted-foreground">
              No deliveries yet today.{' '}
              <Link
                href="/deliveries/new"
                className="font-semibold text-primary underline-offset-4 hover:underline"
              >
                Create one
              </Link>
            </p>
          ) : (
            <ul aria-label="Deliveries today by status" className="flex flex-col gap-3">
              {statuses.map((s) => (
                <li key={s} className="flex items-center justify-between gap-3">
                  <Link
                    href={`/deliveries?status=${s}`}
                    className="rounded-full underline-offset-4 hover:underline"
                    aria-label={`${statusLabels[s]}: ${today.byStatus[s]}`}
                  >
                    <StatusPill status={s} />
                  </Link>
                  <span className="font-semibold tabular-nums">
                    {fmt.format(today.byStatus[s]!)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

export default function OverviewPage() {
  return (
    <>
      <PageHeading title="Overview" description="Today's deliveries at a glance." />
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Welcome />
      </Suspense>
      <Suspense fallback={<p className="text-muted-foreground">Loading today’s numbers…</p>}>
        <Today />
      </Suspense>
    </>
  );
}
