import { cn, focusRing } from '@gaarsi/ui';
import Link from 'next/link';

const SECTIONS = [
  { href: '/settings', label: 'Company' },
  { href: '/settings/staff', label: 'Staff accounts' },
  { href: '/settings/integrations', label: 'Integrations' },
  { href: '/settings/audit-log', label: 'Audit log' },
] as const;

/** The settings sections. Each page says which one it is, so no pathname read is needed. */
export function SettingsNav({ current }: { current: (typeof SECTIONS)[number]['href'] }) {
  return (
    <nav aria-label="Settings sections" className="border-b border-border">
      <ul className="-mb-px flex flex-wrap gap-x-6">
        {SECTIONS.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={href === current ? 'page' : undefined}
              className={cn(
                'inline-block rounded-sm border-b-2 px-1 py-2 text-sm font-semibold',
                href === current
                  ? 'border-orange text-navy'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
                focusRing,
              )}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
