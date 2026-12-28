import { useState, type KeyboardEvent } from 'react';
import { Card, Table } from '../../components/ui';
import { axisTicks } from './scale';

export interface Column {
  label: string;
  value: number;
}

const compact = new Intl.NumberFormat('en', { notation: 'compact' });
const tickLabel = (value: number, max: number) =>
  max >= 10_000 ? compact.format(value) : value.toLocaleString('en');

/** One value for each day. Hover, tap or use the arrow keys to read a day. */
export function ColumnChart({
  title,
  unit,
  columns,
  format,
}: {
  title: string;
  unit: string;
  columns: Column[];
  format: (value: number) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const largest = Math.max(...columns.map(({ value }) => value));
  const ticks = axisTicks(largest);
  const top = ticks.at(-1)!;
  const labelEvery = Math.ceil(columns.length / 7);
  const peak = columns.findIndex(({ value }) => value === largest && value > 0);
  const shown = active === null ? null : columns[active];

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const from = active ?? (step > 0 ? -1 : columns.length);
    setActive(Math.min(columns.length - 1, Math.max(0, from + step)));
  }

  return (
    <Card>
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <p className="text-on-surface-variant text-xs">{unit}, each day</p>

      <div className="mt-6 flex gap-2">
        <div className="relative h-48 w-9 shrink-0" aria-hidden="true">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="text-on-surface-variant absolute right-0 translate-y-1/2 text-[11px] tabular-nums"
              style={{ bottom: `${(tick / top) * 100}%` }}
            >
              {tickLabel(tick, top)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="group"
            tabIndex={0}
            aria-label={`${title}. Use the left and right arrow keys to read each day.`}
            onKeyDown={onKeyDown}
            onBlur={() => setActive(null)}
            onPointerLeave={() => setActive(null)}
            className="relative h-48 rounded-sm"
          >
            {ticks.map((tick) => (
              <span
                key={tick}
                className="border-outline-variant/60 absolute inset-x-0 border-t"
                style={{ bottom: `${(tick / top) * 100}%` }}
                aria-hidden="true"
              />
            ))}
            <div className="absolute inset-0 flex">
              {columns.map(({ label, value }, index) => (
                <div
                  key={label}
                  onPointerEnter={() => setActive(index)}
                  onPointerDown={() => setActive(index)}
                  className="relative flex h-full flex-1 items-end justify-center"
                >
                  <div
                    className={`bg-primary w-[calc(100%-2px)] max-w-6 rounded-t-[4px] ${
                      active !== null && active !== index ? 'opacity-50' : ''
                    }`}
                    style={{ height: `${(value / top) * 100}%` }}
                  />
                  {index === peak && active === null && (
                    <span
                      className="absolute text-xs font-semibold whitespace-nowrap"
                      style={{ bottom: `calc(${(value / top) * 100}% + 4px)` }}
                    >
                      {format(value)}
                    </span>
                  )}
                </div>
              ))}
            </div>
            {shown && (
              <div
                className="bg-tertiary text-on-tertiary pointer-events-none absolute -top-4 z-10 -translate-x-1/2 rounded-md px-3 py-1.5 text-center whitespace-nowrap shadow-lg"
                style={{
                  left: `clamp(3.5rem, ${((active! + 0.5) / columns.length) * 100}%, calc(100% - 3.5rem))`,
                }}
              >
                <p className="font-semibold">{format(shown.value)}</p>
                <p className="text-xs opacity-80">{shown.label}</p>
              </div>
            )}
          </div>
          <div className="mt-1.5 flex" aria-hidden="true">
            {columns.map(({ label }, index) => (
              <span
                key={label}
                className="text-on-surface-variant flex flex-1 justify-center text-[11px] whitespace-nowrap"
              >
                <span className="w-0 overflow-visible">
                  <span className="inline-block -translate-x-1/2">
                    {index % labelEvery === 0 ? label : ''}
                  </span>
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="sr-only" role="status">
        {shown && `${shown.label}: ${format(shown.value)}`}
      </p>

      <details className="mt-4">
        <summary className="text-primary cursor-pointer text-xs font-semibold">
          Show as a table
        </summary>
        <div className="mt-2 max-h-60 overflow-y-auto">
          <Table head={['Day', unit]}>
            {columns.map(({ label, value }) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="tabular-nums">{format(value)}</td>
              </tr>
            ))}
          </Table>
        </div>
      </details>
    </Card>
  );
}
