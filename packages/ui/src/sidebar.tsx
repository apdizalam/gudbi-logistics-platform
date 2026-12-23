import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface SidebarItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Renders one navigation link; pass Next.js `Link` here so navigation stays client-side. */
export type SidebarLink = (props: {
  href: string;
  className: string;
  'aria-current'?: 'page';
  children: ReactNode;
}) => ReactNode;

const plainLink: SidebarLink = ({ children, ...props }) => <a {...props}>{children}</a>;

export interface SidebarProps {
  /**
   * `company`: the company's name on navy. `platform`: the Super Admin sidebar, with a
   * "PLATFORM ADMIN" label and an orange top border so the two are never confused (doc 02, 14).
   */
  variant: 'company' | 'platform';
  /** The company name, or the platform title. */
  title: string;
  items: SidebarItem[];
  /** The href of the current page; that link gets `aria-current="page"`. */
  currentHref?: string;
  /** Names the navigation landmark. */
  label?: string;
  link?: SidebarLink;
  /** Bottom area, e.g. the signed-in user and Log out. */
  footer?: ReactNode;
  className?: string;
}

/** The dashboards' navy sidebar: a navigation landmark with one link per section. */
export function Sidebar({
  variant,
  title,
  items,
  currentHref,
  label = 'Main',
  link = plainLink,
  footer,
  className,
}: SidebarProps) {
  return (
    <aside
      data-variant={variant}
      className={cn(
        'flex h-full w-64 shrink-0 flex-col bg-navy text-white',
        variant === 'platform' && 'border-t-4 border-orange',
        className,
      )}
    >
      <div className="px-5 pt-6 pb-4">
        <p className="font-display text-xl font-extrabold tracking-wide">GAARSI</p>
        {variant === 'platform' && (
          <p className="mt-2 inline-block rounded-xs bg-orange px-2 py-0.5 text-xs font-bold tracking-widest text-navy">
            PLATFORM ADMIN
          </p>
        )}
        <p className="mt-2 truncate text-sm text-white/85" title={title}>
          {title}
        </p>
      </div>
      <nav aria-label={label} className="flex-1 overflow-y-auto px-3 py-2">
        <ul className="flex flex-col gap-1">
          {items.map(({ href, label: text, icon: Icon }) => {
            const current = href === currentHref;
            return (
              <li key={href}>
                {link({
                  href,
                  'aria-current': current ? 'page' : undefined,
                  className: cn(
                    'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium',
                    'outline-none focus-visible:ring-2 focus-visible:ring-orange',
                    current
                      ? 'bg-white text-navy'
                      : 'text-white/85 hover:bg-white/10 hover:text-white',
                  ),
                  children: (
                    <>
                      <Icon aria-hidden size={20} strokeWidth={1.75} />
                      <span>{text}</span>
                    </>
                  ),
                })}
              </li>
            );
          })}
        </ul>
      </nav>
      {footer && <div className="border-t border-white/15 px-5 py-4">{footer}</div>}
    </aside>
  );
}
