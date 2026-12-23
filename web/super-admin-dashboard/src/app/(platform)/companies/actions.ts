'use server';

import { redirect } from 'next/navigation';
import { backend } from '../../../lib/backend';
import type { CompanyAction } from '../../../lib/companies';
import { currentAdmin } from '../../../lib/session';

/**
 * FR-ADM-03/04: approve, reject, suspend or reactivate a company. Server Actions are reachable
 * without the page, so this checks the session itself (and the backend checks it again).
 */
export async function changeCompanyStatus(
  id: string,
  action: CompanyAction,
  reason: string,
): Promise<{ message?: string; reasonError?: string }> {
  await currentAdmin();
  const needsReason = action === 'reject' || action === 'suspend';
  const trimmed = reason.trim();
  if (needsReason && trimmed.length < 3)
    return { reasonError: 'Give a reason (at least 3 characters). The company is shown it.' };
  if (trimmed.length > 500) return { reasonError: 'Use at most 500 characters.' };
  const result = await backend(
    'POST',
    `/admin/companies/${id}/${action}`,
    needsReason ? { reason: trimmed } : {},
  );
  if (!result.ok) {
    if (result.error.code === 'INVALID_TRANSITION')
      return {
        message:
          'This company’s status has changed since the page was loaded. Reload the page to see it.',
      };
    return { message: result.error.message };
  }
  redirect(`/companies/${id}?done=${action}`);
}
