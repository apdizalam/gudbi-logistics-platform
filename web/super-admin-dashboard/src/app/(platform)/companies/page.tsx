import {
  Button,
  Card,
  DataTable,
  EmptyState,
  TextField,
  cn,
  focusRing,
  type Column,
} from '@gaarsi/ui';
import { Building2, CircleAlert, Search } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { listCompanies, type CompanyListItem, type CompanyStatus } from '../../../lib/companies';
import { formatDate } from '../../../lib/format';
import { linkButton } from '../link-button';
import { PageHeading } from '../section-page';
import { CompanyStatusBadge } from './status-badge';

export const metadata = { title: 'Companies' };

/** The views: applications first, as they are what needs a decision. */
const VIEWS: { status: CompanyStatus | 'ALL'; label: string }[] = [
  { status: 'PENDING', label: 'Applications' },
  { status: 'ACTIVE', label: 'Active' },
  { status: 'SUSPENDED', label: 'Suspended' },
  { status: 'REJECTED', label: 'Rejected' },
  { status: 'ALL', label: 'All' },
];

const columns: Column<CompanyListItem>[] = [
  {
    key: 'company',
    header: 'Company',
    cell: (c) => (
      <div>
        <Link
          href={`/companies/${c.id}`}
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {c.name}
        </Link>
        <p className="text-muted-foreground">{c.contactPhone ?? c.slug}</p>
      </div>
    ),
  },
  { key: 'status', header: 'Status', cell: (c) => <CompanyStatusBadge status={c.status} /> },
  {
    key: 'admin',
    header: 'Company Admin',
    cell: (c) =>
      c.admin ? (
        <div>
          <p>{c.admin.fullName}</p>
          <p className="text-muted-foreground tabular-nums">{c.admin.phone}</p>
        </div>
      ) : (
        <span className="text-muted-foreground">None</span>
      ),
  },
  {
    key: 'people',
    header: 'People',
    cell: (c) => (
      <span className="whitespace-nowrap">
        {c.drivers} {c.drivers === 1 ? 'driver' : 'drivers'} · {c.staff} staff
      </span>
    ),
  },
  { key: 'applied', header: 'Applied', cell: (c) => formatDate(c.createdAt) },
  {
    key: 'actions',
    header: 'Actions',
    hideHeader: true,
    numeric: true,
    cell: (c) => (
      <Link href={`/companies/${c.id}`} className={linkButton('ghost')}>
        {c.status === 'PENDING' ? 'Review' : 'View'}
        <span className="sr-only"> {c.name}</span>
      </Link>
    ),
  },
];

const viewOf = (raw: unknown): CompanyStatus | 'ALL' =>
  VIEWS.some((v) => v.status === raw) ? (raw as CompanyStatus | 'ALL') : 'ALL';

async function Companies({
  searchParams,
}: {
  searchParams: PageProps<'/companies'>['searchParams'];
}) {
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : '';
  const view = viewOf(params.status);
  const list = await listCompanies(q || undefined);
  if (!list.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="Companies could not be loaded"
          description={`${list.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const count = (s: CompanyStatus | 'ALL') =>
    s === 'ALL' ? list.companies.length : list.companies.filter((c) => c.status === s).length;
  const shown = view === 'ALL' ? list.companies : list.companies.filter((c) => c.status === view);
  const href = (s: CompanyStatus | 'ALL', search = q) => {
    const p = new URLSearchParams();
    if (s !== 'ALL') p.set('status', s);
    if (search) p.set('q', search);
    const qs = p.toString();
    return qs ? `/companies?${qs}` : '/companies';
  };

  return (
    <>
      <form role="search" aria-label="Search companies" className="flex flex-wrap items-end gap-3">
        {view !== 'ALL' && <input type="hidden" name="status" value={view} />}
        <TextField
          label="Search"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Company, phone or admin"
          className="w-full max-w-sm"
        />
        <Button type="submit" variant="secondary" icon={Search}>
          Search
        </Button>
        {q && (
          <Link href={href(view, '')} className={linkButton('ghost')}>
            Clear search
          </Link>
        )}
      </form>
      <nav aria-label="Company status" className="border-b border-border">
        <ul className="-mb-px flex flex-wrap gap-x-6">
          {VIEWS.map(({ status, label }) => (
            <li key={status}>
              <Link
                href={href(status)}
                aria-current={status === view ? 'page' : undefined}
                className={cn(
                  'inline-block rounded-sm border-b-2 px-1 py-2 text-sm font-semibold',
                  status === view
                    ? 'border-orange text-navy'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                  focusRing,
                )}
              >
                {label} <span className="tabular-nums">({count(status)})</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {shown.length === 0 ? (
        <Card>
          <EmptyState
            icon={Building2}
            title={
              q
                ? 'No companies match this search'
                : view === 'PENDING'
                  ? 'No applications waiting'
                  : 'No companies here'
            }
            description={
              view === 'PENDING' && !q
                ? 'New company applications appear here for you to approve or reject.'
                : 'Try another view or search.'
            }
          />
        </Card>
      ) : (
        <DataTable
          caption="Companies"
          hideCaption
          columns={columns}
          rows={shown}
          rowKey={(c) => c.id}
        />
      )}
    </>
  );
}

export default function CompaniesPage({ searchParams }: PageProps<'/companies'>) {
  return (
    <>
      <PageHeading
        title="Companies"
        description="Every delivery company on GAARSI. Applications wait here for your decision."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading companies…</p>}>
        <Companies searchParams={searchParams} />
      </Suspense>
    </>
  );
}
