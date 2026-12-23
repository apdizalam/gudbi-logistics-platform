'use client';

import { Button, Card, Modal } from '@gaarsi/ui';
import { Ban, LogOut, RotateCcw, type LucideIcon } from 'lucide-react';
import { useState, useTransition } from 'react';
import { manageUser } from '../actions';

type Action = 'deactivate' | 'reactivate' | 'end-sessions';

const CHOICES: Record<
  Action,
  {
    label: string;
    icon: LucideIcon;
    variant: 'primary' | 'secondary' | 'danger';
    title: (name: string) => string;
    description: string;
  }
> = {
  'end-sessions': {
    label: 'End all sessions',
    icon: LogOut,
    variant: 'secondary',
    title: (n) => `End all of ${n}’s sessions?`,
    description:
      'They are signed out on every phone and computer at once. Their account stays active, so they can sign in again with their password.',
  },
  deactivate: {
    label: 'Deactivate account',
    icon: Ban,
    variant: 'danger',
    title: (n) => `Deactivate ${n}?`,
    description:
      'They are signed out everywhere at once and cannot sign in until you reactivate them. A driver goes offline. Their history is kept.',
  },
  reactivate: {
    label: 'Reactivate account',
    icon: RotateCcw,
    variant: 'primary',
    title: (n) => `Reactivate ${n}?`,
    description: 'They can sign in again with their password.',
  },
};

export function ManageUser({
  user,
}: {
  user: { id: string; fullName: string; status: 'ACTIVE' | 'DISABLED'; activeSessions: number };
}) {
  const actions: Action[] =
    user.status === 'ACTIVE' ? ['end-sessions', 'deactivate'] : ['reactivate'];
  const [open, setOpen] = useState<Action | null>(null);
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  const choice = open ? CHOICES[open] : null;

  const confirm = (action: Action) =>
    start(async () => {
      // On success the action redirects; only a problem comes back here.
      const result = await manageUser(user.id, action);
      setMessage(result?.message);
      setOpen(null);
    });

  return (
    <Card title="Account">
      <div className="flex flex-col gap-4">
        {message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {message}
          </p>
        )}
        <p data-testid="active-sessions" className="text-sm text-muted-foreground">
          {user.activeSessions === 0
            ? 'Not signed in anywhere.'
            : `Signed in on ${user.activeSessions} ${user.activeSessions === 1 ? 'device' : 'devices'}.`}
        </p>
        <div className="flex flex-wrap gap-3">
          {actions.map((a) => (
            <Button
              key={a}
              type="button"
              variant={CHOICES[a].variant}
              icon={CHOICES[a].icon}
              disabled={a === 'end-sessions' && user.activeSessions === 0}
              onClick={() => {
                setMessage(undefined);
                setOpen(a);
              }}
            >
              {CHOICES[a].label}
            </Button>
          ))}
        </div>
      </div>
      <Modal
        open={open !== null}
        onClose={() => !pending && setOpen(null)}
        title={choice ? choice.title(user.fullName) : ''}
        description={choice?.description}
        footer={
          open &&
          choice && (
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => setOpen(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={choice.variant}
                icon={choice.icon}
                loading={pending}
                onClick={() => confirm(open)}
              >
                {choice.label}
              </Button>
            </>
          )
        }
      />
    </Card>
  );
}
