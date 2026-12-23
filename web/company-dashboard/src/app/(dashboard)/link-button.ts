import { cn, focusRing } from '@gaarsi/ui';

/** A link that looks like a Button (navigation stays a link, for the keyboard and screen readers). */
export const linkButton = (variant: 'primary' | 'secondary' | 'ghost') =>
  cn(
    'inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-[15px] font-semibold transition',
    focusRing,
    variant === 'primary' && 'bg-accent text-accent-foreground hover:brightness-95',
    variant === 'secondary' &&
      'border border-primary bg-surface text-primary hover:bg-navy-surface',
    variant === 'ghost' && 'h-8 px-3 text-sm text-primary hover:bg-navy-surface',
  );
