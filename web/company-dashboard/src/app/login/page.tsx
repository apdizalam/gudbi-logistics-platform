import { LOGIN_REASONS } from '@gaarsi/web-auth/next';
import { Suspense } from 'react';
import { LoginForm } from './login-form';

/** Shows why the user is here (fixed texts only; nothing from the URL is echoed). */
async function Reason({ searchParams }: { searchParams: PageProps<'/login'>['searchParams'] }) {
  const { reason } = await searchParams;
  const text = typeof reason === 'string' ? LOGIN_REASONS[reason] : undefined;
  return text ? (
    <p role="status" className="rounded-md bg-surface px-3 py-2 text-sm text-foreground">
      {text}
    </p>
  ) : null;
}

export default function LoginPage(props: PageProps<'/login'>) {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div>
          {/* Text wordmark only: the logo is not approved yet. */}
          <p className="font-display text-2xl font-bold tracking-tight text-primary">GAARSI</p>
          <h1 className="text-lg font-semibold text-foreground">Company Dashboard</h1>
          <p className="text-sm text-muted-foreground">For delivery company admins and staff.</p>
        </div>
        <Suspense>
          <Reason searchParams={props.searchParams} />
        </Suspense>
        <LoginForm />
      </div>
    </main>
  );
}
