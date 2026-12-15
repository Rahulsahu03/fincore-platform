import { env } from '../config/env';

function getAnalyticsBaseUrl(): string {
  const raw = (process.env.ANALYTICS_URL || env.analyticsBaseUrl).trim();
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw;
  }
  // Render's `property: hostport` provides host:port without scheme (e.g. fincore-analytics-xxx.onrender.com:10000)
  const hostOnly = raw.split(':')[0];
  if (hostOnly.includes('.onrender.com')) {
    return `https://${hostOnly}`;
  }
  return `http://${raw}`;
}

export async function fetchAnalyticsHealth(): Promise<{ reachable: boolean; status?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const url = new URL('/health', getAnalyticsBaseUrl());
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { reachable: false };
    const data = (await res.json()) as { status?: string };
    return { reachable: true, status: data.status || 'ok' };
  } catch {
    clearTimeout(timer);
    return { reachable: false };
  }
}

export async function analyzeRiskViaAnalyticsService(
  userId: string,
  observations: Array<{
    transaction_id: string;
    user_id: string;
    amount: string;
    currency: string;
    beneficiary_id: string;
    minutes_since_prev_tx: number;
    is_new_beneficiary: boolean;
  }>,
  correlationId: string
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const url = new URL('/api/v1/risk/analyze', getAnalyticsBaseUrl());
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Service-Secret': env.serviceSharedSecret,
        'X-Correlation-Id': correlationId,
      },
      body: JSON.stringify({ user_id: userId, observations }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { available: false, fallbackUsed: true };
    }
    const data = await res.json();
    return { available: true, fallbackUsed: false, analysis: data };
  } catch {
    clearTimeout(timer);
    return { available: false, fallbackUsed: true };
  }
}
