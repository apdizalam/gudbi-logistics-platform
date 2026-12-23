'use client';

import { Button, Card, TextField } from '@gaarsi/ui';
import { Save } from 'lucide-react';
import { useActionState, type ReactNode } from 'react';
import type { CompanySettings } from '../../../lib/settings';
import { saveSettings, type Section } from './actions';

/** One settings card: its own form, saved on its own, with its own result message. */
function SectionForm({
  section,
  title,
  label,
  saved,
  children,
}: {
  section: Section;
  title: string;
  label: string;
  /** The saved values: after saving, the form remounts with them. */
  saved: Record<string, string>;
  children: (values: Record<string, string>, errors: Record<string, string>) => ReactNode;
}) {
  const [state, action, pending] = useActionState(saveSettings.bind(null, section), {});
  const values = state.values ?? saved;
  return (
    <Card title={title}>
      {/* React resets a form after its action; a new key shows what was typed or saved. */}
      <form
        key={JSON.stringify(values)}
        action={action}
        noValidate
        aria-label={label}
        className="flex max-w-xl flex-col gap-5"
      >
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
            Save {title.toLowerCase()}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function SettingsForms({ data }: { data: CompanySettings }) {
  const { company, settings } = data;
  return (
    <>
      <SectionForm
        section="profile"
        title="Profile"
        label="Company profile"
        saved={{
          name: company.name,
          contactPhone: company.contactPhone ?? '',
          contactEmail: company.contactEmail ?? '',
        }}
      >
        {(v, e) => (
          <>
            <TextField
              label="Company name"
              name="name"
              required
              maxLength={120}
              defaultValue={v.name}
              error={e.name}
            />
            <TextField
              label="Contact phone (optional)"
              name="contactPhone"
              type="tel"
              inputMode="tel"
              placeholder="+252634000000"
              hint="Customers and GAARSI use it to reach your company."
              defaultValue={v.contactPhone}
              error={e.contactPhone}
            />
            <TextField
              label="Contact email (optional)"
              name="contactEmail"
              type="email"
              maxLength={254}
              defaultValue={v.contactEmail}
              error={e.contactEmail}
            />
          </>
        )}
      </SectionForm>

      <SectionForm
        section="pricing"
        title="Pricing"
        label="Delivery pricing"
        saved={{
          baseFee: settings.baseFee,
          perKmFee: settings.perKmFee,
          currency: settings.currency,
        }}
      >
        {(v, e) => (
          <>
            <p className="text-sm text-muted-foreground">
              Each delivery costs the base fee plus the per-km fee times the distance from pickup to
              drop-off. GAARSI calculates it; nobody can set a fee by hand.
            </p>
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                label="Base fee"
                name="baseFee"
                inputMode="decimal"
                required
                defaultValue={v.baseFee}
                error={e.baseFee}
              />
              <TextField
                label="Fee per km"
                name="perKmFee"
                inputMode="decimal"
                required
                defaultValue={v.perKmFee}
                error={e.perKmFee}
              />
            </div>
            <TextField
              label="Currency"
              name="currency"
              required
              maxLength={3}
              autoCapitalize="characters"
              hint="A 3-letter code, e.g. USD."
              defaultValue={v.currency}
              error={e.currency}
            />
          </>
        )}
      </SectionForm>

      <SectionForm
        section="rules"
        title="Rules"
        label="Dispatch rules"
        saved={{
          maxConcurrentPerDriver: String(settings.maxConcurrentPerDriver),
          assignmentTimeoutMin: String(settings.assignmentTimeoutMin),
          openPoolEnabled: settings.openPoolEnabled ? 'on' : '',
        }}
      >
        {(v, e) => (
          <>
            <TextField
              label="Deliveries a driver can carry at once"
              name="maxConcurrentPerDriver"
              type="number"
              inputMode="numeric"
              min={1}
              max={20}
              required
              hint="From 1 to 20."
              defaultValue={v.maxConcurrentPerDriver}
              error={e.maxConcurrentPerDriver}
            />
            <TextField
              label="Minutes a driver has to accept an assignment"
              name="assignmentTimeoutMin"
              type="number"
              inputMode="numeric"
              min={1}
              max={120}
              required
              hint="From 1 to 120. After that, the delivery goes back to the queue."
              defaultValue={v.assignmentTimeoutMin}
              error={e.assignmentTimeoutMin}
            />
            <div className="flex items-start gap-3">
              <input
                id="openPoolEnabled"
                name="openPoolEnabled"
                type="checkbox"
                defaultChecked={v.openPoolEnabled === 'on'}
                aria-describedby="openPoolEnabled-hint"
                className="mt-1 size-4 accent-navy"
              />
              <div>
                <label htmlFor="openPoolEnabled" className="text-sm font-medium text-foreground">
                  Open pool
                </label>
                <p id="openPoolEnabled-hint" className="text-sm text-muted-foreground">
                  Online drivers nearby can see and claim unassigned deliveries themselves.
                </p>
              </div>
            </div>
          </>
        )}
      </SectionForm>
    </>
  );
}
