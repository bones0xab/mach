// ─────────────────────────────────────────────────────────────────────────────
// Type definitions for the ForexFactory public JSON mirror
// Source: https://nfs.faireconomy.media/ff_calendar_thisweek.json
// ─────────────────────────────────────────────────────────────────────────────

/** Raw event shape returned by the FF JSON mirror */
export interface RawCalendarEvent {
  title: string;        // e.g. "Non-Farm Employment Change"
  country: string;      // e.g. "USD"
  date: string;         // ISO 8601 datetime string, e.g. "2025-02-07T13:30:00-0500"
  impact: 'High' | 'Medium' | 'Low' | 'Holiday';
  forecast: string;     // e.g. "170K" or "" when not available
  previous: string;     // e.g. "256K"
  actual: string;       // e.g. "143K" – empty string until released
}

/** Processed/enriched event used throughout the app */
export interface CalendarEvent extends RawCalendarEvent {
  id: string;           // Derived: `${date}-${title}-${country}`
  sentimentResult?: SentimentResult;
  isLoadingAI?: boolean;
  aiError?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// AI Sentiment types
// ─────────────────────────────────────────────────────────────────────────────

export type SentimentLabel = 'positive' | 'neutral' | 'negative';

export interface SentimentResult {
  sentiment: SentimentLabel;         // Overall impact on USD
  explanation: string;               // Plain-English "why this matters"
  goldRelevance: 'high' | 'medium' | 'low';
  us100Relevance: 'high' | 'medium' | 'low';
  goldBias: SentimentLabel;          // Specific directional bias for XAUUSD
  us100Bias: SentimentLabel;         // Specific directional bias for US100
  summary: string;                   // One-line summary e.g. "Miss – bearish USD"
}

// ─────────────────────────────────────────────────────────────────────────────
// Filter state
// ─────────────────────────────────────────────────────────────────────────────

export type ImpactFilter = 'All' | 'High' | 'Medium' | 'Low';

export interface FilterState {
  currencies: string[];
  impact: ImpactFilter;
  week: 'lastweek' | 'thisweek' | 'nextweek';
}

// ─────────────────────────────────────────────────────────────────────────────
// Aggregate summary
// ─────────────────────────────────────────────────────────────────────────────

export interface DaySummary {
  date: string;             // "YYYY-MM-DD"
  posCount: number;
  negCount: number;
  neutCount: number;
  netBias: SentimentLabel;
  highImpactMisses: number;
}
