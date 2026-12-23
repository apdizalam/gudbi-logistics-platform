import { cn } from '@gaarsi/ui';
import { Ban, CircleCheck, CircleX, Clock, type LucideIcon } from 'lucide-react';
import type { CompanyStatus } from '../../../lib/companies';
import { STATUS_LABELS } from '../../../lib/company-status';

const STYLES: Record<CompanyStatus, { icon: LucideIcon; className: string }> = {
  PENDING: { icon: Clock, className: 'bg-info-surface text-info-text' },
  ACTIVE: { icon: CircleCheck, className: 'bg-success-surface text-success-text' },
  SUSPENDED: { icon: Ban, className: 'bg-error-surface text-error-text' },
  REJECTED: { icon: CircleX, className: 'bg-muted text-muted-foreground' },
};

/** A company's status: icon plus words, never colour alone (doc 02). */
export function CompanyStatusBadge({ status }: { status: CompanyStatus }) {
  const { icon: Icon, className } = STYLES[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        className,
      )}
    >
      <Icon aria-hidden size={14} strokeWidth={2} />
      {STATUS_LABELS[status]}
    </span>
  );
}
