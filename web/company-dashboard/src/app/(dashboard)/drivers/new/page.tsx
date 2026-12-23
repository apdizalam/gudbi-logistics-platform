import { Card, EmptyState } from '@gaarsi/ui';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { VEHICLE_TYPES } from '../../../../lib/drivers';
import { currentUser } from '../../../../lib/session';
import { PageHeading } from '../../section-page';
import { linkButton } from '../../link-button';
import { CreateDriverForm } from './create-driver-form';

export const metadata = { title: 'Add driver' };

async function Content() {
  const { company } = await currentUser();
  if (company.role !== 'COMPANY_ADMIN') {
    return (
      <Card>
        <EmptyState
          icon={Lock}
          title="Only Company Admins can add drivers"
          description="Ask your Company Admin to add the driver."
          action={
            <Link href="/drivers" className={linkButton('secondary')}>
              Back to drivers
            </Link>
          }
        />
      </Card>
    );
  }
  return <CreateDriverForm vehicleTypes={VEHICLE_TYPES} />;
}

export default function NewDriverPage() {
  return (
    <>
      <PageHeading
        title="Add driver"
        description="The driver signs in to the GAARSI app with their phone number and a temporary password."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
