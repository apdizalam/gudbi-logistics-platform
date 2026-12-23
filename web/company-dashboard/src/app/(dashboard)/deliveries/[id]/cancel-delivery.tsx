'use client';

import { Button, Card, Modal, TextField } from '@gaarsi/ui';
import { CircleX } from 'lucide-react';
import { useState, useTransition } from 'react';
import { cancelDelivery } from '../actions';

/** Cancel before pickup, after a confirmation with an optional reason. */
export function CancelDelivery({ id, trackingCode }: { id: string; trackingCode: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();

  return (
    <Card title="Cancel delivery">
      <div className="flex flex-col gap-3">
        {message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {message}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          A delivery can be cancelled until the driver picks it up. The customer and driver are
          told.
        </p>
        <div>
          <Button type="button" variant="danger" icon={CircleX} onClick={() => setOpen(true)}>
            Cancel delivery
          </Button>
        </div>
      </div>
      <Modal
        open={open}
        onClose={() => !pending && setOpen(false)}
        title={`Cancel delivery ${trackingCode}?`}
        description="This cannot be undone."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Keep delivery
            </Button>
            <Button
              type="button"
              variant="danger"
              icon={CircleX}
              loading={pending}
              onClick={() =>
                start(async () => {
                  const result = await cancelDelivery(id, reason);
                  // On success the action redirects; only a failure comes back here.
                  setMessage(result?.message);
                  setOpen(false);
                })
              }
            >
              Cancel delivery
            </Button>
          </>
        }
      >
        <TextField
          label="Reason (optional)"
          name="reason"
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          hint="Shown in the delivery’s timeline."
        />
      </Modal>
    </Card>
  );
}
