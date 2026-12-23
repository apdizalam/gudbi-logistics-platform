import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** A heading for the card; it also names the card for screen readers. */
  title?: string;
  /** Heading level, so cards fit the page's outline. Defaults to 2. */
  headingLevel?: 2 | 3 | 4;
  description?: string;
  /** Buttons or links at the top right. */
  actions?: ReactNode;
  children?: ReactNode;
}

/** A white card with a slate border (doc 02: white for cards, forms and tables). */
export function Card({
  title,
  headingLevel = 2,
  description,
  actions,
  className,
  children,
  ...rest
}: CardProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      className={cn('rounded-lg border border-border bg-surface p-6 text-foreground', className)}
      {...rest}
    >
      {(title || actions) && (
        <header className="mb-4 flex items-start justify-between gap-4">
          <div>
            {title && <Heading className="font-display text-lg font-bold">{title}</Heading>}
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
