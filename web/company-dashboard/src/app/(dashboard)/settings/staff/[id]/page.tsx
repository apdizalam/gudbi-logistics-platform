import { Card, EmptyState } from '@gaarsi/ui';
import { CircleAlert, Lock } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { findStaff } from '../../../../../lib/settings';
import { currentUser } from '../../../../../lib/session';
import { RoleBadge, StaffAccountBadge } from '../staff-badges';
import { RoleCard, StaffStatusCard } from './manage-staff';

export const metadata = { title: 'Staff account' };

async function Content({ params }: { params: PageProps<'/settings/staff/[id]'>['params'] }) {
  const { company } = await currentUser();
  if (company.role !== 'COMPANY_ADMIN') {
    return (
      <Card>
        <EmptyState
          icon={Lock}
          title="Only Company Admins manage staff accounts"
          description="Ask a Company Admin if someone needs a different role."
        />
      </Card>
    );
  }
  const { id } = await params;
  const found = await findStaff(id);
  if (!found.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="This account could not be loaded"
          description={`${found.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const { member } = found;
  if (!member) notFound();

  return (
    <>
      <div>
        <Link
          href="/settings/staff"
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          ← All staff accounts
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold text-foreground">{member.fullName}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums">{member.phone}</span>
          <RoleBadge member={member} />
          <StaffAccountBadge member={member} />
        </div>
      </div>
      {member.isYou ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            This is your own account. Another Company Admin can change your role or deactivate you,
            so your company always keeps an admin.
          </p>
        </Card>
      ) : (
        <>
          <RoleCard member={member} />
          <StaffStatusCard member={member} />
        </>
      )}
    </>
  );
}

export default function StaffMemberPage({ params }: PageProps<'/settings/staff/[id]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading account…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
