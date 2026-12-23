'use server';

import { redirect } from 'next/navigation';
import { backend } from '../../../lib/backend';
import { currentAdmin } from '../../../lib/session';

/**
 * FR-ADM-05: deactivate, reactivate, or end every session of a person. Server Actions are
 * reachable without the page, so this checks the session itself (the backend checks again).
 */
export async function manageUser(
  id: string,
  action: 'deactivate' | 'reactivate' | 'end-sessions',
): Promise<{ message?: string }> {
  await currentAdmin();
  const result =
    action === 'end-sessions'
      ? await backend('POST', `/admin/users/${id}/revoke-sessions`, {})
      : await backend('PATCH', `/admin/users/${id}`, {
          status: action === 'deactivate' ? 'DISABLED' : 'ACTIVE',
        });
  if (!result.ok) return { message: result.error.message };
  redirect(`/users/${id}?done=${action}`);
}
