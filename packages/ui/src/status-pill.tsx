import {
  CircleCheck,
  CircleX,
  Clock,
  Package,
  PackageCheck,
  TriangleAlert,
  Truck,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import { cn } from './cn';

/** Delivery lifecycle (BR-01), as the API spells it. */
export type DeliveryStatus =
  | 'PENDING'
  | 'ASSIGNED'
  | 'ACCEPTED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'FAILED'
  | 'CANCELLED';

export const deliveryStatuses: readonly DeliveryStatus[] = [
  'PENDING',
  'ASSIGNED',
  'ACCEPTED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'FAILED',
  'CANCELLED',
];

/** English names; pass `label` to show another language. */
export const statusLabels: Record<DeliveryStatus, string> = {
  PENDING: 'Pending',
  ASSIGNED: 'Assigned',
  ACCEPTED: 'Accepted',
  PICKED_UP: 'Picked up',
  IN_TRANSIT: 'In transit',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

/** Words use the darker text variant on a soft surface, so every pill is >= 4.5:1. */
const styles: Record<DeliveryStatus, { className: string; icon: LucideIcon }> = {
  PENDING: { className: 'bg-muted text-muted-foreground', icon: Clock },
  ASSIGNED: { className: 'bg-info-surface text-info-text', icon: UserCheck },
  ACCEPTED: { className: 'bg-navy-surface text-navy', icon: CircleCheck },
  PICKED_UP: { className: 'bg-orange-surface text-accent-text', icon: Package },
  IN_TRANSIT: { className: 'bg-orange-surface text-accent-text', icon: Truck },
  DELIVERED: { className: 'bg-success-surface text-success-text', icon: PackageCheck },
  FAILED: { className: 'bg-error-surface text-error-text', icon: TriangleAlert },
  CANCELLED: { className: 'bg-muted text-muted-foreground', icon: CircleX },
};

export interface StatusPillProps {
  status: DeliveryStatus;
  /** The status in the reader's language; defaults to English. */
  label?: string;
  className?: string;
}

/** A delivery status: icon plus words, never colour alone. */
export function StatusPill({ status, label, className }: StatusPillProps) {
  const { className: colours, icon: Icon } = styles[status];
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        colours,
        className,
      )}
    >
      <Icon aria-hidden size={14} strokeWidth={2} />
      {label ?? statusLabels[status]}
    </span>
  );
}
