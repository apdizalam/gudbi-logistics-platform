import { Button } from '@gaarsi/ui';
import { LogOut } from 'lucide-react';
import { Suspense } from 'react';
import { currentUser } from '../../lib/session';
import { CompanyNav } from './company-nav';

/** The company's name in the sidebar: read from the session, so it streams in. */
async function CompanySidebar() {
  const { company } = await currentUser();
  return <CompanyNav companyName={company.companyName} />;
}

/**
 * While the session is read: the navy sidebar's place, without links. (The links need the
 * current path, which a page like /drivers/[id] knows only at request time.)
 */
function SidebarPlaceholder() {
  return (
    <div aria-hidden className="bg-navy px-5 pt-6 text-white md:h-screen md:w-64 md:shrink-0">
      <p className="font-display text-xl font-extrabold tracking-wide">GAARSI</p>
    </div>
  );
}

/** Company header: who is signed in, their role, and Log out. */
async function CompanyHeader() {
  const { me, company, roleLabel } = await currentUser();
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-surface px-6 py-3 md:px-8">
      <div className="min-w-0">
        <p data-testid="company-name" className="truncate font-display text-lg font-bold text-navy">
          {company.companyName}
        </p>
        <p data-testid="signed-in-as" className="text-sm text-muted-foreground">
          Signed in as {me.user.fullName} ({roleLabel})
        </p>
      </div>
      <form action="/api/auth/logout" method="post">
        <Button type="submit" variant="secondary" size="sm" icon={LogOut}>
          Log out
        </Button>
      </form>
    </header>
  );
}

function HeaderPlaceholder() {
  return (
    <div
      aria-hidden
      className="h-[61px] border-b border-border bg-surface px-6 py-3 md:px-8"
      data-testid="header-loading"
    />
  );
}

/**
 * Every signed-in page of the Company Dashboard: navy sidebar, company header, content. The
 * proxy has already refused anyone who is not a company admin or staff member; the header and
 * sidebar check the session again on the server.
 */
export default function DashboardLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="flex min-h-screen flex-1 flex-col md:flex-row">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-surface px-3 py-2 text-navy focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <Suspense fallback={<SidebarPlaceholder />}>
        <CompanySidebar />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<HeaderPlaceholder />}>
          <CompanyHeader />
        </Suspense>
        <main
          id="main"
          tabIndex={-1}
          className="flex flex-1 flex-col gap-6 p-6 outline-none md:p-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
