import { useMarketStore } from '../../store/marketStore';
import { INSTRUMENT_META } from '../../services/marketApi';
import type { Timeframe } from '../../types/marketStructure';
import { KeyLevelsChart } from './KeyLevelsChart';
import { BiasCard } from './BiasCard';
import { LiquidityPanel } from './LiquidityPanel';
import { HTFZonesPanel } from './HTFZonesPanel';
import { DiamondAlgoV2Panel } from './DiamondAlgoV2Panel';
import { DiamondAlgoPanel } from './DiamondAlgoPanel';
import { PPONavigatorChart } from './PPONavigatorChart';
import { RefreshCw, BrainCircuit, Loader2, AlertCircle, BarChart2 } from 'lucide-react';

const INSTRUMENTS = ['NAS100', 'XAUUSD'] as const;
const TIMEFRAMES: { key: Timeframe; label: string }[] = [
  { key: '5m',  label: '5m' },
  { key: '15m', label: '15m' },
  { key: '30m', label: '30m' },
  { key: '1h',  label: '1H' },
  { key: '4h',  label: '4H' },
  { key: '1d',  label: '1D' },
];

export function MarketDirectionModule() {
  const { instruments, activeInstrument, setActiveInstrument, analyze, setTimeframe } = useMarketStore();
  const state = instruments[activeInstrument];
  const meta  = INSTRUMENT_META[activeInstrument];

  const handleAnalyze = () => analyze(activeInstrument);
  const handleTF = (tf: Timeframe) => {
    setTimeframe(activeInstrument, tf);
  };

  return (
    <div className="market-module">
      {/* ── Toolbar ── */}
      <div className="market-toolbar">
        {/* Instrument tabs */}
        <div className="market-inst-tabs">
          {INSTRUMENTS.map((key) => {
            const m = INSTRUMENT_META[key];
            return (
              <button
                key={key}
                className={`inst-tab ${activeInstrument === key ? 'inst-tab--active' : ''}`}
                style={activeInstrument === key ? { borderColor: m.color, color: m.color } : {}}
                onClick={() => setActiveInstrument(key)}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Timeframe selector */}
        <div className="market-tf-pills">
          {TIMEFRAMES.map(({ key, label }) => (
            <button
              key={key}
              className={`pill ${state.selectedTimeframe === key ? 'pill--active' : ''}`}
              onClick={() => handleTF(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Analyze button */}
        <button
          className={`btn-analyze-market ${state.isLoading ? 'btn-analyze--loading' : ''}`}
          onClick={handleAnalyze}
          disabled={state.isLoading}
        >
          {state.isLoading ? (
            <><Loader2 size={14} className="spin" /> Analyzing…</>
          ) : state.result ? (
            <><RefreshCw size={14} /> Refresh</>
          ) : (
            <><BrainCircuit size={14} /> Analyze</>
          )}
        </button>
      </div>

      {/* ── Content ── */}
      {state.isLoading && (
        <div className="state-screen">
          <Loader2 size={32} className="spin text-violet-400" />
          <p>Fetching market data + running SMC analysis…</p>
          <p className="state-screen__hint">This may take 10–30 seconds on first run.</p>
        </div>
      )}

      {state.error && !state.isLoading && (
        <div className="state-screen state-screen--error">
          <AlertCircle size={32} />
          <p>{state.error}</p>
          <p className="state-screen__hint">Check that the backend server is running: <code>npm run dev:all</code></p>
        </div>
      )}

      {!state.result && !state.isLoading && !state.error && (
        <div className="state-screen">
          <BarChart2 size={40} className="text-slate-600" />
          <p className="text-slate-400 font-medium">Select an instrument and timeframe, then click <strong>Analyze</strong>.</p>
          <p className="state-screen__hint">
            The SMC engine will detect swing points, order blocks, FVGs, liquidity pools and generate an AI-powered path explanation.
          </p>
        </div>
      )}

      {state.result && !state.isLoading && (
        <div className="market-content">
          {/* Left column: Chart + Path */}
          <div className="market-left">
            {/* Bias card */}
            <BiasCard
              bias={state.result.bias}
              confidence={state.result.confidence}
              currentPrice={state.result.currentPrice}
              instrumentLabel={state.result.instrumentLabel}
              color={meta.color}
              analyzedAt={state.result.analyzedAt}
            />

            {/* Chart */}
            <KeyLevelsChart result={state.result} color={meta.color} />

            {/* 📊 PPO Navigator — dual-pane subchart */}
            <PPONavigatorChart
              ohlcData={state.result.ohlcData}
              color={meta.color}
            />

            {/* 💎 Diamond Algo Premium v2 — Volume · S/R · Multi-TF */}
            <DiamondAlgoV2Panel
              ohlcData={state.result.ohlcData}
              instrument={activeInstrument}
              color={meta.color}
            />

            {/* 💎 Diamond Algo v1 — Core indicator summary */}
            <DiamondAlgoPanel ohlcData={state.result.ohlcData} color={meta.color} />

            {/* AI Path explanation */}
            <div className="path-panel">
              <div className="path-panel__header">
                <BrainCircuit size={14} className="text-violet-400" />
                <span className="path-panel__title">AI Market Path (SMC / ICT)</span>
                <span className="path-panel__tf">{state.result.timeframe.toUpperCase()}</span>
              </div>
              <p className="path-panel__text">{state.result.targetPath}</p>
            </div>
          </div>

          {/* Right column: HTF S/R zones + Liquidity panel */}
          <div className="market-right">
            <HTFZonesPanel result={state.result} />
            <LiquidityPanel result={state.result} />
          </div>
        </div>
      )}
    </div>
  );
}
