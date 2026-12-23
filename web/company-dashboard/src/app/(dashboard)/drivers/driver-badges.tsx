import { Ban, Circle, CircleCheck, KeyRound } from 'lucide-react';
import type { Driver } from '../../../lib/drivers';
import { Badge } from '../badge';

export function AvailabilityBadge({ driver }: { driver: Driver }) {
  return driver.availability === 'ONLINE' ? (
    <Badge icon={CircleCheck} label="Online" className="bg-success-surface text-success-text" />
  ) : (
    <Badge icon={Circle} label="Offline" className="bg-muted text-muted-foreground" />
  );
}

export function AccountBadge({ driver }: { driver: Driver }) {
  if (driver.membershipStatus === 'DISABLED')
    return <Badge icon={Ban} label="Deactivated" className="bg-error-surface text-error-text" />;
  if (driver.awaitingFirstLogin)
    return (
      <Badge
        icon={KeyRound}
        label="Awaiting first login"
        className="bg-info-surface text-info-text"
      />
    );
  return <Badge icon={CircleCheck} label="Active" className="bg-navy-surface text-navy" />;
}
