import { LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn, focusRing } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const variants: Record<ButtonVariant, string> = {
  // Orange is for the main action; its words are navy (6.24:1), never white (2.36:1).
  primary: 'bg-accent text-accent-foreground hover:brightness-95 active:brightness-90',
  secondary: 'border border-primary bg-surface text-primary hover:bg-navy-surface',
  ghost: 'bg-transparent text-primary hover:bg-navy-surface',
  danger: 'bg-error-text text-white hover:brightness-110',
};

/** Component heights 32 / 40 / 48 (doc 02, section 12). */
const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-[15px] gap-2',
  lg: 'h-12 px-5 text-base gap-2',
};

const iconSizes: Record<ButtonSize, number> = { sm: 16, md: 20, lg: 20 };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** A Lucide icon shown before the label. */
  icon?: LucideIcon;
  /** Shows a spinner, keeps the label, and blocks clicks until the work is done. */
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}

/** A button with a visible text label. For an icon alone use {@link IconButton}. */
export function Button({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  loading = false,
  fullWidth = false,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  const iconSize = iconSizes[size];
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center rounded-md font-semibold whitespace-nowrap',
        'transition-[filter,background-color] duration-150',
        'disabled:cursor-not-allowed disabled:opacity-60',
        focusRing,
        variants[variant],
        sizes[size],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <LoaderCircle aria-hidden size={iconSize} strokeWidth={1.75} className="animate-spin" />
      ) : (
        Icon && <Icon aria-hidden size={iconSize} strokeWidth={1.75} />
      )}
      <span>{children}</span>
    </button>
  );
}
