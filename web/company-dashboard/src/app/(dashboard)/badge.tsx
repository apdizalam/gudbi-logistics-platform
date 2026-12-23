import { cn } from '@gaarsi/ui';
import type { LucideIcon } from 'lucide-react';

/** A small label: icon plus words, never colour alone (doc 02). */
export function Badge({
  icon: Icon,
  label,
  className,
}: {
  icon: LucideIcon;
  label: string;
  className: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        className,
      )}
    >
      <Icon aria-hidden size={14} strokeWidth={2} />
      {label}
    </span>
  );
}
