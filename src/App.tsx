import { useEffect, useState } from 'react';
import { useCalendarStore } from './store/calendarStore';
import { FilterBar } from './components/FilterBar';
import { EventTable } from './components/EventTable';
import { SummaryHeader } from './components/SummaryHeader';
import { MarketDirectionModule } from './components/market/MarketDirectionModule';
import { GoldVolatilityPanel } from './components/market/GoldVolatilityPanel';
import { Activity, CalendarDays, BarChart2, Flame } from 'lucide-react';

type Tab = 'calendar' | 'market' | 'volatility';

export default function App() {
  const { fetchCalendar } = useCalendarStore();
  const [tab, setTab] = useState<Tab>('calendar');

  useEffect(() => {
    fetchCalendar('thisweek');
  }, [fetchCalendar]);

  return (
    <div className="app">
      {/* ── Top navigation ── */}
      <header className="navbar">
        <div className="navbar__brand">
          <div className="navbar__logo">
            <Activity size={20} />
          </div>
          <div>
            <h1 className="navbar__title">ForexFactory Sentiment Dashboard</h1>
            <p className="navbar__sub">AI-powered economic calendar &amp; market structure analysis</p>
          </div>
        </div>
        <div className="navbar__right">
          <span className="live-dot" title="Live data" />
          <span className="navbar__powered">🦙 Ollama · Local AI</span>
        </div>
      </header>

      {/* ── Tab bar ── */}
      <div className="tab-bar">
        <button
          className={`tab-btn ${tab === 'calendar' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('calendar')}
        >
          <CalendarDays size={15} />
          Economic Calendar
        </button>
        <button
          className={`tab-btn ${tab === 'market' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('market')}
        >
          <BarChart2 size={15} />
          Market Direction
        </button>
        <button
          className={`tab-btn tab-btn--gold ${tab === 'volatility' ? 'tab-btn--active tab-btn--gold-active' : ''}`}
          onClick={() => setTab('volatility')}
        >
          <Flame size={15} />
          Gold Volatility (GVI)
        </button>
      </div>

      {/* ── Main content ── */}
      <main className="main">
        {tab === 'calendar' && (
          <>
            <SummaryHeader />
            <FilterBar />
            <EventTable />
          </>
        )}

        {tab === 'market' && (
          <MarketDirectionModule />
        )}

        {tab === 'volatility' && (
          <GoldVolatilityPanel />
        )}
      </main>

      {/* ── Footer ── */}
      <footer className="footer">
        <span>Calendar: nfs.faireconomy.media — ForexFactory public JSON mirror</span>
        <span>Market data: Yahoo Finance (NQ=F, GC=F) — AI: Ollama local inference — Not financial advice</span>
      </footer>
    </div>
  );
}
