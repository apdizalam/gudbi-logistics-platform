import { Button, Card, DataTable, EmptyState, Select, TextField, type Column } from '@gaarsi/ui';
import { CircleAlert, Search, Users } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { formatDateTime } from '../../../lib/format';
import { listUsers, type PlatformUser } from '../../../lib/platform';
import { ROLE_LABELS, rolesOf } from '../../../lib/roles';
import { linkButton } from '../link-button';
import { PageHeading } from '../section-page';
import { AccountBadge } from './account-badge';

export const metadata = { title: 'Users' };

const ROLES = ['CUSTOMER', 'DRIVER', 'COMPANY_STAFF', 'COMPANY_ADMIN', 'SUPER_ADMIN'];
const STATUSES = { ACTIVE: 'Active', DISABLED: 'Deactivated' } as const;

const columns: Column<PlatformUser>[] = [
  {
    key: 'person',
    header: 'Person',
    cell: (u) => (
      <div>
        <Link
          href={`/users/${u.id}`}
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {u.fullName}
        </Link>
        <p className="text-muted-foreground tabular-nums">{u.phone}</p>
      </div>
    ),
  },
  {
    key: 'roles',
    header: 'Roles',
    cell: (u) => (
      <ul>
        {rolesOf(u).map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    ),
  },
  { key: 'account', header: 'Account', cell: (u) => <AccountBadge user={u} /> },
  {
    key: 'signin',
    header: 'Last sign-in',
    cell: (u) => (u.lastSignInAt ? formatDateTime(u.lastSignInAt) : 'Never'),
  },
  {
    key: 'actions',
    header: 'Actions',
    hideHeader: true,
    numeric: true,
    cell: (u) => (
      <Link href={`/users/${u.id}`} className={linkButton('ghost')}>
        Manage<span className="sr-only"> {u.fullName}</span>
      </Link>
    ),
  },
];

const pick = <T extends string>(raw: unknown, allowed: readonly T[]): T | undefined =>
  allowed.includes(raw as T) ? (raw as T) : undefined;

async function UserList({ searchParams }: { searchParams: PageProps<'/users'>['searchParams'] }) {
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : '';
  const role = pick(params.role, ROLES);
  const status = pick(params.status, Object.keys(STATUSES) as (keyof typeof STATUSES)[]);
  const list = await listUsers({ q: q || undefined, role, status });
  const filtered = Boolean(q || role || status);

  return (
    <>
      <form
        role="search"
        aria-label="Search users"
        className="flex flex-wrap items-end gap-3"
        key={`${q}|${role}|${status}`}
      >
        <TextField
          label="Search"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Name, phone or email"
          className="w-full max-w-xs"
        />
        <Select
          label="Role"
          name="role"
          options={[
            { value: '', label: 'All roles' },
            ...ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r]! })),
          ]}
          defaultValue={role ?? ''}
        />
        <Select
          label="Account"
          name="status"
          options={[
            { value: '', label: 'All accounts' },
            ...Object.entries(STATUSES).map(([value, label]) => ({ value, label })),
          ]}
          defaultValue={status ?? ''}
        />
        <Button type="submit" variant="secondary" icon={Search}>
          Search
        </Button>
        {filtered && (
          <Link href="/users" className={linkButton('ghost')}>
            Clear filters
          </Link>
        )}
      </form>
      {!list.ok ? (
        <Card>
          <EmptyState
            icon={CircleAlert}
            title="Users could not be loaded"
            description={`${list.error.message} Reload the page to try again.`}
          />
        </Card>
      ) : list.users.length === 0 ? (
        <Card>
          <EmptyState
            icon={Users}
            title={filtered ? 'Nobody matches these filters' : 'No users yet'}
            description="Try another name, phone number or role."
          />
        </Card>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            {list.users.length === 200
              ? 'Showing the newest 200. Search to narrow the list.'
              : `${list.users.length} ${list.users.length === 1 ? 'person' : 'people'}.`}
          </p>
          <DataTable
            caption="Users"
            hideCaption
            columns={columns}
            rows={list.users}
            rowKey={(u) => u.id}
          />
        </>
      )}
    </>
  );
}

export default function UsersPage({ searchParams }: PageProps<'/users'>) {
  return (
    <>
      <PageHeading
        title="Users"
        description="Everyone with a GAARSI account: customers, company people and Super Admins."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading users…</p>}>
        <UserList searchParams={searchParams} />
      </Suspense>
    </>
  );
}
