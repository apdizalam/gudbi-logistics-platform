'use client';

import type { InputHTMLAttributes } from 'react';
import { cn } from './cn';
import { Field, controlClasses } from './field';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
}

/** A labelled text input with optional hint and error message. */
export function TextField({ label, hint, error, required, className, ...input }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(control) => <input {...input} {...control} className={cn(controlClasses)} />}
    </Field>
  );
}
