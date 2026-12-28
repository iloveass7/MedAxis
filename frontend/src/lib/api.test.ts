// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, apiGet, apiPost, setAccessToken, setSessionEndHandler } from './api';

const fetchMock = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
const signInRequired = () =>
  Response.json(
    { error: { code: 'SIGN_IN_REQUIRED', message: 'Please sign in.' } },
    { status: 401 },
  );

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  setAccessToken('expired');
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const tokenOf = (init: RequestInit) => new Headers(init.headers).get('Authorization');

it('refreshes once when several requests find the token expired', async () => {
  fetchMock.mockImplementation(async (path, init) => {
    if (path === '/api/auth/refresh') return Response.json({ accessToken: 'fresh' });
    return tokenOf(init) === 'Bearer fresh' ? Response.json({ ok: true }) : signInRequired();
  });
  await Promise.all([apiGet('/a'), apiGet('/b'), apiPost('/c')]);
  const refreshes = fetchMock.mock.calls.filter(([path]) => path === '/api/auth/refresh');
  expect(refreshes).toHaveLength(1);
});

it('ends the session when the refresh is refused', async () => {
  const onEnd = vi.fn();
  setSessionEndHandler(onEnd);
  fetchMock.mockImplementation(async () => signInRequired());
  await expect(apiGet('/a')).rejects.toBeInstanceOf(ApiError);
  expect(onEnd).toHaveBeenCalledOnce();
});

it('accepts a success without a body, but not a proxy page', async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }));
  await expect(apiPost('/a')).resolves.toBeUndefined();
  fetchMock.mockResolvedValueOnce(
    new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }),
  );
  await expect(apiPost('/a')).rejects.toBeInstanceOf(ApiError);
});
