export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: { field: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// Kept in memory only, so a script injected later cannot read it from storage.
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionEnd: () => void = () => {};

export const getAccessToken = () => accessToken;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const setSessionEndHandler = (handler: () => void) => {
  onSessionEnd = handler;
};

async function toError(response: Response): Promise<ApiError> {
  // A sleeping host or proxy may answer with an HTML page instead of JSON.
  const error = (await response.json().catch(() => null))?.error;
  return new ApiError(
    response.status,
    error?.code ?? 'UNREACHABLE',
    error?.message ?? 'The server could not be reached. Please try again.',
    Array.isArray(error?.details) ? error.details : [],
  );
}

interface Options {
  signal?: AbortSignal;
  /** Lets the server recognise a repeated request, so it books or charges only once. */
  idempotencyKey?: string;
}

function send(method: string, path: string, body?: unknown, options: Options = {}) {
  const headers = new Headers();
  if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  return fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: options.signal,
  });
}

/** Requests that fail together share one refresh. */
function refreshOnce(): Promise<boolean> {
  refreshing ??= send('POST', '/auth/refresh')
    .then(async (response) => {
      if (!response.ok) return false;
      accessToken = (await response.json()).accessToken;
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function authorizedFetch(
  method: string,
  path: string,
  body?: unknown,
  options?: Options,
): Promise<Response> {
  let response = await send(method, path, body, options);
  if (response.status === 401 && accessToken) {
    if (await refreshOnce()) response = await send(method, path, body, options);
    if (response.status === 401) {
      accessToken = null;
      onSessionEnd();
    }
  }
  if (!response.ok) throw await toError(response);
  return response;
}

async function request<T>(method: string, path: string, body?: unknown, options?: Options) {
  const response = await authorizedFetch(method, path, body, options);
  const type = response.headers.get('Content-Type');
  // Some successful changes have nothing to send back. A proxy's error page has a type.
  if (response.status === 204 || !type) return undefined as T;
  if (!type.includes('json')) throw await toError(response);
  return (await response.json()) as T;
}

export const apiGet = <T>(path: string, signal?: AbortSignal) =>
  request<T>('GET', path, undefined, { signal });
export const apiPost = <T = void>(path: string, body: unknown = {}, idempotencyKey?: string) =>
  request<T>('POST', path, body, { idempotencyKey });
export const apiPut = <T = void>(path: string, body: unknown) => request<T>('PUT', path, body);
export const apiFile = async (path: string) => (await authorizedFetch('GET', path)).blob();
