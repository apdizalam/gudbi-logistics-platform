import type { ReactNode } from 'react';
import { cn } from './cn';

export interface Column<Row> {
  /** Stable id for the column. */
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Numbers are right-aligned with tabular figures (doc 02, typography). */
  numeric?: boolean;
  /** Hides the header text visually (e.g. an actions column); it stays for screen readers. */
  hideHeader?: boolean;
}

export interface DataTableProps<Row> {
  /** Names the table for screen readers; shown above it unless `hideCaption`. */
  caption: string;
  hideCaption?: boolean;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** Shown in the table body when there are no rows. */
  empty?: ReactNode;
  className?: string;
}

/** A semantic table: caption, column headers with scope, and an empty row. */
export function DataTable<Row>({
  caption,
  hideCaption = false,
  columns,
  rows,
  rowKey,
  empty,
  className,
}: DataTableProps<Row>) {
  return (
    // `relative`: screen-reader-only text inside the table is positioned against this box, so it
    // scrolls with the table instead of widening the whole page on small screens.
    <div
      className={cn(
        'relative overflow-x-auto rounded-lg border border-border bg-surface',
        className,
      )}
    >
      <table className="w-full border-collapse text-left text-sm text-foreground">
        <caption
          className={cn(
            'px-4 pt-4 pb-2 text-left font-display text-base font-bold',
            hideCaption && 'sr-only',
          )}
        >
          {caption}
        </caption>
        <thead className="bg-muted">
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  'border-b border-border px-4 py-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase',
                  c.numeric && 'text-right',
                )}
              >
                {c.hideHeader ? <span className="sr-only">{c.header}</span> : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-muted-foreground">
                {empty ?? 'Nothing to show yet.'}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)} className="border-b border-border last:border-b-0">
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn('px-4 py-3 align-middle', c.numeric && 'text-right tabular-nums')}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
