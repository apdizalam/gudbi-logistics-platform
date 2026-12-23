'use client';

import { Button, Card, Modal, TextField } from '@gaarsi/ui';
import { Ban, CircleCheck, CircleX, RotateCcw, type LucideIcon } from 'lucide-react';
import { useState, useTransition } from 'react';
import type { CompanyAction, CompanyStatus } from '../../../../lib/companies';
import { changeCompanyStatus } from '../actions';

interface Choice {
  action: CompanyAction;
  label: string;
  icon: LucideIcon;
  variant: 'primary' | 'secondary' | 'danger';
  /** The confirmation: what happens, and whether a reason is needed. */
  title: (name: string) => string;
  description: string;
  reason?: { label: string; hint: string };
}

const CHOICES: Record<CompanyStatus, Choice[]> = {
  PENDING: [
    {
      action: 'approve',
      label: 'Approve',
      icon: CircleCheck,
      variant: 'primary',
      title: (n) => `Approve ${n}?`,
      description:
        'The company becomes active. Its admin can sign in to the Company Dashboard, add drivers and take deliveries.',
    },
    {
      action: 'reject',
      label: 'Reject',
      icon: CircleX,
      variant: 'danger',
      title: (n) => `Reject ${n}?`,
      description: 'The application is closed. The applicant cannot sign in.',
      reason: {
        label: 'Reason',
        hint: 'The applicant sees this when they try to sign in. Be clear and polite.',
      },
    },
  ],
  ACTIVE: [
    {
      action: 'suspend',
      label: 'Suspend company',
      icon: Ban,
      variant: 'danger',
      title: (n) => `Suspend ${n}?`,
      description:
        'Everyone in the company (admins, staff and drivers) is signed out at once and cannot sign in until you reactivate it. Its drivers go offline.',
      reason: {
        label: 'Reason',
        hint: 'The company sees this when they try to sign in.',
      },
    },
  ],
  SUSPENDED: [
    {
      action: 'activate',
      label: 'Reactivate company',
      icon: RotateCcw,
      variant: 'primary',
      title: (n) => `Reactivate ${n}?`,
      description:
        'Its people can sign in again. Drivers go online themselves when they are ready.',
    },
  ],
  REJECTED: [],
};

export function CompanyActions({
  company,
}: {
  company: { id: string; name: string; status: CompanyStatus };
}) {
  const choices = CHOICES[company.status];
  const [open, setOpen] = useState<Choice | null>(null);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ message?: string; reasonError?: string }>({});
  const [pending, start] = useTransition();

  if (choices.length === 0) {
    return (
      <Card title="Decision">
        <p className="text-sm text-muted-foreground">
          This application was rejected. There is nothing more to decide.
        </p>
      </Card>
    );
  }

  const close = () => {
    if (pending) return;
    setOpen(null);
    setReason('');
    setErrors({});
  };
  const confirm = (choice: Choice) =>
    start(async () => {
      // On success the action redirects; only problems come back here.
      const result = await changeCompanyStatus(company.id, choice.action, reason);
      setErrors(result ?? {});
      if (result?.message) setOpen(null);
    });

  return (
    <Card title={company.status === 'PENDING' ? 'Decision' : 'Status'}>
      <div className="flex flex-col gap-4">
        {errors.message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {errors.message}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          {choices.map((choice) => (
            <Button
              key={choice.action}
              type="button"
              variant={choice.variant}
              icon={choice.icon}
              onClick={() => {
                setErrors({});
                setOpen(choice);
              }}
            >
              {choice.label}
            </Button>
          ))}
        </div>
      </div>
      <Modal
        open={open !== null}
        onClose={close}
        title={open ? open.title(company.name) : ''}
        description={open?.description}
        footer={
          open && (
            <>
              <Button type="button" variant="secondary" disabled={pending} onClick={close}>
                Cancel
              </Button>
              <Button
                type="button"
                variant={open.variant}
                icon={open.icon}
                loading={pending}
                onClick={() => confirm(open)}
              >
                {open.label}
              </Button>
            </>
          )
        }
      >
        {open?.reason && (
          <TextField
            label={open.reason.label}
            name="reason"
            required
            maxLength={500}
            hint={open.reason.hint}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={errors.reasonError}
          />
        )}
      </Modal>
    </Card>
  );
}
