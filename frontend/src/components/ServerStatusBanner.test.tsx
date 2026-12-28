import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ServerStatusBanner } from './ServerStatusBanner';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function renderBanner() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ServerStatusBanner />
    </QueryClientProvider>,
  );
  await act(() => vi.advanceTimersByTimeAsync(100));
}

it('explains the wait, then disappears once the server is ready', async () => {
  fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }));
  fetchMock.mockResolvedValue(Response.json({ status: 'ready' }));

  await renderBanner();
  expect(screen.getByText(/Starting the server/)).toBeInTheDocument();

  await act(() => vi.advanceTimersByTimeAsync(3500));
  expect(screen.queryByText(/Starting the server/)).not.toBeInTheDocument();
});

it('shows nothing when the server is already running', async () => {
  fetchMock.mockResolvedValue(Response.json({ status: 'ready' }));
  await renderBanner();
  expect(screen.queryByText(/Starting the server/)).not.toBeInTheDocument();
});
