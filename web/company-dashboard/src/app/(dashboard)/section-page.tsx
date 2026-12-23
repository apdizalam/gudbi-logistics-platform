import { Card, EmptyState } from '@gaarsi/ui';
import type { LucideIcon } from 'lucide-react';

/** A page heading with a one-line summary. */
export function PageHeading({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-foreground">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

/** A section whose features arrive in later tasks: its heading and what it will hold. */
export function SectionPage({
  title,
  description,
  icon,
  coming,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  coming: string;
}) {
  return (
    <>
      <PageHeading title={title} description={description} />
      <Card>
        <EmptyState icon={icon} title="Coming in a later update" description={coming} />
      </Card>
    </>
  );
}
