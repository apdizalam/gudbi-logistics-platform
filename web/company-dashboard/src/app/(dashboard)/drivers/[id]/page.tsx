import { Card, EmptyState } from '@gaarsi/ui';
import { CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { findDriver, VEHICLE_TYPES } from '../../../../lib/drivers';
import { currentUser } from '../../../../lib/session';
import { AccountBadge, AvailabilityBadge } from '../driver-badges';
import { DriverStatusCard, EditDriverForm } from './edit-driver';

export const metadata = { title: 'Driver' };

async function Content({ params }: { params: PageProps<'/drivers/[id]'>['params'] }) {
  const { id } = await params;
  const [{ company }, found] = await Promise.all([currentUser(), findDriver(id)]);
  if (!found.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="This driver could not be loaded"
          description={`${found.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const { driver } = found;
  if (!driver) notFound();
  const isAdmin = company.role === 'COMPANY_ADMIN';
  const vehicleTypes = VEHICLE_TYPES.includes(driver.vehicleType)
    ? VEHICLE_TYPES
    : [driver.vehicleType, ...VEHICLE_TYPES];

  return (
    <>
      <div>
        <Link
          href="/drivers"
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          ← All drivers
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold text-foreground">{driver.fullName}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums">{driver.phone}</span>
          <AvailabilityBadge driver={driver} />
          <AccountBadge driver={driver} />
        </div>
      </div>
      {isAdmin ? (
        <>
          <EditDriverForm driver={driver} vehicleTypes={vehicleTypes} />
          <DriverStatusCard driver={driver} />
        </>
      ) : (
        <Card title="Vehicle">
          <p>
            {driver.vehicleType} · {driver.plateNumber ?? 'No plate'}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Only Company Admins can change drivers.
          </p>
        </Card>
      )}
    </>
  );
}

export default function DriverPage({ params }: PageProps<'/drivers/[id]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading driver…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
