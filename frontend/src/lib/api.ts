export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, { signal });
  // A sleeping host or proxy may answer with an HTML page instead of JSON.
  const body = await response.json().catch(() => null);

  if (!response.ok || body === null) {
    throw new ApiError(
      response.status,
      body?.error?.code ?? 'UNREACHABLE',
      body?.error?.message ?? 'The server could not be reached.',
    );
  }
  return body as T;
}
