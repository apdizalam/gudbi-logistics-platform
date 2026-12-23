import { Card, EmptyState } from '@gaarsi/ui';
import { Bot, Building2, CircleAlert, Package, Truck, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { getStats } from '../../lib/platform';
import { PageHeading } from './section-page';

export const metadata = { title: 'Overview' };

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

const fmt = new Intl.NumberFormat('en-US');

async function Stats() {
  const result = await getStats();
  if (!result.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="Statistics could not be loaded"
          description={`${result.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const { companies, customers, drivers, deliveriesPerDay, aiUsage } = result.stats;
  return (
    <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
      <Stat
        icon={Building2}
        title="Active companies"
        value={fmt.format(companies.ACTIVE)}
        testId="stat-companies"
      >
        {companies.PENDING > 0 ? (
          <Link
            href="/companies?status=PENDING"
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {companies.PENDING} {companies.PENDING === 1 ? 'application' : 'applications'} waiting
          </Link>
        ) : (
          'No applications waiting'
        )}
        {' · '}
        {companies.SUSPENDED} suspended
      </Stat>
      <Stat
        icon={Truck}
        title="Drivers online now"
        value={fmt.format(drivers.online)}
        testId="stat-drivers"
      >
        of {fmt.format(drivers.total)} drivers
      </Stat>
      <Stat icon={Users} title="Customers" value={fmt.format(customers)} testId="stat-customers" />
      <Stat
        icon={Package}
        title="Deliveries per day"
        value={deliveriesPerDay ? fmt.format(deliveriesPerDay.at(-1)?.count ?? 0) : '—'}
        testId="stat-deliveries"
      >
        {deliveriesPerDay ? 'Today' : 'Recorded once deliveries go live.'}
      </Stat>
      <Stat
        icon={Bot}
        title="AI requests today"
        value={aiUsage ? fmt.format(aiUsage.today) : '—'}
        testId="stat-ai"
      >
        {aiUsage ? null : 'Recorded once AI features go live.'}
      </Stat>
    </div>
  );
}

export default function OverviewPage() {
  return (
    <>
      <PageHeading title="Platform overview" description="GAARSI across every company." />
      <Suspense fallback={<p className="text-muted-foreground">Loading statistics…</p>}>
        <Stats />
      </Suspense>
    </>
  );
}
