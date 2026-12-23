import { Card, EmptyState } from '@gaarsi/ui';
import { CircleAlert } from 'lucide-react';
import { Suspense } from 'react';
import { formatDateTime } from '../../../lib/format';
import { getConfig, type ConfigEntry } from '../../../lib/platform';
import { PageHeading } from '../section-page';
import type { ConfigSection } from './actions';
import { ConfigForms, type ConfigView } from './config-forms';

export const metadata = { title: 'Platform configuration' };

const SECTION_KEYS: Record<ConfigSection, string[]> = {
  ai: ['ai.enabled', 'ai.dailyLimitPerUser', 'ai.dailyLimitPlatform'],
  area: ['serviceArea'],
  features: ['features.openPool', 'features.partnerApi'],
};

/** The latest change among a card's settings, in words. */
function lastChange(entries: ConfigEntry[], keys: string[]): string | null {
  const latest = entries
    .filter((c) => keys.includes(c.key) && c.updatedAt)
    .sort((a, b) => b.updatedAt!.localeCompare(a.updatedAt!))[0];
  if (!latest) return null;
  return `Last changed ${formatDateTime(latest.updatedAt!)}${latest.updatedBy ? ` by ${latest.updatedBy.fullName}` : ''}.`;
}

async function Content() {
  const result = await getConfig();
  if (!result.ok) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title="The configuration could not be loaded"
          description={`${result.error.message} Reload the page to try again.`}
        />
      </Card>
    );
  }
  const value = (key: string) => result.config.find((c) => c.key === key)?.value;
  const config: ConfigView = {
    aiEnabled: value('ai.enabled') === true,
    aiDailyLimitPerUser: Number(value('ai.dailyLimitPerUser')),
    aiDailyLimitPlatform: Number(value('ai.dailyLimitPlatform')),
    serviceArea: value('serviceArea') as ConfigView['serviceArea'],
    openPool: value('features.openPool') === true,
    partnerApi: value('features.partnerApi') === true,
    changed: {
      ai: lastChange(result.config, SECTION_KEYS.ai),
      area: lastChange(result.config, SECTION_KEYS.area),
      features: lastChange(result.config, SECTION_KEYS.features),
    },
  };
  return <ConfigForms config={config} />;
}

export default function ConfigurationPage() {
  return (
    <>
      <PageHeading
        title="Platform configuration"
        description="Settings that apply to the whole platform. Every change is recorded in the audit log."
      />
      <Suspense fallback={<p className="text-muted-foreground">Loading configuration…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
