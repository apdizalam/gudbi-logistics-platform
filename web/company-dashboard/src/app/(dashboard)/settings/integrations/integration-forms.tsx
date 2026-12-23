'use client';

import { Button, Card, Modal, TextField } from '@gaarsi/ui';
import { Copy, KeyRound, Link2Off, Plus, Save, ShieldAlert, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { ApiKey, Webhook } from '../../../../lib/integrations';
import { createApiKey, removeWebhook, revokeApiKey, saveWebhook } from './actions';

const when = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Africa/Mogadishu',
});

/** A secret shown once: copy it now, it cannot be shown again. */
function OneTime({ label, value, testId }: { label: string; value: string; testId: string }) {
  const heading = useRef<HTMLParagraphElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-navy-surface p-4">
      <p ref={heading} tabIndex={-1} className="flex items-center gap-2 font-semibold outline-none">
        <ShieldAlert aria-hidden size={18} strokeWidth={2} />
        Copy the {label} now. GAARSI will not show it again.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <code data-testid={testId} className="font-mono text-sm break-all text-navy">
          {value}
        </code>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          icon={Copy}
          onClick={async () => {
            await navigator.clipboard?.writeText(value);
            setCopied(true);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

export function ApiKeys({ keys }: { keys: ApiKey[] }) {
  const [name, setName] = useState('');
  const [created, setCreated] = useState<{ key: string; name: string }>();
  const [message, setMessage] = useState<string>();
  const [revoking, setRevoking] = useState<ApiKey>();
  const [pending, start] = useTransition();
  const active = keys.filter((k) => !k.revokedAt);

  return (
    <Card title="API keys">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Your own systems (a shop website, an order app) use a key to create deliveries and read
          their status. Keep keys secret; revoke one at once if it leaks.
        </p>
        {message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {message}
          </p>
        )}
        {created && (
          <div role="status" className="flex flex-col gap-2">
            <p className="font-semibold text-success-text">Key “{created.name}” was created.</p>
            <OneTime label="API key" value={created.key} testId="new-api-key" />
          </div>
        )}
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await createApiKey(name);
              setMessage(r.message);
              if (r.key) {
                setCreated({ key: r.key, name: r.name ?? name });
                setName('');
              }
            });
          }}
        >
          <div className="min-w-56 flex-1">
            <TextField
              label="New key name"
              name="name"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              hint="Where it will be used, e.g. “Shop website”."
            />
          </div>
          <Button type="submit" icon={Plus} loading={pending}>
            Create key
          </Button>
        </form>
        {keys.length === 0 ? (
          <p className="text-muted-foreground">No keys yet.</p>
        ) : (
          <ul aria-label="API keys" className="flex flex-col divide-y divide-border">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-3 py-3">
                <KeyRound aria-hidden size={18} strokeWidth={2} className="text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {k.name}{' '}
                    <code className="font-mono text-sm font-normal text-muted-foreground">
                      gk_{k.prefix}_…
                    </code>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Created {when.format(new Date(k.createdAt))}
                    {k.createdBy && ` by ${k.createdBy.fullName}`} ·{' '}
                    {k.lastUsedAt
                      ? `last used ${when.format(new Date(k.lastUsedAt))}`
                      : 'never used'}
                  </p>
                </div>
                {k.revokedAt ? (
                  <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                    Revoked {when.format(new Date(k.revokedAt))}
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={Trash2}
                    onClick={() => setRevoking(k)}
                  >
                    Revoke<span className="sr-only"> {k.name}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{active.length} of 10 active keys.</p>
      </div>
      <Modal
        open={Boolean(revoking)}
        onClose={() => !pending && setRevoking(undefined)}
        title={`Revoke “${revoking?.name ?? ''}”?`}
        description="Systems using this key stop working straight away. This cannot be undone."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setRevoking(undefined)}
            >
              Keep key
            </Button>
            <Button
              type="button"
              variant="danger"
              icon={Trash2}
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = await revokeApiKey(revoking!.id);
                  setMessage(r.message);
                  setRevoking(undefined);
                })
              }
            >
              Revoke key
            </Button>
          </>
        }
      >
        <p>
          Key <code className="font-mono">gk_{revoking?.prefix}_…</code>
        </p>
      </Modal>
    </Card>
  );
}

export function WebhookForm({ webhook }: { webhook: Webhook }) {
  const [url, setUrl] = useState(webhook.url ?? '');
  const [secret, setSecret] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [removing, setRemoving] = useState(false);
  const [pending, start] = useTransition();

  if (!webhook.configured)
    return (
      <Card title="Webhook">
        <p className="text-muted-foreground">
          Webhooks are not switched on for this GAARSI server yet. Ask the GAARSI team to set them
          up.
        </p>
      </Card>
    );

  return (
    <Card title="Webhook">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          GAARSI sends every delivery change to this address, signed with a secret so your system
          can check it came from GAARSI. Failed sends are retried for about 8 hours.
        </p>
        {message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {message}
          </p>
        )}
        {secret && (
          <div role="status" className="flex flex-col gap-2">
            <p className="font-semibold text-success-text">The webhook was saved.</p>
            <OneTime label="signing secret" value={secret} testId="webhook-secret" />
          </div>
        )}
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await saveWebhook(url);
              setMessage(r.message);
              setSecret(r.secret);
            });
          }}
        >
          <div className="min-w-64 flex-1">
            <TextField
              label="Webhook address"
              name="url"
              type="url"
              value={url}
              maxLength={500}
              required
              placeholder="https://"
              onChange={(e) => setUrl(e.target.value)}
              hint={
                webhook.url
                  ? 'Saving again makes a new signing secret; update your system with it.'
                  : 'An https:// address on your system.'
              }
            />
          </div>
          <Button type="submit" icon={Save} loading={pending && !removing}>
            {webhook.url ? 'Save and new secret' : 'Save webhook'}
          </Button>
          {webhook.url && (
            <Button
              type="button"
              variant="secondary"
              icon={Link2Off}
              onClick={() => setRemoving(true)}
            >
              Remove
            </Button>
          )}
        </form>
      </div>
      <Modal
        open={removing}
        onClose={() => !pending && setRemoving(false)}
        title="Remove the webhook?"
        description="GAARSI stops sending delivery changes, and waiting sends are dropped."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setRemoving(false)}
            >
              Keep webhook
            </Button>
            <Button
              type="button"
              variant="danger"
              icon={Link2Off}
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = await removeWebhook();
                  setMessage(r.message);
                  setRemoving(false);
                  if (!r.message) {
                    setUrl('');
                    setSecret(undefined);
                  }
                })
              }
            >
              Remove webhook
            </Button>
          </>
        }
      >
        <p className="break-all">{webhook.url}</p>
      </Modal>
    </Card>
  );
}
