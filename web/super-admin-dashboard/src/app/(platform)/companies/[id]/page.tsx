import { Card, EmptyState } from '@gaarsi/ui';
import { CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getCompany, type CompanyAction, type CompanyDetail } from '../../../../lib/companies';
import { ACTION_DONE, HISTORY_LABELS } from '../../../../lib/company-status';
import { formatDateTime } from '../../../../lib/format';
import { CompanyStatusBadge } from '../status-badge';
import { CompanyActions } from './company-actions';

export const metadata = { title: 'Company' };

function Details({ company }: { company: CompanyDetail }) {
  const rows: [string, string][] = [
    ['Contact phone', company.contactPhone ?? 'Not given'],
    ['Contact email', company.contactEmail ?? 'Not given'],
    ['Web address name', company.slug],
    ['Applied', formatDateTime(company.createdAt)],
  ];
  if (company.approvedAt)
    rows.push([
      'Approved',
      `${formatDateTime(company.approvedAt)}${company.approvedBy ? ` by ${company.approvedBy.fullName}` : ''}`,
    ]);
  return (
    <Card title="Company">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-sm text-muted-foreground">{term}</dt>
            <dd className="font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function People({ company }: { company: CompanyDetail }) {
  const { admins, staff, drivers } = company.members;
  return (
    <Card title="People">
      <div className="flex flex-col gap-3">
        {company.admin ? (
          <p>
            <span className="text-sm text-muted-foreground">
              {company.status === 'PENDING' || company.status === 'REJECTED'
                ? 'Applicant'
                : 'Company Admin'}
            </span>
            <br />
            <span className="font-semibold">{company.admin.fullName}</span>{' '}
            <span className="tabular-nums text-muted-foreground">{company.admin.phone}</span>
          </p>
        ) : (
          <p className="text-muted-foreground">No Company Admin.</p>
        )}
        <p data-testid="member-counts">
          {admins} {admins === 1 ? 'admin' : 'admins'} · {staff} staff · {drivers}{' '}
          {drivers === 1 ? 'driver' : 'drivers'}
        </p>
      </div>
    </Card>
  );
}

function History({ company }: { company: CompanyDetail }) {
  return (
    <Card title="History">
      {company.history.length === 0 ? (
        <p className="text-muted-foreground">Nothing recorded yet.</p>
      ) : (
        <ol aria-label="Status history" className="flex flex-col gap-3">
          {company.history.map((h, i) => (
            <li key={`${h.at}-${i}`} className="border-l-2 border-border pl-3">
              <p>
                <span className="font-semibold">{HISTORY_LABELS[h.action] ?? h.action}</span>{' '}
                <span className="text-sm text-muted-foreground">{formatDateTime(h.at)}</span>
              </p>
              {h.actor && (
                <p className="text-sm text-muted-foreground">
                  by {h.actor.fullName}
                  {h.actor.role === 'SUPER_ADMIN' ? ' (Super Admin)' : ''}
                </p>
              )}
              {h.reason && <p className="text-sm">“{h.reason}”</p>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: PageProps<'/companies/[id]'>['params'];
  searchParams: PageProps<'/companies/[id]'>['searchParams'];
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const found = await getCompany(id);
  if (!found.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="This company could not be loaded"
          description={`${found.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const { company } = found;
  if (!company) notFound();
  const done = typeof query.done === 'string' && query.done in ACTION_DONE ? query.done : null;

  return (
    <>
      <div>
        <Link
          href="/companies"
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          ← All companies
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold text-foreground">{company.name}</h1>
          <CompanyStatusBadge status={company.status} />
        </div>
      </div>
      {done && (
        <p role="status" className="rounded-md bg-success-surface px-4 py-3 text-success-text">
          {company.name} was {ACTION_DONE[done as CompanyAction]}
        </p>
      )}
      {company.statusReason && (
        <p className="rounded-md bg-muted px-4 py-3">
          <span className="font-semibold">
            {company.status === 'REJECTED' ? 'Reason for rejection: ' : 'Reason for suspension: '}
          </span>
          {company.statusReason}
        </p>
      )}
      <CompanyActions company={company} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <Details company={company} />
          <People company={company} />
        </div>
        <History company={company} />
      </div>
    </>
  );
}

export default function CompanyPage({ params, searchParams }: PageProps<'/companies/[id]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading company…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
