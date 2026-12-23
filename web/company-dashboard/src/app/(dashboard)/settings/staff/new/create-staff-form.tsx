'use client';

import { Button, Card, Select, TextField } from '@gaarsi/ui';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { ROLE_OPTIONS } from '../../../../../lib/roles';
import { createStaff } from '../../actions';
import { linkButton } from '../../../link-button';
import { TemporaryPassword } from '../../../temporary-password';

function Form({ onAnother }: { onAnother: () => void }) {
  const [state, action, pending] = useActionState(createStaff, {});
  if (state.created) {
    const { member, temporaryPassword, expiresAt } = state.created;
    return (
      <TemporaryPassword
        person={member}
        temporaryPassword={temporaryPassword}
        expiresAt={expiresAt}
        backHref="/settings/staff"
        backLabel="Back to staff accounts"
        anotherLabel="Add another account"
        onAnother={onAnother}
      />
    );
  }
  const v = state.values ?? {};
  const e = state.errors ?? {};
  return (
    <Card>
      {/* React resets a form after its action; a new key brings back what was typed. */}
      <form
        key={JSON.stringify(v)}
        action={action}
        noValidate
        className="flex max-w-xl flex-col gap-5"
        aria-label="Add staff account"
      >
        {state.message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {state.message}
          </p>
        )}
        <TextField
          label="Full name"
          name="fullName"
          autoComplete="off"
          required
          maxLength={120}
          defaultValue={v.fullName}
          error={e.fullName}
        />
        <TextField
          label="Phone number"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          required
          placeholder="+252634000000"
          hint="They sign in with this number. It cannot be changed later."
          defaultValue={v.phone}
          error={e.phone}
        />
        <Select
          label="Role"
          name="role"
          required
          options={ROLE_OPTIONS}
          defaultValue={v.role || 'COMPANY_STAFF'}
          hint="Staff handle deliveries and drivers. Company Admins can also change settings and accounts."
          error={e.role}
        />
        <Select
          label="Language"
          name="preferredLanguage"
          options={[
            { value: 'so', label: 'Somali' },
            { value: 'en', label: 'English' },
          ]}
          defaultValue={v.preferredLanguage || 'so'}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" icon={UserPlus} loading={pending}>
            Add account
          </Button>
          <Link href="/settings/staff" className={linkButton('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}

/**
 * "Add another account" starts a fresh form (and forgets the shown password). So does leaving
 * the page: Next keeps a left page hidden for the Back button, and the temporary password must
 * not stay in it.
 */
export function CreateStaffForm() {
  const [round, setRound] = useState(0);
  useEffect(() => () => setRound((n) => n + 1), []);
  return <Form key={round} onAnother={() => setRound((n) => n + 1)} />;
}
