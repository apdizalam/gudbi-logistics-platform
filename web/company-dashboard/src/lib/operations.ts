// Server only: the company's dashboard counts (FR-CMP-02), reports (FR-CMP-07) and audit log.
import type { DeliveryStatus } from '@gaarsi/ui';
import { backend, backendDownload } from './backend';

export interface Dashboard {
  today: { total: number; byStatus: Partial<Record<DeliveryStatus, number>> };
  drivers: { online: number; total: number };
  alerts: { unassigned: number; delayed: number; failedToday: number };
  revenueToday: { amount: string; currency: string };
  thresholds: { unassignedMinutes: number; delayedMinutes: number };
}

export interface Report {
  range: { from: string; to: string };
  totals: {
    deliveries: number;
    delivered: number;
    failed: number;
    cancelled: number;
    /** Percent of delivered among delivered + failed; null when none finished. */
    completionRate: number | null;
    revenue: { amount: string; currency: string };
  };
  perDay: { date: string; total: number; delivered: number; failed: number; cancelled: number }[];
  failureReasons: { reason: string; count: number }[];
  perDriver: {
    driverId: string;
    fullName: string;
    delivered: number;
    failed: number;
    total: number;
  }[];
}

export interface CompanyAuditEntry {
  id: string;
  action: string;
  createdAt: string;
  actorRole: string | null;
  actor: { id: string; fullName: string } | null;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
}

export const getDashboard = () => backend<Dashboard>('GET', '/company/dashboard');

export const getReport = (from: string, to: string) =>
  backend<Report>('GET', `/company/reports/summary?${new URLSearchParams({ from, to })}`);

export const downloadReport = (from: string, to: string) =>
  backendDownload(`/company/reports/summary?${new URLSearchParams({ from, to, format: 'csv' })}`);

export const getAuditLog = (filter: { action?: string; cursor?: string }) => {
  const query = new URLSearchParams();
  if (filter.action) query.set('action', filter.action);
  if (filter.cursor) query.set('cursor', filter.cursor);
  return backend<{
    data: CompanyAuditEntry[];
    nextCursor: string | null;
    actions: Record<string, string>;
  }>('GET', `/company/audit-logs${query.size ? `?${query}` : ''}`);
};

/** A local (Somaliland, UTC+3) date `daysAgo` days back, as YYYY-MM-DD. */
export function localDate(daysAgo = 0, now = Date.now()): string {
  return new Date(now + 3 * 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);
}
