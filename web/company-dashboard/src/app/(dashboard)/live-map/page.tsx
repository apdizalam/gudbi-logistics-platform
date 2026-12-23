import { Card, EmptyState } from '@gaarsi/ui';
import { CloudOff } from 'lucide-react';
import { Suspense } from 'react';
import { getLive } from '../../../lib/live';
import { PageHeading } from '../section-page';
import { LiveMap } from './live-map';

export const metadata = { title: 'Live map' };

export default function LiveMapPage() {
  return (
    <>
      <PageHeading
        title="Live map"
        description="Online drivers and active deliveries, refreshed every few seconds."
      />
      <Suspense
        fallback={
          <Card>
            <p className="text-sm text-muted-foreground" role="status">
              Loading the live map…
            </p>
          </Card>
        }
      >
        <Live />
      </Suspense>
    </>
  );
}

async function Live() {
  const live = await getLive();
  if (!live.ok)
    return (
      <Card>
        <EmptyState
          icon={CloudOff}
          title="The live map could not be loaded"
          description={live.error.message}
        />
      </Card>
    );
  return <LiveMap initial={live.data} />;
}
