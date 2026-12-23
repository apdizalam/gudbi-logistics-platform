import { Card, EmptyState } from '@gaarsi/ui';
import { CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { formatDateTime } from '../../../../lib/format';
import { getUser } from '../../../../lib/platform';
import { ROLE_LABELS } from '../../../../lib/roles';
import { currentAdmin } from '../../../../lib/session';
import { AccountBadge } from '../account-badge';
import { ManageUser } from './manage-user';

export const metadata = { title: 'User' };

const DONE: Record<string, string> = {
  deactivate: 'was deactivated and signed out everywhere.',
  reactivate: 'was reactivated. They can sign in again.',
  'end-sessions': 'was signed out everywhere. Their account is still active.',
};

async function Content({
  params,
  searchParams,
}: {
  params: PageProps<'/users/[id]'>['params'];
  searchParams: PageProps<'/users/[id]'>['searchParams'];
}) {
  const [{ id }, query, me] = await Promise.all([params, searchParams, currentAdmin()]);
  const found = await getUser(id);
  if (!found.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="This person could not be loaded"
          description={`${found.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const { user } = found;
  if (!user) notFound();
  const done = typeof query.done === 'string' ? DONE[query.done] : undefined;
  const rows: [string, string][] = [
    ['Phone', user.phone],
    ['Email', user.email ?? 'Not given'],
    ['Platform role', user.platformRole === 'NONE' ? 'None' : ROLE_LABELS[user.platformRole]!],
    ['Joined', formatDateTime(user.createdAt)],
    ['Last sign-in', user.lastSignInAt ? formatDateTime(user.lastSignInAt) : 'Never'],
  ];

  return (
    <>
      <div>
        <Link
          href="/users"
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          ← All users
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold text-foreground">{user.fullName}</h1>
          <AccountBadge user={user} />
        </div>
      </div>
      {done && (
        <p role="status" className="rounded-md bg-success-surface px-4 py-3 text-success-text">
          {user.fullName} {done}
        </p>
      )}
      {user.id === me.user.id ? (
        <Card title="Account">
          <p className="text-sm text-muted-foreground">
            This is your own account. Another Super Admin can deactivate it or end its sessions.
          </p>
        </Card>
      ) : (
        <ManageUser user={user} />
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Details">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
            {rows.map(([term, value]) => (
              <div key={term} className="contents">
                <dt className="text-sm text-muted-foreground">{term}</dt>
                <dd className="font-medium break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Companies">
          {user.memberships.length === 0 ? (
            <p className="text-muted-foreground">Not part of any company.</p>
          ) : (
            <ul aria-label="Company memberships" className="flex flex-col gap-3">
              {user.memberships.map((m) => (
                <li key={m.companyId}>
                  <Link
                    href={`/companies/${m.companyId}`}
                    className="font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    {m.companyName}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {ROLE_LABELS[m.role]}
                    {m.status === 'DISABLED' ? ' · deactivated by the company' : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

export default function UserPage({ params, searchParams }: PageProps<'/users/[id]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
