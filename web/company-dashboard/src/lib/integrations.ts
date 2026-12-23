// Server only: integration settings (FR-CMP-09): API keys, the webhook and its delivery log.
import { backend } from './backend';

export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdBy: { id: string; fullName: string } | null;
}

export interface Webhook {
  url: string | null;
  hasSecret: boolean;
  /** False when the server cannot store webhook secrets (no encryption key). */
  configured: boolean;
}

export interface WebhookAttempt {
  id: string;
  eventType: string;
  deliveryId: string | null;
  trackingCode: string | null;
  status: 'PENDING' | 'SENT' | 'FAILED';
  attempts: number;
  nextAttemptAt: string | null;
  lastResponseCode: number | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export const listApiKeys = () => backend<{ data: ApiKey[] }>('GET', '/company/api-keys');
export const getWebhook = () => backend<{ webhook: Webhook }>('GET', '/company/webhook');
export const getWebhookLog = () =>
  backend<{ data: WebhookAttempt[]; nextBefore: string | null }>('GET', '/company/webhooks/log');
