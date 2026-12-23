import type { Report } from '../../../lib/operations';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const label = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));

/**
 * Deliveries per day: one series, so one colour and no legend. Bars sit on the baseline with
 * rounded tops and a 2 px gap; hovering a day shows its numbers. The table below it is the
 * accessible view of the same data.
 */
export function DayChart({ perDay }: { perDay: Report['perDay'] }) {
  const max = Math.max(1, ...perDay.map((d) => d.total));
  // Gridlines at round steps: 0, half and the top.
  const top = max <= 4 ? max : Math.ceil(max / 2) * 2;
  const every = Math.max(1, Math.ceil(perDay.length / 8)); // at most ~8 date labels
  const busiest = perDay.reduce((a, b) => (b.total > a.total ? b : a), perDay[0]!);
  return (
    <figure className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={`Deliveries per day from ${label(perDay[0]!.date)} to ${label(perDay[perDay.length - 1]!.date)}. Busiest day ${label(busiest.date)} with ${busiest.total}. The table below lists every day.`}
        className="relative h-48 border-b border-border pl-8"
      >
        {[top, top / 2].map((v) => (
          <div
            key={v}
            aria-hidden
            className="absolute right-0 left-8 border-t border-dashed border-border"
            style={{ bottom: `${(v / top) * 100}%` }}
          >
            <span className="absolute -top-2.5 -left-8 w-6 text-right text-xs text-muted-foreground tabular-nums">
              {Number.isInteger(v) ? v : ''}
            </span>
          </div>
        ))}
        <div aria-hidden className="relative flex h-full items-end gap-0.5">
          {perDay.map((d) => (
            <div key={d.date} className="group relative flex h-full flex-1 items-end">
              <div
                className="w-full rounded-t-xs bg-primary transition-opacity group-hover:opacity-80"
                style={{ height: d.total ? `${(d.total / top) * 100}%` : '0' }}
              />
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md border border-border bg-surface px-3 py-2 text-xs whitespace-nowrap text-foreground shadow-md group-hover:block">
                <p className="font-semibold">{label(d.date)}</p>
                <p className="tabular-nums">{d.total} deliveries</p>
                <p className="tabular-nums text-muted-foreground">
                  {d.delivered} delivered · {d.failed} failed · {d.cancelled} cancelled
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className="flex gap-0.5 pl-8 text-xs text-muted-foreground">
        {perDay.map((d, i) => (
          <span key={d.date} className="flex-1 text-center whitespace-nowrap">
            {i % every === 0 ? label(d.date) : ''}
          </span>
        ))}
      </div>
      <figcaption className="sr-only">Deliveries per day</figcaption>
    </figure>
  );
}
