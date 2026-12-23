import { Ban, CircleCheck, KeyRound, ShieldCheck, UserCog } from 'lucide-react';
import { ROLE_LABELS, type StaffMember } from '../../../../lib/settings';
import { Badge } from '../../badge';

export function RoleBadge({ member }: { member: StaffMember }) {
  return member.role === 'COMPANY_ADMIN' ? (
    <Badge
      icon={ShieldCheck}
      label={ROLE_LABELS.COMPANY_ADMIN}
      className="bg-navy-surface text-navy"
    />
  ) : (
    <Badge icon={UserCog} label={ROLE_LABELS.COMPANY_STAFF} className="bg-muted text-foreground" />
  );
}

export function StaffAccountBadge({ member }: { member: StaffMember }) {
  if (member.status === 'DISABLED')
    return <Badge icon={Ban} label="Deactivated" className="bg-error-surface text-error-text" />;
  if (member.awaitingFirstLogin)
    return (
      <Badge
        icon={KeyRound}
        label="Awaiting first login"
        className="bg-info-surface text-info-text"
      />
    );
  return (
    <Badge icon={CircleCheck} label="Active" className="bg-success-surface text-success-text" />
  );
}
