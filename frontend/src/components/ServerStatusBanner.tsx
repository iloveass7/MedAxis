import { useQuery } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { apiGet } from '../lib/api';

const RETRY_MS = 3000;

/**
 * The free API host sleeps when idle and takes up to a minute to wake.
 * This explains the wait and keeps trying until the server is ready.
 */
export function ServerStatusBanner() {
  const { isSuccess, isError } = useQuery({
    queryKey: ['server-ready'],
    queryFn: ({ signal }) => apiGet<{ status: string }>('/health/ready', signal),
    retry: false,
    staleTime: Infinity,
    refetchInterval: (query) => (query.state.status === 'error' ? RETRY_MS : false),
  });

  return (
    <div role="status">
      {isError && !isSuccess && (
        <p className="bg-warning-container text-on-warning-container flex items-center justify-center gap-2 px-4 py-2.5 text-center">
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
          Starting the server. This can take up to a minute, and the page will continue by itself.
        </p>
      )}
    </div>
  );
}
