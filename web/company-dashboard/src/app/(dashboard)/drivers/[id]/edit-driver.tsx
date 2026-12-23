'use client';

import { Button, Card, Modal, Select, TextField } from '@gaarsi/ui';
import { Ban, RotateCcw, Save } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import type { Driver } from '../../../../lib/drivers';
import { setDriverStatus, updateDriver } from '../actions';

export function EditDriverForm({
  driver,
  vehicleTypes,
}: {
  driver: Driver;
  vehicleTypes: string[];
}) {
  const [state, action, pending] = useActionState(updateDriver.bind(null, driver.id), {});
  const e = state.errors ?? {};
  return (
    <Card title="Details">
      {/* After saving, the form shows the saved values (React resets it after the action). */}
      <form
        key={`${driver.fullName}|${driver.vehicleType}|${driver.plateNumber}`}
        action={action}
        noValidate
        className="flex max-w-xl flex-col gap-5"
        aria-label="Driver details"
      >
        {state.message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {state.message}
          </p>
        )}
        {state.saved && !pending && (
          <p role="status" className="rounded-md bg-success-surface px-4 py-3 text-success-text">
            Changes saved.
          </p>
        )}
        <TextField
          label="Full name"
          name="fullName"
          required
          maxLength={120}
          defaultValue={driver.fullName}
          error={e.fullName}
        />
        <Select
          label="Vehicle"
          name="vehicleType"
          required
          options={vehicleTypes.map((t) => ({ value: t, label: t }))}
          defaultValue={driver.vehicleType}
          error={e.vehicleType}
        />
        <TextField
          label="Plate number (optional)"
          name="plateNumber"
          maxLength={20}
          defaultValue={driver.plateNumber ?? ''}
          error={e.plateNumber}
        />
        <p className="text-sm text-muted-foreground">
          The phone number is the driver’s sign-in and cannot be changed.
        </p>
        <div>
          <Button type="submit" icon={Save} loading={pending}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Deactivate (with a confirmation) or reactivate the driver. */
export function DriverStatusCard({ driver }: { driver: Driver }) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  const active = driver.membershipStatus === 'ACTIVE';
  const run = (status: 'ACTIVE' | 'DISABLED') =>
    start(async () => {
      const result = await setDriverStatus(driver.id, status);
      // On success the action redirects to the list; only a failure comes back here.
      setMessage(result?.message);
      setConfirming(false);
    });

  return (
    <Card title={active ? 'Deactivate driver' : 'Reactivate driver'}>
      <div className="flex max-w-xl flex-col gap-4">
        {message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {message}
          </p>
        )}
        {active ? (
          <>
            <p className="text-sm text-muted-foreground">
              {driver.fullName} is signed out at once and can no longer sign in to take deliveries.
              Their account and delivery history are kept, and you can reactivate them later.
            </p>
            <div>
              <Button type="button" variant="danger" icon={Ban} onClick={() => setConfirming(true)}>
                Deactivate driver
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {driver.fullName} is deactivated. Reactivating lets them sign in and go online again.
            </p>
            <div>
              <Button
                type="button"
                variant="secondary"
                icon={RotateCcw}
                loading={pending}
                onClick={() => run('ACTIVE')}
              >
                Reactivate driver
              </Button>
            </div>
          </>
        )}
      </div>
      <Modal
        open={confirming}
        onClose={() => !pending && setConfirming(false)}
        title={`Deactivate ${driver.fullName}?`}
        description="They are signed out of the GAARSI app straight away and cannot take deliveries until you reactivate them."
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
