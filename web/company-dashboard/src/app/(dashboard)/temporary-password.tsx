'use client';

import { Button, Card } from '@gaarsi/ui';
import { CircleCheck, Copy } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { linkButton } from './link-button';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' });

/**
 * Shown once after a Company Admin creates an account (a driver or a staff member): who was
 * added and the temporary password to hand over (FR-AUTH-03). The parent forgets it when the
 * admin moves on.
 */
export function TemporaryPassword({
  person,
  temporaryPassword,
  expiresAt,
  backHref,
  backLabel,
  anotherLabel,
  onAnother,
}: {
  person: { fullName: string; phone: string };
  temporaryPassword: string;
  expiresAt: string;
  backHref: string;
  backLabel: string;
  anotherLabel: string;
  onAnother: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => heading.current?.focus(), []);

  return (
    <Card>
      <div className="flex flex-col gap-4">
        <h2
          ref={heading}
          tabIndex={-1}
          className="flex items-center gap-2 font-display text-lg font-bold text-success-text outline-none"
        >
          <CircleCheck aria-hidden size={22} strokeWidth={2} />
          {person.fullName} was added
        </h2>
        <p>
          Give {person.fullName} this temporary password in person. They sign in with{' '}
          <span className="font-semibold tabular-nums">{person.phone}</span> and choose their own
          password straight away.
        </p>
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-navy-surface px-4 py-3">
          <span className="text-sm text-muted-foreground">Temporary password</span>
          <code
            data-testid="temporary-password"
            className="font-mono text-xl font-bold tracking-wider text-navy"
          >
            {temporaryPassword}
          </code>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={Copy}
            onClick={async () => {
              await navigator.clipboard?.writeText(temporaryPassword);
              setCopied(true);
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          It is shown only once and works until {dateFormat.format(new Date(expiresAt))}. GAARSI
          keeps only a secure hash of it.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={backHref} className={linkButton('primary')}>
            {backLabel}
          </Link>
          <Button type="button" variant="secondary" onClick={onAnother}>
            {anotherLabel}
          </Button>
        </div>
      </div>
    </Card>
  );
}
