// Labels for company statuses and actions. Safe for client components (no server code).
import type { CompanyAction, CompanyStatus } from './companies';

export const STATUS_LABELS: Record<CompanyStatus, string> = {
  PENDING: 'Waiting for approval',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  REJECTED: 'Rejected',
};

/** What each action is called on its button and in the confirmation that follows it. */
export const ACTION_DONE: Record<CompanyAction, string> = {
  approve: 'approved. Its admin can sign in to the Company Dashboard now.',
  reject: 'rejected. The applicant sees your reason when they try to sign in.',
  suspend: 'suspended. Everyone in it has been signed out and cannot sign in.',
  activate: 'reactivated. Its people can sign in again.',
};

export const HISTORY_LABELS: Record<string, string> = {
  'company.registered': 'Applied',
  'company.approved': 'Approved',
  'company.rejected': 'Rejected',
  'company.suspended': 'Suspended',
  'company.activated': 'Reactivated',
};
