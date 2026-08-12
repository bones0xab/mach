import type { GVISnapshot } from '../types/volatility';

export async function fetchGVI(): Promise<GVISnapshot> {
  const res = await fetch('/api/market/XAUUSD/volatility');
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<GVISnapshot>;
}
