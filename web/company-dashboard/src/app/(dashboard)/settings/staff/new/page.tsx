import { Card, EmptyState } from '@gaarsi/ui';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { currentUser } from '../../../../../lib/session';
import { linkButton } from '../../../link-button';
import { PageHeading } from '../../../section-page';
import { CreateStaffForm } from './create-staff-form';

export const metadata = { title: 'Add staff account' };

async function Content() {
  const { company } = await currentUser();
  if (company.role !== 'COMPANY_ADMIN') {
    return (
      <Card>
        <EmptyState
          icon={Lock}
          title="Only Company Admins can add staff accounts"
          description="Ask a Company Admin to add the account."
          action={
            <Link href="/deliveries" className={linkButton('secondary')}>
              Go to deliveries
            </Link>
          }
        />
      </Card>
    );
  }
  return <CreateStaffForm />;
}

export default function NewStaffPage() {
  return (
    <>
      <PageHeading
        title="Add staff account"
        description="They sign in to this dashboard with their phone number and a temporary password."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
