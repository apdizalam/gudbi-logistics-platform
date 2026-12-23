'use server';

import { refresh } from 'next/cache';
import { backend } from '../../../../lib/backend';
import type { ApiKey } from '../../../../lib/integrations';

export type KeyResult = { key?: string; name?: string; message?: string };
export type WebhookResult = { secret?: string; message?: string };

/** FR-INT-01: the key comes back once, here; GAARSI keeps only a hash. */
export async function createApiKey(name: string): Promise<KeyResult> {
  const clean = name.trim();
  if (clean.length < 2 || clean.length > 60)
    return { message: 'Give the key a name of 2 to 60 characters, e.g. "Shop website".' };
  const result = await backend<{ key: string; apiKey: ApiKey }>('POST', '/company/api-keys', {
    name: clean,
  });
  if (!result.ok) return { message: result.error.message };
  refresh();
  return { key: result.data.key, name: result.data.apiKey.name };
}

export async function revokeApiKey(id: string): Promise<{ message?: string }> {
  const result = await backend('DELETE', `/company/api-keys/${encodeURIComponent(id)}`);
  if (!result.ok)
    return {
      message: result.error.status === 404 ? 'That key was already revoked.' : result.error.message,
    };
  refresh();
  return {};
}

/** FR-INT-02: saving the URL makes a new signing secret, shown once. */
export async function saveWebhook(url: string): Promise<WebhookResult> {
  const result = await backend<{ webhook: { url: string; secret: string } }>(
    'PUT',
    '/company/webhook',
    { url: url.trim() },
  );
  if (!result.ok) {
    const detail =
      result.error.code === 'VALIDATION_ERROR'
        ? 'Enter an https:// address that GAARSI can reach.'
        : result.error.message;
    return { message: detail };
  }
  refresh();
  return { secret: result.data.webhook.secret };
}

export async function removeWebhook(): Promise<{ message?: string }> {
  const result = await backend('DELETE', '/company/webhook');
  if (!result.ok) return { message: result.error.message };
  refresh();
  return {};
}
