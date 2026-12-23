import { cn } from '@gaarsi/ui';
import { Ban, CircleCheck, KeyRound } from 'lucide-react';
import type { PlatformUser } from '../../../lib/platform';

/** Account state: icon plus words, never colour alone (doc 02). */
export function AccountBadge({ user }: { user: PlatformUser }) {
  const [Icon, label, className] =
    user.status === 'DISABLED'
      ? [Ban, 'Deactivated', 'bg-error-surface text-error-text']
      : user.mustChangePassword
        ? [KeyRound, 'Awaiting first login', 'bg-info-surface text-info-text']
        : [CircleCheck, 'Active', 'bg-success-surface text-success-text'];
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
