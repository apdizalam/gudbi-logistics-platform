import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { cn, focusRing } from './cn';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'aria-label'
> {
  icon: LucideIcon;
  /** Required: what the button does, for screen readers and as the tooltip. */
  label: string;
  size?: 'sm' | 'md' | 'lg';
}

const boxes = { sm: 'size-8', md: 'size-10', lg: 'size-12' } as const;
const icons = { sm: 16, md: 20, lg: 24 } as const;

/** A button that shows only an icon. It always has an accessible name (doc 02, section 10). */
export function IconButton({
  icon: Icon,
  label,
  size = 'md',
  type = 'button',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex items-center justify-center rounded-md text-muted-foreground',
        'hover:bg-navy-surface hover:text-primary disabled:cursor-not-allowed disabled:opacity-60',
        focusRing,
        boxes[size],
        className,
      )}
      {...rest}
    >
      <Icon aria-hidden size={icons[size]} strokeWidth={1.75} />
    </button>
  );
}
