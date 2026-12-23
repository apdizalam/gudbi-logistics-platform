import { Card, DataTable, EmptyState, type Column } from '@gaarsi/ui';
import { CircleAlert, Lock } from 'lucide-react';
import { Suspense } from 'react';
import { formatDateTime } from '../../../../lib/format';
import {
  getWebhook,
  getWebhookLog,
  listApiKeys,
  type WebhookAttempt,
} from '../../../../lib/integrations';
import { currentUser } from '../../../../lib/session';
import { PageHeading } from '../../section-page';
import { SettingsNav } from '../settings-nav';
import { ApiKeys, WebhookForm } from './integration-forms';

export const metadata = { title: 'Integrations' };

const STATUS: Record<WebhookAttempt['status'], { label: string; className: string }> = {
  SENT: { label: 'Sent', className: 'bg-success-surface text-success-text' },
  PENDING: { label: 'Retrying', className: 'bg-warning-surface text-warning-text' },
  FAILED: { label: 'Failed', className: 'bg-error-surface text-error-text' },
};

const logColumns: Column<WebhookAttempt>[] = [
  { key: 'when', header: 'When', cell: (w) => formatDateTime(w.createdAt) },
  {
    key: 'event',
    header: 'Event',
    cell: (w) => (
      <span>
        <code className="font-mono text-sm">{w.eventType}</code>
        {w.trackingCode && (
          <span className="block font-mono text-xs text-muted-foreground">{w.trackingCode}</span>
        )}
      </span>
    ),
  },
  {
    key: 'status',
    header: 'Result',
    cell: (w) => (
      <span
        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[w.status].className}`}
      >
        {STATUS[w.status].label}
      </span>
    ),
  },
  {
    key: 'detail',
    header: 'Detail',
    cell: (w) => (
      <span className="text-sm">
        {w.attempts} {w.attempts === 1 ? 'attempt' : 'attempts'}
        {w.lastError && <span className="block text-muted-foreground">{w.lastError}</span>}
        {w.nextAttemptAt && (
          <span className="block text-muted-foreground">
            next try {formatDateTime(w.nextAttemptAt)}
          </span>
        )}
      </span>
    ),
  },
];

async function Content() {
  const { company } = await currentUser();
  if (company.role !== 'COMPANY_ADMIN')
    return (
      <Card>
        <EmptyState
          icon={Lock}
          title="Only Company Admins manage integrations"
          description="Ask your Company Admin if you need an API key or a webhook."
        />
      </Card>
    );
  const [keys, webhook, log] = await Promise.all([listApiKeys(), getWebhook(), getWebhookLog()]);
  const failed = [keys, webhook, log].find((r) => !r.ok);
  if (failed && !failed.ok)
    return (
      <>
        <SettingsNav current="/settings/integrations" />
        <Card>
          <EmptyState
            icon={CircleAlert}
            title="Integrations could not be loaded"
            description={`${failed.error.message} Reload the page to try again.`}
          />
        </Card>
      </>
    );
  return (
    <>
      <SettingsNav current="/settings/integrations" />
      <div className="grid gap-6 xl:grid-cols-2">
        <ApiKeys keys={keys.ok ? keys.data.data : []} />
        <WebhookForm
          webhook={
            webhook.ok ? webhook.data.webhook : { url: null, hasSecret: false, configured: false }
          }
        />
      </div>
      <Card title="Recent webhook sends">
        {log.ok && log.data.data.length > 0 ? (
          <DataTable
            caption="Recent webhook sends"
            hideCaption
            columns={logColumns}
            rows={log.data.data}
            rowKey={(w) => w.id}
          />
        ) : (
          <p className="text-muted-foreground">Nothing sent yet.</p>
        )}
      </Card>
    </>
  );
}

export default function IntegrationsPage() {
  return (
    <>
      <PageHeading
        title="Integrations"
        description="Connect your own systems: API keys to create deliveries, and a webhook for updates."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading integrations…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
