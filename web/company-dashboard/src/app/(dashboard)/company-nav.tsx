'use client';

import { IconButton, Sidebar, type SidebarItem, type SidebarLink } from '@gaarsi/ui';
import {
  Bell,
  ChartColumn,
  House,
  Map,
  Menu,
  Package,
  Settings,
  UserRoundCheck,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

/** The Company Dashboard sections (doc 07, "Company Dashboard pages"). */
export const companyNav: SidebarItem[] = [
  { href: '/', label: 'Overview', icon: House },
  { href: '/deliveries', label: 'Deliveries', icon: Package },
  { href: '/assign', label: 'Assign', icon: UserRoundCheck },
  { href: '/drivers', label: 'Drivers', icon: Users },
  { href: '/live-map', label: 'Live map', icon: Map },
  { href: '/reports', label: 'Reports', icon: ChartColumn },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/settings', label: 'Settings', icon: Settings },
];

// No prefetching: each section is fetched when opened. A background prefetch refused by the
// proxy (e.g. the company was just suspended) would otherwise end the session silently, and
// the login page could no longer say why.
const nextLink: SidebarLink = ({ href, children, ...rest }) => (
  <Link href={href} prefetch={false} {...rest}>
    {children}
  </Link>
);

/** The section a path belongs to: "/deliveries/123" is still Deliveries. */
function sectionOf(pathname: string): string {
  if (pathname === '/') return '/';
  return companyNav.find((i) => i.href !== '/' && pathname.startsWith(i.href))?.href ?? pathname;
}

/**
 * The navy company sidebar. Always visible from the md breakpoint; on small screens it opens
 * from a Menu button and closes on navigation or Escape.
 */
export function CompanyNav({ companyName, footer }: { companyName: string; footer?: ReactNode }) {
  const pathname = usePathname();
  // Open only on the page where the menu was opened, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (value: boolean) => setOpenOn(value ? pathname : null);

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpenOn(null);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  const sidebar = (
    <Sidebar
      variant="company"
      title={companyName}
      items={companyNav}
      currentHref={sectionOf(pathname)}
      label="Company Dashboard"
      link={nextLink}
      footer={footer}
    />
  );

  return (
    <>
      <div className="flex items-center justify-between bg-navy px-4 py-2 text-white md:hidden">
        <span className="font-display text-lg font-extrabold">GAARSI</span>
        <IconButton
          icon={open ? X : Menu}
          label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="company-sidebar"
          onClick={() => setOpen(!open)}
          className="text-white hover:bg-white/10 hover:text-white"
        />
      </div>
      <div
        id="company-sidebar"
        className={
          open
            ? 'fixed inset-y-0 left-0 z-40 flex shadow-xl md:static md:shadow-none'
            : 'hidden md:sticky md:top-0 md:flex md:h-screen'
        }
      >
        {sidebar}
      </div>
    </>
  );
}
