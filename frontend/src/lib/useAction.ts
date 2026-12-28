import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../components/Toast';
import { refreshData } from './refresh';

/**
 * Runs a change, then reloads what is on screen. Data is also reloaded after a failure,
 * because the usual cause is that someone else changed the record first.
 */
export function useAction<Input = void, Result = unknown>(
  action: (input: Input) => Promise<Result>,
  options: { success?: string; onSuccess?: (result: Result) => void; quiet?: boolean } = {},
) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: action,
    onSuccess: (result) => {
      if (options.success) toast(options.success);
      options.onSuccess?.(result);
    },
    onError: (error) => {
      if (!options.quiet) toast(error.message, 'error');
    },
    onSettled: () => refreshData(queryClient),
  });
}
