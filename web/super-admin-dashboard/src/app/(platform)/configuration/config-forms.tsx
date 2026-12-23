'use client';

import { Button, Card, TextField } from '@gaarsi/ui';
import { Save } from 'lucide-react';
import { useActionState, type ReactNode } from 'react';
import { saveConfig, type ConfigSection } from './actions';

function SectionForm({
  section,
  title,
  description,
  saved,
  footer,
  children,
}: {
  section: ConfigSection;
  title: string;
  description: string;
  saved: Record<string, string>;
  footer?: ReactNode;
  children: (values: Record<string, string>, errors: Record<string, string>) => ReactNode;
}) {
  const [state, action, pending] = useActionState(saveConfig.bind(null, section), {});
  const values = state.values ?? saved;
  return (
    <Card title={title}>
      {/* React resets a form after its action; a new key shows what was typed or saved. */}
      <form
        key={JSON.stringify(values)}
        action={action}
        noValidate
        aria-label={title}
        className="flex max-w-xl flex-col gap-5"
      >
        <p className="text-sm text-muted-foreground">{description}</p>
        {state.message && (
          <p role="alert" className="rounded-md bg-error-surface px-4 py-3 text-error-text">
            {state.message}
          </p>
        )}
        {state.saved && !pending && (
          <p role="status" className="rounded-md bg-success-surface px-4 py-3 text-success-text">
            {title} saved.
          </p>
        )}
        {children(values, state.errors ?? {})}
        <div>
          <Button type="submit" icon={Save} loading={pending}>
            Save {title === 'AI' ? 'AI settings' : title.toLowerCase()}
          </Button>
        </div>
        {footer}
      </form>
    </Card>
  );
}

function Toggle({
  name,
  label,
  hint,
  checked,
}: {
  name: string;
  label: string;
  hint: string;
  checked: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <input
        id={name}
        name={name}
        type="checkbox"
        defaultChecked={checked}
        aria-describedby={`${name}-hint`}
        className="mt-1 size-4 accent-navy"
      />
      <div>
        <label htmlFor={name} className="text-sm font-medium text-foreground">
          {label}
        </label>
        <p id={`${name}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
    </div>
  );
}

export interface ConfigView {
  aiEnabled: boolean;
  aiDailyLimitPerUser: number;
  aiDailyLimitPlatform: number;
  serviceArea: { south: number; west: number; north: number; east: number };
  openPool: boolean;
  partnerApi: boolean;
  /** Per card: who changed it last, in words, or null when it still has its defaults. */
  changed: Record<ConfigSection, string | null>;
}

const LastChanged = ({ text }: { text: string | null }) => (
  <p className="text-xs text-muted-foreground">{text ?? 'Default values, never changed.'}</p>
);

export function ConfigForms({ config }: { config: ConfigView }) {
  const onOff = (b: boolean) => (b ? 'on' : '');
  return (
    <>
      <SectionForm
        section="ai"
        title="AI"
        description="Turn AI features on for everyone and cap how much they are used each day."
        saved={{
          aiEnabled: onOff(config.aiEnabled),
          aiDailyLimitPerUser: String(config.aiDailyLimitPerUser),
          aiDailyLimitPlatform: String(config.aiDailyLimitPlatform),
        }}
        footer={<LastChanged text={config.changed.ai} />}
      >
        {(v, e) => (
          <>
            <Toggle
              name="aiEnabled"
              label="AI features on"
              hint="Off: no AI requests are made anywhere on the platform."
              checked={v.aiEnabled === 'on'}
            />
            <TextField
              label="Requests per person per day"
              name="aiDailyLimitPerUser"
              inputMode="numeric"
              required
              defaultValue={v.aiDailyLimitPerUser}
              error={e.aiDailyLimitPerUser}
              hint="0 to 1,000. 0 stops everyone's AI requests."
              className="max-w-xs"
            />
            <TextField
              label="Requests per day across the platform"
              name="aiDailyLimitPlatform"
              inputMode="numeric"
              required
              defaultValue={v.aiDailyLimitPlatform}
              error={e.aiDailyLimitPlatform}
              hint="0 to 1,000,000. Keeps AI costs within budget."
              className="max-w-xs"
            />
          </>
        )}
      </SectionForm>
      <SectionForm
        section="area"
        title="Service area"
        description="Where GAARSI takes deliveries: a rectangle from its south-west to its north-east corner, in decimal degrees."
        saved={{
          south: String(config.serviceArea.south),
          west: String(config.serviceArea.west),
          north: String(config.serviceArea.north),
          east: String(config.serviceArea.east),
        }}
        footer={<LastChanged text={config.changed.area} />}
      >
        {(v, e) => (
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              label="South (latitude)"
              name="south"
              inputMode="decimal"
              required
              defaultValue={v.south}
              error={e.south}
            />
            <TextField
              label="North (latitude)"
              name="north"
              inputMode="decimal"
              required
              defaultValue={v.north}
              error={e.north}
            />
            <TextField
              label="West (longitude)"
              name="west"
              inputMode="decimal"
              required
              defaultValue={v.west}
              error={e.west}
            />
            <TextField
              label="East (longitude)"
              name="east"
              inputMode="decimal"
              required
              defaultValue={v.east}
              error={e.east}
            />
          </div>
        )}
      </SectionForm>
      <SectionForm
        section="features"
        title="Features"
        description="Switch platform features on or off for every company."
        saved={{ openPool: onOff(config.openPool), partnerApi: onOff(config.partnerApi) }}
        footer={<LastChanged text={config.changed.features} />}
      >
        {(v) => (
          <>
            <Toggle
              name="openPool"
              label="Open pool"
              hint="Companies may let nearby online drivers claim unassigned deliveries."
              checked={v.openPool === 'on'}
            />
            <Toggle
              name="partnerApi"
              label="Partner API"
              hint="Companies may connect their own systems with API keys and webhooks."
              checked={v.partnerApi === 'on'}
            />
          </>
        )}
      </SectionForm>
    </>
  );
}
