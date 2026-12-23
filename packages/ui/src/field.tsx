'use client';

import { useId, type ReactNode } from 'react';
import { cn } from './cn';

export interface FieldProps {
  label: string;
  /** Help shown under the control while there is no error. */
  hint?: string;
  /** An error message; marks the control invalid and replaces the hint. */
  error?: string;
  required?: boolean;
  className?: string;
  children: (control: {
    id: string;
    'aria-describedby'?: string;
    'aria-invalid'?: true;
    required?: boolean;
  }) => ReactNode;
}

/** Label, control, then hint or error, wired together for assistive technology. */
export function Field({ label, hint, error, required, className, children }: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
        {required && (
          <span aria-hidden className="ml-0.5 text-error-text">
            *
          </span>
        )}
      </label>
      {children({
        id,
        'aria-describedby': message ? messageId : undefined,
        'aria-invalid': error ? true : undefined,
        required,
      })}
      {message && (
        <p
          id={messageId}
          className={cn('text-sm', error ? 'text-error-text' : 'text-muted-foreground')}
        >
          {message}
        </p>
      )}
    </div>
  );
}

/** Classes shared by text inputs and selects. */
export const controlClasses = cn(
  'h-10 w-full rounded-md border border-border bg-surface px-3 text-base text-foreground',
  'placeholder:text-muted-foreground',
  'outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30',
  'aria-invalid:border-error-text aria-invalid:focus-visible:ring-error-text/30',
  'disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70',
);
