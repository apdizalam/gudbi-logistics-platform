'use client';

import { IconButton, Sidebar, type SidebarItem, type SidebarLink } from '@gaarsi/ui';
import { Building2, Gauge, Menu, ScrollText, SlidersHorizontal, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

/** The Super Admin sections (doc 07, "Super Admin Dashboard pages"). */
export const platformNav: SidebarItem[] = [
  { href: '/', label: 'Overview', icon: Gauge },
  { href: '/companies', label: 'Companies', icon: Building2 },
  { href: '/users', label: 'Users', icon: Users },
  { href: '/configuration', label: 'Platform configuration', icon: SlidersHorizontal },
  { href: '/audit-logs', label: 'Audit logs', icon: ScrollText },
];

// No prefetching: a background prefetch refused by the proxy would end the session silently,
// and the login page could no longer say why (same choice as the Company Dashboard).
const nextLink: SidebarLink = ({ href, children, ...rest }) => (
  <Link href={href} prefetch={false} {...rest}>
    {children}
  </Link>
);

/** The section a path belongs to: "/companies/123" is still Companies. */
function sectionOf(pathname: string): string {
  if (pathname === '/') return '/';
  return platformNav.find((i) => i.href !== '/' && pathname.startsWith(i.href))?.href ?? pathname;
}

/**
 * The platform sidebar: navy with the PLATFORM ADMIN label and an orange top border, so it is
 * never mistaken for a company's dashboard (doc 02, section 14). On small screens it opens
 * from a Menu button and closes on navigation or Escape.
 */
export function PlatformNav() {
  const pathname = usePathname();
  // Open only on the page where the menu was opened, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpenOn(null);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  return (
    <>
      <div className="flex items-center justify-between border-t-4 border-orange bg-navy px-4 py-2 text-white md:hidden">
        <span className="flex items-center gap-2">
          <span className="font-display text-lg font-extrabold">GAARSI</span>
          <span className="rounded-xs bg-orange px-1.5 py-0.5 text-[11px] font-bold tracking-widest text-navy">
            PLATFORM ADMIN
          </span>
        </span>
        <IconButton
          icon={open ? X : Menu}
          label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="platform-sidebar"
          onClick={() => setOpenOn(open ? null : pathname)}
          className="text-white hover:bg-white/10 hover:text-white"
        />
      </div>
      <div
        id="platform-sidebar"
        className={
          open
            ? 'fixed inset-y-0 left-0 z-40 flex shadow-xl md:static md:shadow-none'
            : 'hidden md:sticky md:top-0 md:flex md:h-screen'
        }
      >
        <Sidebar
          variant="platform"
          title="Platform console"
          items={platformNav}
          currentHref={sectionOf(pathname)}
          label="Super Admin"
          link={nextLink}
        />
      </div>
    </>
  );
}
