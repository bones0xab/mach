import type { CalendarEvent, SentimentResult } from '../types/calendar';

// ─────────────────────────────────────────────────────────────────────────────
// Sentiment API calls – proxied through the Express server so the
// OpenAI API key is never exposed to the browser.
// ─────────────────────────────────────────────────────────────────────────────

const API_BASE = '/api';

export async function fetchSentiment(event: CalendarEvent): Promise<SentimentResult> {
  const res = await fetch(`${API_BASE}/sentiment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }

  return res.json() as Promise<SentimentResult>;
}

export async function fetchBatchSentiment(
  events: CalendarEvent[]
): Promise<Record<string, SentimentResult | { error: string }>> {
  const res = await fetch(`${API_BASE}/sentiment/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }

  const data = (await res.json()) as { results: Record<string, SentimentResult> };
  return data.results;
}
