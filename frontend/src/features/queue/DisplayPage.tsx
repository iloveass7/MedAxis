import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { Brand } from '../../components/Brand';
import { LiveBadge } from '../../components/status';
import { QueryView } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { formatSerial } from '../../lib/format';
import { LIVE_BACKUP_MS, useLiveSessions } from '../../lib/live';

interface Display {
  doctor: string;
  branch: string;
  room: string | null;
  status: string;
  delayMinutes: number;
  nowServing: number | null;
  waiting: number[];
}

/** Full-screen page for a TV in the waiting room. Shows serials, never names. */
export function DisplayPage() {
  const { sessionId = '' } = useParams();
  const live = useLiveSessions([sessionId]);
  const display = useQuery({
    queryKey: ['display', sessionId],
    queryFn: ({ signal }) => apiGet<Display>(`/sessions/${sessionId}/display`, signal),
    refetchInterval: LIVE_BACKUP_MS,
  });
  return (
    <main className="flex min-h-dvh flex-col p-6 sm:p-10">
      <title>Waiting room · MedAxis</title>
      <QueryView query={display}>
        {(data) => (
          <>
            <header className="flex items-center justify-between">
              <Brand detail={data.branch} />
              <LiveBadge live={live} />
            </header>
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <h1 className="font-display text-3xl font-semibold sm:text-4xl">
                {data.doctor}
                {data.room && <span className="text-on-surface-variant"> · Room {data.room}</span>}
              </h1>
              {data.status === 'CANCELLED' ? (
                <p className="text-error mt-10 text-4xl font-bold">This session is cancelled</p>
              ) : (
                <>
                  <p className="text-on-surface-variant mt-10 text-2xl font-semibold">
                    Now serving
                  </p>
                  <p
                    aria-live="polite"
                    className="font-display text-primary text-[clamp(6rem,24vw,16rem)] leading-none font-bold tabular-nums"
                  >
                    {data.nowServing ? formatSerial(data.nowServing) : '--'}
                  </p>
                  {data.delayMinutes > 0 && (
                    <p className="text-warning mt-4 text-2xl font-semibold">
                      The doctor is about {data.delayMinutes} minutes late
                    </p>
                  )}
                </>
              )}
            </div>
            {data.waiting.length > 0 && (
              <section aria-label="Next serials">
                <p className="text-on-surface-variant mb-3 text-center text-lg font-semibold">
                  Next
                </p>
                <ul className="flex flex-wrap justify-center gap-4">
                  {data.waiting.slice(0, 6).map((serial) => (
                    <li
                      key={serial}
                      className="bg-surface-lowest/90 shadow-card font-display rounded-xl px-7 py-4 text-3xl font-semibold tabular-nums"
                    >
                      {formatSerial(serial)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </QueryView>
    </main>
  );
}
