import { Card, StatusPill } from '@gaarsi/ui';
import { UserRoundCheck, UserRoundX } from 'lucide-react';
import { getEligibleDrivers, type Delivery } from '../../../../lib/deliveries';
import { formatDistance } from '../../../../lib/format';
import { linkButton } from '../../link-button';
import { assignDriver, unassignDriver } from '../actions';

/**
 * FR-CMP-05: the drivers who may take this delivery (online, active, under the company limit;
 * nearest to the pickup first), each with an Assign button. Plain forms: works without JavaScript.
 */
export async function AssignPanel({ delivery: d }: { delivery: Delivery }) {
  const eligible = await getEligibleDrivers(d.id);
  const verb = d.driver ? 'Reassign' : 'Assign';
  return (
    <Card title={d.driver ? 'Reassign driver' : 'Assign a driver'}>
      <div id="assign" className="flex scroll-mt-24 flex-col gap-4">
        {d.driver && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
            <div>
              <p className="font-semibold">{d.driver.fullName}</p>
              <p className="text-sm text-muted-foreground">
                {d.status === 'ASSIGNED' ? 'Waiting for the driver to accept' : 'Accepted'}
              </p>
            </div>
            {d.status === 'ASSIGNED' && (
              <form action={unassignDriver.bind(null, d.id)}>
                <button type="submit" className={linkButton('secondary')}>
                  <UserRoundX aria-hidden size={18} strokeWidth={2} />
                  Back to the queue
                </button>
              </form>
            )}
          </div>
        )}
        {!eligible.ok ? (
          <p className="text-muted-foreground">
            Drivers could not be loaded ({eligible.error.message}). Reload the page to try again.
          </p>
        ) : eligible.data.data.length === 0 ? (
          <p className="text-muted-foreground">
            No driver can take it right now: drivers must be online and have room for another
            delivery. Ask a driver to go online in the GAARSI app.
          </p>
        ) : (
          <ul aria-label="Eligible drivers" className="flex flex-col divide-y divide-border">
            {eligible.data.data.map((driver, i) => (
              <li key={driver.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {driver.fullName}
                    {i === 0 && driver.distanceM !== null && (
                      <span className="ml-2 rounded-full bg-orange-surface px-2 py-0.5 text-xs font-semibold text-accent-text">
                        Nearest
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {driver.vehicleType}
                    {driver.plateNumber ? ` · ${driver.plateNumber}` : ''} ·{' '}
                    {driver.distanceM === null
                      ? 'position unknown'
                      : `${formatDistance(driver.distanceM)} from pickup`}{' '}
                    · {driver.activeDeliveries} of {driver.maxDeliveries} deliveries
                  </p>
                </div>
                <form action={assignDriver.bind(null, d.id, driver.id)}>
                  <button
                    type="submit"
                    className={linkButton('primary')}
                    aria-label={`${verb} to ${driver.fullName}`}
                  >
                    <UserRoundCheck aria-hidden size={18} strokeWidth={2} />
                    {verb}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          Current status: <StatusPill status={d.status} />. A driver who does not accept within the
          company’s time limit is taken off automatically.
        </p>
      </div>
    </Card>
  );
}
