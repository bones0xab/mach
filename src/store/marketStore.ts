import { create } from 'zustand';
import type { InstrumentState, Timeframe } from '../types/marketStructure';
import { fetchMarketAnalysis } from '../services/marketApi';

interface MarketStore {
  instruments: Record<string, InstrumentState>;
  activeInstrument: 'NAS100' | 'XAUUSD';
  setActiveInstrument: (key: 'NAS100' | 'XAUUSD') => void;
  analyze: (key: 'NAS100' | 'XAUUSD', timeframe?: Timeframe) => Promise<void>;
  setTimeframe: (key: 'NAS100' | 'XAUUSD', tf: Timeframe) => void;
}

const defaultState = (key: 'NAS100' | 'XAUUSD'): InstrumentState => ({
  key,
  result: null,
  isLoading: false,
  error: null,
  selectedTimeframe: '4h',
});

export const useMarketStore = create<MarketStore>((set, get) => ({
  instruments: {
    NAS100: defaultState('NAS100'),
    XAUUSD: defaultState('XAUUSD'),
  },
  activeInstrument: 'NAS100',

  setActiveInstrument: (key) => set({ activeInstrument: key }),

  setTimeframe: (key, tf) =>
    set((s) => ({
      instruments: {
        ...s.instruments,
        [key]: { ...s.instruments[key], selectedTimeframe: tf },
      },
    })),

  analyze: async (key, timeframe) => {
    const tf = timeframe ?? get().instruments[key].selectedTimeframe;
    set((s) => ({
      instruments: {
        ...s.instruments,
        [key]: { ...s.instruments[key], isLoading: true, error: null },
      },
    }));
    try {
      const result = await fetchMarketAnalysis(key, tf);
      set((s) => ({
        instruments: {
          ...s.instruments,
          [key]: { ...s.instruments[key], result, isLoading: false },
        },
      }));
    } catch (err) {
      set((s) => ({
        instruments: {
          ...s.instruments,
          [key]: {
            ...s.instruments[key],
            isLoading: false,
            error: err instanceof Error ? err.message : 'Analysis failed',
          },
        },
      }));
    }
  },
}));
