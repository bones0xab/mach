import { create } from 'zustand';
import type {
  CalendarEvent,
  FilterState,
  ImpactFilter,
  SentimentResult,
} from '../types/calendar';

// ─────────────────────────────────────────────────────────────────────────────
// Route through Express proxy → avoids CORS on the FF mirror
// The Vite dev server proxy forwards /api → http://localhost:3001
// ─────────────────────────────────────────────────────────────────────────────
const CALENDAR_API = '/api/calendar';

function buildEventId(e: { date: string; title: string; country: string }): string {
  return `${e.date}-${e.title}-${e.country}`.replace(/\s+/g, '_');
}

// ─────────────────────────────────────────────────────────────────────────────
// Zustand store
// ─────────────────────────────────────────────────────────────────────────────
interface CalendarStore {
  events: CalendarEvent[];
  isLoading: boolean;
  error: string | null;
  lastFetched: Date | null;
  filters: FilterState;

  // Actions
  fetchCalendar: (week?: FilterState['week']) => Promise<void>;
  setFilter: (key: keyof FilterState, value: unknown) => void;
  toggleCurrency: (currency: string) => void;
  setSentiment: (id: string, result: SentimentResult) => void;
  setLoadingAI: (id: string, loading: boolean) => void;
  setAIError: (id: string, error: string) => void;

  // Derived
  filteredEvents: () => CalendarEvent[];
}

export const useCalendarStore = create<CalendarStore>((set, get) => ({
  events: [],
  isLoading: false,
  error: null,
  lastFetched: null,
  filters: {
    currencies: ['USD'],
    impact: 'All' as ImpactFilter,
    week: 'thisweek',
  },

  fetchCalendar: async (week) => {
    const targetWeek = week ?? get().filters.week;
    set({ isLoading: true, error: null });

    try {
      const url = `${CALENDAR_API}/${targetWeek}`;
      const res = await fetch(url);
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error ?? `HTTP ${res.status} from FF mirror`);
      }

      const raw = (await res.json()) as Omit<CalendarEvent, 'id'>[];

      const events: CalendarEvent[] = raw.map((e) => ({
        ...e,
        id: buildEventId(e),
      }));

      set({
        events,
        isLoading: false,
        lastFetched: new Date(),
        filters: { ...get().filters, week: targetWeek },
      });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to fetch calendar',
      });
    }
  },

  setFilter: (key, value) =>
    set((s) => ({ filters: { ...s.filters, [key]: value } })),

  toggleCurrency: (currency) =>
    set((s) => {
      const curr = s.filters.currencies;
      const next = curr.includes(currency)
        ? curr.filter((c) => c !== currency)
        : [...curr, currency];
      return { filters: { ...s.filters, currencies: next } };
    }),

  setSentiment: (id, result) =>
    set((s) => ({
      events: s.events.map((e) =>
        e.id === id ? { ...e, sentimentResult: result, isLoadingAI: false } : e
      ),
    })),

  setLoadingAI: (id, loading) =>
    set((s) => ({
      events: s.events.map((e) => (e.id === id ? { ...e, isLoadingAI: loading } : e)),
    })),

  setAIError: (id, error) =>
    set((s) => ({
      events: s.events.map((e) =>
        e.id === id ? { ...e, aiError: error, isLoadingAI: false } : e
      ),
    })),

  filteredEvents: () => {
    const { events, filters } = get();
    return events.filter((e) => {
      const currencyMatch =
        filters.currencies.length === 0 || filters.currencies.includes(e.country);
      const impactMatch =
        filters.impact === 'All' || e.impact === filters.impact;
      return currencyMatch && impactMatch;
    });
  },
}));
