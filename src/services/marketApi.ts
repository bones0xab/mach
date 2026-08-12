import type { MarketStructureResult, InstrumentState, Timeframe } from '../types/marketStructure';

export async function fetchMarketAnalysis(
  instrument: 'NAS100' | 'XAUUSD',
  timeframe: Timeframe
): Promise<MarketStructureResult> {
  const res = await fetch(`/api/market/${instrument}/analyze?tf=${timeframe}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<MarketStructureResult>;
}

export const INSTRUMENT_META: Record<InstrumentState['key'], { label: string; color: string; pip: number }> = {
  NAS100: { label: 'NAS100 / US100', color: '#3b82f6', pip: 1 },
  XAUUSD: { label: 'XAUUSD / Gold',  color: '#f59e0b', pip: 0.01 },
};
