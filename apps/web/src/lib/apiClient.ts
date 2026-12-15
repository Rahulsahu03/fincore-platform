const rawPublicApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
const hasValidPublicApiUrl =
  Boolean(rawPublicApiUrl) &&
  !rawPublicApiUrl!.includes('<') &&
  !rawPublicApiUrl!.includes('your-fincore-api-url');

const API_BASE = hasValidPublicApiUrl
  ? rawPublicApiUrl!
  : typeof window !== 'undefined'
    ? '/api/v1'
    : 'http://localhost:4000/api/v1';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('fincore_access_token');
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {}
): Promise<T> {
  const token = getStoredAccessToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({
    success: false,
    error: { code: 'PARSE_ERROR', message: 'Invalid server response' },
  }));

  if (!res.ok || !payload.success) {
    throw new ApiClientError(
      res.status,
      payload?.error?.code || 'API_ERROR',
      payload?.error?.message || `Request failed with status ${res.status}`
    );
  }

  return payload.data as T;
}

export { API_BASE };
