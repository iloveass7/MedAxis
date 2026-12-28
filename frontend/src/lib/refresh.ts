import type { QueryClient } from '@tanstack/react-query';

/** Every time a report is loaded, the server records a view, so it is not reloaded by itself. */
export const REPORT_KEY = 'report';

export const refreshData = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== REPORT_KEY });
