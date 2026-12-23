import { Card, EmptyState } from '@gaarsi/ui';
import { CircleAlert } from 'lucide-react';
import { Suspense } from 'react';
import { getSettings, type CompanySettings } from '../../../lib/settings';
import { currentUser } from '../../../lib/session';
import { PageHeading } from '../section-page';
import { SettingsForms } from './settings-forms';
import { SettingsNav } from './settings-nav';

export const metadata = { title: 'Settings' };

/** Staff can see the settings but not change them (FR-CMP-10). */
function ReadOnly({ data }: { data: CompanySettings }) {
  const { company, settings } = data;
  const rows: [string, string][] = [
    ['Company name', company.name],
    ['Contact phone', company.contactPhone ?? 'Not set'],
    ['Contact email', company.contactEmail ?? 'Not set'],
    ['Base fee', `${settings.baseFee} ${settings.currency}`],
    ['Fee per km', `${settings.perKmFee} ${settings.currency}`],
    ['Deliveries a driver can carry at once', String(settings.maxConcurrentPerDriver)],
    ['Minutes a driver has to accept', String(settings.assignmentTimeoutMin)],
    ['Open pool', settings.openPoolEnabled ? 'On' : 'Off'],
  ];
  return (
    <Card title="Company settings">
      <dl className="grid max-w-xl gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-sm text-muted-foreground">{term}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-muted-foreground">Only Company Admins can change settings.</p>
    </Card>
  );
}

async function Content() {
  const [{ company }, result] = await Promise.all([currentUser(), getSettings()]);
  if (!result.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="Settings could not be loaded"
          description={`${result.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const isAdmin = company.role === 'COMPANY_ADMIN';
  return (
    <>
      {isAdmin && <SettingsNav current="/settings" />}
      {isAdmin ? <SettingsForms data={result.data} /> : <ReadOnly data={result.data} />}
    </>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeading
        title="Settings"
        description="Your company profile, pricing and dispatch rules, and who can sign in."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading settings…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
