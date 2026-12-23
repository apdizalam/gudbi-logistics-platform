'use client';

import { Button, Card, Select, TextField } from '@gaarsi/ui';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { createDriver } from '../actions';
import { linkButton } from '../../link-button';
import { TemporaryPassword } from '../../temporary-password';

function Form({ vehicleTypes, onAnother }: { vehicleTypes: string[]; onAnother: () => void }) {
  const [state, action, pending] = useActionState(createDriver, {});
  if (state.created) {
    const { driver, temporaryPassword, expiresAt } = state.created;
    return (
      <TemporaryPassword
        person={driver}
        temporaryPassword={temporaryPassword}
        expiresAt={expiresAt}
        backHref="/drivers"
        backLabel="Back to drivers"
        anotherLabel="Add another driver"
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
        aria-label="Add driver"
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
          hint="The driver signs in with this number. It cannot be changed later."
          defaultValue={v.phone}
          error={e.phone}
        />
        <Select
          label="Vehicle"
          name="vehicleType"
          required
          placeholder="Choose a vehicle"
          options={vehicleTypes.map((t) => ({ value: t, label: t }))}
          defaultValue={v.vehicleType ?? ''}
          error={e.vehicleType}
        />
        <TextField
          label="Plate number (optional)"
          name="plateNumber"
          autoComplete="off"
          maxLength={20}
          defaultValue={v.plateNumber}
          error={e.plateNumber}
        />
        <Select
          label="App language"
          name="preferredLanguage"
          options={[
            { value: 'so', label: 'Somali' },
            { value: 'en', label: 'English' },
          ]}
          defaultValue={v.preferredLanguage || 'so'}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" icon={UserPlus} loading={pending}>
            Add driver
          </Button>
          <Link href="/drivers" className={linkButton('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}

/**
 * "Add another driver" starts a fresh form (and forgets the shown password). So does leaving the
 * page: Next keeps a left page hidden for the Back button, and the temporary password must not
 * stay in it.
 */
export function CreateDriverForm({ vehicleTypes }: { vehicleTypes: string[] }) {
  const [round, setRound] = useState(0);
  useEffect(() => () => setRound((n) => n + 1), []);
  return <Form key={round} vehicleTypes={vehicleTypes} onAnother={() => setRound((n) => n + 1)} />;
}
