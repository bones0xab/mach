// ─────────────────────────────────────────────────────────────────────────────
// Market Data Fetcher — Yahoo Finance via yahoo-finance2 v3
// Provides OHLC bars for NAS100 (NQ=F) and XAUUSD (GC=F)
// ─────────────────────────────────────────────────────────────────────────────
import YahooFinance from 'yahoo-finance2';
import type { OHLCBar } from '../src/types/marketStructure.js';

const yahooFinance = new YahooFinance();

export const INSTRUMENTS = {
  NAS100: { symbol: 'NQ=F', name: 'NAS100 (Nasdaq 100 Futures)' },
  XAUUSD: { symbol: 'GC=F', name: 'XAUUSD (Gold Futures)' },
} as const;

export type InstrumentKey = keyof typeof INSTRUMENTS;

const TF_DAYS = {
  '5m':  2,
  '15m': 5,
  '30m': 5,
  '1h':  30,
  '4h':  60,
  '1d':  90,
} as const;

const TF_INTERVAL = {
  '5m':  '5m'  as const,
  '15m': '15m' as const,
  '30m': '15m' as const, // aggregated 15m → 30m
  '1h':  '60m' as const,
  '4h':  '60m' as const, // aggregated 1h → 4h
  '1d':  '1d'  as const,
} as const;

export type TFKey = keyof typeof TF_DAYS;

/** Fetch OHLC bars for an instrument and timeframe */
export async function fetchOHLC(
  instrument: InstrumentKey,
  timeframe: TFKey
): Promise<OHLCBar[]> {
  const { symbol } = INSTRUMENTS[instrument];
  const days = TF_DAYS[timeframe];
  const interval = TF_INTERVAL[timeframe];

  const period1 = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const result = await yahooFinance.chart(symbol, {
    interval,
    period1,
    includePrePost: false,
  });

  const bars: OHLCBar[] = (result.quotes ?? [])
    .map((q) => ({
      time: Math.floor(new Date(q.date).getTime() / 1000),
      open:   q.open   ?? 0,
      high:   q.high   ?? 0,
      low:    q.low    ?? 0,
      close:  q.close  ?? 0,
      volume: q.volume ?? 0,
    }))
    .filter((b) => b.open > 0 && b.high > 0);

  // Aggregate 15m → 30m
  if (timeframe === '30m') {
    return aggregateBars(bars, 2);
  }

  // Aggregate 1h → 4h
  if (timeframe === '4h') {
    return aggregateBars(bars, 4);
  }

  return bars;
}

/** Fetch daily bars separately for PDH/PDL/PWH/PWL calculation */
export async function fetchDailyBars(instrument: InstrumentKey): Promise<OHLCBar[]> {
  return fetchOHLC(instrument, '1d');
}

/** Fetch extended daily bars (up to N years) for long-window calculations like GVI */
export async function fetchExtendedDailyBars(
  instrument: InstrumentKey,
  years = 3
): Promise<OHLCBar[]> {
  const { symbol } = INSTRUMENTS[instrument];
  const period1 = new Date(Date.now() - years * 365 * 24 * 60 * 60 * 1000);

  const result = await yahooFinance.chart(symbol, {
    interval: '1d' as const,
    period1,
    includePrePost: false,
  });

  return (result.quotes ?? [])
    .map((q) => ({
      time:   Math.floor(new Date(q.date).getTime() / 1000),
      open:   q.open   ?? 0,
      high:   q.high   ?? 0,
      low:    q.low    ?? 0,
      close:  q.close  ?? 0,
      volume: q.volume ?? 0,
    }))
    .filter((b) => b.close > 0);
}


/** Group daily bars into completed weekly candles (Mon–Fri grouping by ISO week) */
export function aggregateToWeekly(dailyBars: OHLCBar[]): OHLCBar[] {
  if (!dailyBars.length) return [];
  const weekMap = new Map<string, OHLCBar[]>();
  for (const bar of dailyBars) {
    const d = new Date(bar.time * 1000);
    // ISO week key: year-weekNumber
    const jan4 = new Date(d.getFullYear(), 0, 4);
    const dayOfYear = Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86400000);
    const weekNum = Math.ceil((dayOfYear + jan4.getDay()) / 7);
    const key = `${d.getFullYear()}-W${weekNum}`;
    const arr = weekMap.get(key) ?? [];
    arr.push(bar);
    weekMap.set(key, arr);
  }
  const weeks = Array.from(weekMap.values());
  // Exclude the last (possibly incomplete) week
  const completeWeeks = weeks.slice(0, -1);
  return completeWeeks.map((bars) => ({
    time:   bars[0].time,
    open:   bars[0].open,
    high:   Math.max(...bars.map((b) => b.high)),
    low:    Math.min(...bars.map((b) => b.low)),
    close:  bars[bars.length - 1].close,
    volume: bars.reduce((s, b) => s + b.volume, 0),
  }));
}

/** Group daily bars into completed monthly candles */
export function aggregateToMonthly(dailyBars: OHLCBar[]): OHLCBar[] {
  if (!dailyBars.length) return [];
  const monthMap = new Map<string, OHLCBar[]>();
  for (const bar of dailyBars) {
    const d = new Date(bar.time * 1000);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const arr = monthMap.get(key) ?? [];
    arr.push(bar);
    monthMap.set(key, arr);
  }
  const months = Array.from(monthMap.values());
  // Exclude the last (possibly incomplete) month
  const completeMonths = months.slice(0, -1);
  return completeMonths.map((bars) => ({
    time:   bars[0].time,
    open:   bars[0].open,
    high:   Math.max(...bars.map((b) => b.high)),
    low:    Math.min(...bars.map((b) => b.low)),
    close:  bars[bars.length - 1].close,
    volume: bars.reduce((s, b) => s + b.volume, 0),
  }));
}

function aggregateBars(bars: OHLCBar[], period: number): OHLCBar[] {
  const result: OHLCBar[] = [];
  for (let i = 0; i < bars.length; i += period) {
    const chunk = bars.slice(i, i + period);
    if (chunk.length === 0) continue;
    result.push({
      time:   chunk[0].time,
      open:   chunk[0].open,
      high:   Math.max(...chunk.map((b) => b.high)),
      low:    Math.min(...chunk.map((b) => b.low)),
      close:  chunk[chunk.length - 1].close,
      volume: chunk.reduce((sum, b) => sum + b.volume, 0),
    });
  }
  return result;
}
