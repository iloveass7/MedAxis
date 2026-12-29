import { useState, type KeyboardEvent } from 'react';
import { Card, Table } from '../../components/ui';
import { axisTicks } from '../dashboard/scale';
import type { Week } from './activity';

const series = [
  {
    key: 'visits',
    label: 'Doctor visits',
    filter: 'Visits',
    stroke: 'stroke-primary',
    dot: 'bg-primary',
  },
  {
    key: 'labs',
    label: 'Lab tests',
    filter: 'Labs',
    stroke: 'stroke-role-doctor',
    dot: 'bg-role-doctor',
  },
] as const;
type Shown = 'all' | (typeof series)[number]['key'];

const dayOf = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });

/** Visits and lab tests in each of the last weeks. Hover, tap or use the arrow keys to read one. */
export function ActivityCard({ weeks }: { weeks: Week[] }) {
  const [shown, setShown] = useState<Shown>('all');
  const [active, setActive] = useState<number | null>(null);
  const lines = series.filter(({ key }) => shown === 'all' || shown === key);
  const ticks = axisTicks(Math.max(...weeks.flatMap((week) => lines.map(({ key }) => week[key]))));
  const top = ticks.at(-1)!;
  const x = (index: number) => ((index + 0.5) / weeks.length) * 100;
  const y = (value: number) => 100 - (value / top) * 100;
  const week = active === null ? null : weeks[active]!;
  const summary = week && lines.map(({ key, label }) => `${week[key]} ${label.toLowerCase()}`);

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const from = active ?? (step > 0 ? -1 : weeks.length);
    setActive(Math.min(weeks.length - 1, Math.max(0, from + step)));
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Your visit and lab activity</h2>
          <p className="text-on-surface-variant text-xs">
            Each week, for the last {weeks.length} weeks
          </p>
        </div>
        <div role="group" aria-label="Show" className="bg-surface-low flex rounded-full p-1">
          {[{ key: 'all' as const, filter: 'All' }, ...series].map(({ key, filter }) => (
            <button
              key={key}
              type="button"
              aria-pressed={shown === key}
              onClick={() => setShown(key)}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors duration-120 ${
                shown === key
                  ? 'bg-tertiary text-on-tertiary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid items-center gap-5 sm:grid-cols-[1fr_2fr]">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-1">
          {series.map(({ key, label, dot }) => (
            <div key={key} className="bg-surface-low flex flex-col-reverse rounded-lg p-3.5">
              <dt className="text-on-surface-variant flex items-center gap-2 text-xs">
                <span className={`h-1 w-3 rounded-full ${dot}`} aria-hidden="true" />
                {label}
              </dt>
              <dd className="font-display text-2xl font-semibold tabular-nums">
                {weeks.reduce((sum, item) => sum + item[key], 0)}
              </dd>
            </div>
          ))}
        </dl>

        <div className="flex gap-2">
          <div className="relative h-32 w-4 shrink-0" aria-hidden="true">
            {ticks.map((tick) => (
              <span
                key={tick}
                className="text-on-surface-variant absolute right-0 -translate-y-1/2 text-[11px] tabular-nums"
                style={{ top: `${y(tick)}%` }}
              >
                {tick}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div
              role="group"
              tabIndex={0}
              aria-label="Activity in each week. Use the left and right arrow keys to read a week."
              onKeyDown={onKeyDown}
              onBlur={() => setActive(null)}
              onPointerLeave={() => setActive(null)}
              className="relative h-32 rounded-sm"
            >
              {ticks.map((tick) => (
                <span
                  key={tick}
                  className="border-outline-variant/60 absolute inset-x-0 border-t"
                  style={{ top: `${y(tick)}%` }}
                />
              ))}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 size-full overflow-visible"
                aria-hidden="true"
              >
                {lines.map(({ key, stroke }) => (
                  <polyline
                    key={key}
                    points={weeks.map((item, index) => `${x(index)},${y(item[key])}`).join(' ')}
                    fill="none"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className={stroke}
                  />
                ))}
              </svg>
              {week && (
                <>
                  <span
                    className="border-outline absolute inset-y-0 border-l border-dashed"
                    style={{ left: `${x(active!)}%` }}
                  />
                  {lines.map(({ key, dot }) => (
                    <span
                      key={key}
                      className={`ring-surface-lowest absolute size-2.5 -translate-1/2 rounded-full ring-2 ${dot}`}
                      style={{ left: `${x(active!)}%`, top: `${y(week[key])}%` }}
                    />
                  ))}
                  <div
                    className="bg-tertiary text-on-tertiary pointer-events-none absolute -top-9 z-10 -translate-x-1/2 rounded-md px-3 py-1.5 text-center text-xs whitespace-nowrap shadow-lg"
                    style={{ left: `clamp(5rem, ${x(active!)}%, calc(100% - 5rem))` }}
                  >
                    <p className="font-semibold">{summary!.join(' · ')}</p>
                    <p className="opacity-80">Week from {dayOf.format(week.start)}</p>
                  </div>
                </>
              )}
              <div className="absolute inset-0 flex">
                {weeks.map((item, index) => (
                  <span
                    key={item.start.getTime()}
                    className="flex-1"
                    onPointerEnter={() => setActive(index)}
                    onPointerDown={() => setActive(index)}
                  />
                ))}
              </div>
            </div>
            <div className="mt-2 flex" aria-hidden="true">
              {weeks.map(({ start }) => (
                <span
                  key={start.getTime()}
                  className="text-on-surface-variant flex-1 text-center text-[11px] whitespace-nowrap"
                >
                  {dayOf.format(start)}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="sr-only" role="status">
        {week && `Week from ${dayOf.format(week.start)}: ${summary!.join(', ')}`}
      </p>
      <details className="mt-3">
        <summary className="text-primary cursor-pointer text-xs font-semibold">
          Show as a table
        </summary>
        <Table head={['Week from', 'Doctor visits', 'Lab tests']}>
          {weeks.map(({ start, visits, labs }) => (
            <tr key={start.getTime()}>
              <td>{dayOf.format(start)}</td>
              <td className="tabular-nums">{visits}</td>
              <td className="tabular-nums">{labs}</td>
            </tr>
          ))}
        </Table>
      </details>
    </Card>
  );
}
