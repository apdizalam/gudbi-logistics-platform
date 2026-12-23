'use client';

import { Button, Card, Modal, Select } from '@gaarsi/ui';
import { Ban, RotateCcw, Save } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import { ROLE_OPTIONS } from '../../../../../lib/roles';
import type { StaffMember } from '../../../../../lib/settings';
import { changeStaffRole, setStaffStatus } from '../../actions';

export function RoleCard({ member }: { member: StaffMember }) {
  const [state, action, pending] = useActionState(changeStaffRole.bind(null, member.id), {});
  return (
    <Card title="Role">
      {/* After saving, the form shows the saved role (React resets it after the action). */}
      <form
        key={member.role}
        action={action}
        className="flex max-w-xl flex-col gap-5"
        aria-label="Change role"
      >
        {state.message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {state.message}
          </p>
        )}
        {state.saved && !pending && (
          <p role="status" className="rounded-md bg-success-surface px-4 py-3 text-success-text">
            Role saved. It applies the next time {member.fullName} opens a page.
          </p>
        )}
        <Select
          label="Role"
          name="role"
          options={ROLE_OPTIONS}
          defaultValue={member.role}
          hint="Staff handle deliveries and drivers. Company Admins can also change settings and accounts."
        />
        <div>
          <Button type="submit" icon={Save} loading={pending}>
            Save role
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Deactivate (with a confirmation) or reactivate the account. */
export function StaffStatusCard({ member }: { member: StaffMember }) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  const active = member.status === 'ACTIVE';
  const run = (status: 'ACTIVE' | 'DISABLED') =>
    start(async () => {
      const result = await setStaffStatus(member.id, status);
      // On success the action redirects to the list; only a failure comes back here.
      setMessage(result?.message);
      setConfirming(false);
    });

  return (
    <Card title={active ? 'Deactivate account' : 'Reactivate account'}>
      <div className="flex max-w-xl flex-col gap-4">
        {message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {message}
          </p>
        )}
        {active ? (
          <>
            <p className="text-sm text-muted-foreground">
              {member.fullName} is signed out at once and can no longer sign in. Their account and
              history are kept, and you can reactivate them later.
            </p>
            <div>
              <Button type="button" variant="danger" icon={Ban} onClick={() => setConfirming(true)}>
                Deactivate account
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {member.fullName} is deactivated. Reactivating lets them sign in again.
            </p>
            <div>
              <Button
                type="button"
                variant="secondary"
                icon={RotateCcw}
                loading={pending}
                onClick={() => run('ACTIVE')}
              >
                Reactivate account
              </Button>
            </div>
          </>
        )}
      </div>
      <Modal
        open={confirming}
        onClose={() => !pending && setConfirming(false)}
        title={`Deactivate ${member.fullName}?`}
        description="They are signed out of the dashboard straight away and cannot sign in until you reactivate them."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              icon={Ban}
              loading={pending}
              onClick={() => run('DISABLED')}
            >
              Deactivate
            </Button>
          </>
        }
      />
    </Card>
  );
}
