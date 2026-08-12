import type { CalendarEvent, DaySummary, SentimentLabel } from '../types/calendar';
import { format, parseISO } from 'date-fns';

/** Group events by calendar date (YYYY-MM-DD) */
export function groupByDay(events: CalendarEvent[]): Record<string, CalendarEvent[]> {
  return events.reduce(
    (acc, e) => {
      const day = format(parseISO(e.date), 'yyyy-MM-dd');
      if (!acc[day]) acc[day] = [];
      acc[day].push(e);
      return acc;
    },
    {} as Record<string, CalendarEvent[]>
  );
}

/** Compute aggregate sentiment summary for a set of events */
export function computeDaySummary(events: CalendarEvent[]): Omit<DaySummary, 'date'> {
  let pos = 0,
    neg = 0,
    neut = 0,
    highMisses = 0;

  for (const e of events) {
    if (e.sentimentResult) {
      const s = e.sentimentResult.sentiment;
      if (s === 'positive') pos++;
      else if (s === 'negative') neg++;
      else neut++;
    }

    // Count high-impact events where actual missed forecast
    if (e.impact === 'High' && e.actual && e.forecast) {
      const actualNum = parseFloat(e.actual.replace(/[^0-9.-]/g, ''));
      const forecastNum = parseFloat(e.forecast.replace(/[^0-9.-]/g, ''));
      if (!isNaN(actualNum) && !isNaN(forecastNum) && actualNum !== forecastNum) {
        highMisses++;
      }
    }
  }

  let netBias: SentimentLabel = 'neutral';
  if (pos > neg) netBias = 'positive';
  else if (neg > pos) netBias = 'negative';

  return { posCount: pos, negCount: neg, neutCount: neut, netBias, highImpactMisses: highMisses };
}

/** Format a ForexFactory date string for display */
export function formatEventTime(dateStr: string): string {
  try {
    return format(parseISO(dateStr), 'HH:mm');
  } catch {
    return '–';
  }
}

export function formatEventDay(dateStr: string): string {
  try {
    return format(parseISO(dateStr), 'EEE, MMM d');
  } catch {
    return dateStr;
  }
}

/** Check if an event name is relevant to Gold (XAUUSD) trading */
export const GOLD_RELEVANT_EVENTS = [
  'CPI', 'Consumer Price', 'Inflation', 'PCE', 'Fed', 'FOMC', 'Interest Rate',
  'NFP', 'Non-Farm', 'Employment', 'Unemployment', 'GDP', 'Retail Sales',
  'PPI', 'Durable Goods', 'ISM', 'PMI', 'Jackson Hole', 'Treasury',
];

export function isGoldRelevant(title: string): boolean {
  return GOLD_RELEVANT_EVENTS.some((kw) => title.toLowerCase().includes(kw.toLowerCase()));
}
