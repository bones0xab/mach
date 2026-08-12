// ─────────────────────────────────────────────────────────────────────────────
// 💎 Diamond Algo Premium v2 Panel
// New sections vs v1:  Volume analysis · S/R Pivots · Multi-timeframe alignment
// ─────────────────────────────────────────────────────────────────────────────
import { useMemo, useEffect, useState, useRef } from 'react';
import {
  Gem, TrendingUp, TrendingDown, Zap, BarChart3,
  Layers, Clock, Target, Minus, RefreshCw,
  CheckCircle2, XCircle, Bell,
} from 'lucide-react';
import { analyzeV2, buildRsi, buildMacd } from '../../utils/diamondAlgoV2';
import type { OHLCBar } from '../../types/marketStructure';

// ─── MTF timeframes we fetch ──────────────────────────────────────────────────
const MTF_TFS = [
  { key: '5m',  label: '5m'  },
  { key: '15m', label: '15m' },
  { key: '30m', label: '30m' },
  { key: '1h',  label: '1H'  },
  { key: '4h',  label: '4H'  },
  { key: '1d',  label: '1D'  },
] as const;

type MTFKey = typeof MTF_TFS[number]['key'];
type BiasMap = Record<MTFKey, boolean | null>;

interface Props {
  ohlcData: OHLCBar[];
  instrument: string;         // e.g. 'NAS100'
  color: string;
}

// ─── MTF bias: RSI > 50 OR MACD bull  (Pine: score >= 1 of 2 = bull) ─────────
async function fetchTFBias(instrument: string, tf: string): Promise<boolean | null> {
  try {
    const res = await fetch(`/api/market/${instrument}/${tf}`);
    if (!res.ok) return null;
    const { bars } = (await res.json()) as { bars: OHLCBar[] };
    if (!bars || bars.length < 30) return null;
    const closes    = bars.map(b => b.close);
    const rsiSeries = buildRsi(closes, 14);
    const [ml, sl]  = buildMacd(closes, 12, 26, 9);
    const i         = closes.length - 1;
    const rsiBull   = rsiSeries[i] > 50;
    const macdBull  = ml[i] > sl[i];
    return (rsiBull ? 1 : 0) + (macdBull ? 1 : 0) >= 1;
  } catch {
    return null;
  }
}

// ─── Custom hook — fetches all TF biases once per instrument ─────────────────
function useMTFBias(instrument: string) {
  const [biases, setBiases]   = useState<Partial<BiasMap>>({});
  const [loading, setLoading] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    // abort any previous in-flight fetches
    if (controllerRef.current) controllerRef.current.abort();
    controllerRef.current = new AbortController();

    setLoading(true);
    setBiases({});

    let cancelled = false;

    (async () => {
      const results = await Promise.allSettled(
        MTF_TFS.map(({ key }) =>
          fetchTFBias(instrument, key).then(b => ({ key, bias: b })),
        ),
      );
      if (cancelled) return;
      const map: Partial<BiasMap> = {};
      results.forEach(r => {
        if (r.status === 'fulfilled') map[r.value.key as MTFKey] = r.value.bias;
      });
      setBiases(map);
      setLoading(false);
    })();

    return () => { cancelled = true; };
  }, [instrument]);

  const refresh = () => {
    setBiases({});
    setLoading(true);
    Promise.allSettled(
      MTF_TFS.map(({ key }) =>
        fetchTFBias(instrument, key).then(b => ({ key, bias: b })),
      ),
    ).then(results => {
      const map: Partial<BiasMap> = {};
      results.forEach(r => {
        if (r.status === 'fulfilled') map[r.value.key as MTFKey] = r.value.bias;
      });
      setBiases(map);
      setLoading(false);
    });
  };

  const bullCount = Object.values(biases).filter(v => v === true).length;
  const totalDone = Object.keys(biases).length;

  return { biases, loading, refresh, bullCount, totalDone };
}

// ─────────────────────────────────────────────────────────────────────────────
// Main panel component
// ─────────────────────────────────────────────────────────────────────────────
export function DiamondAlgoV2Panel({ ohlcData, instrument, color }: Props) {
  const r = useMemo(() => analyzeV2(ohlcData), [ohlcData]);
  const { biases, loading: mtfLoading, refresh, bullCount, totalDone } = useMTFBias(instrument);

  const isBull      = r.marketDirection === 'BULLISH';
  const mtfBullPct  = totalDone > 0 ? Math.round((bullCount / totalDone) * 100) : 0;
  const mtfTrend    = bullCount >= 4 ? 'BULLISH' : bullCount >= 2 ? 'MIXED' : 'BEARISH';
  const mtfTrendCls = bullCount >= 4 ? 'bull' : bullCount >= 2 ? 'mixed' : 'bear';

  const pip    = ohlcData.length ? ohlcData[ohlcData.length - 1].close : 0;
  const fmt    = (p: number) => pip > 1000 ? p.toFixed(0) : p.toFixed(2);

  return (
    <div className="dav2-panel">

      {/* ══ Header ══════════════════════════════════════════════════════════ */}
      <div className="dav2-header">
        <div className="dav2-header__gem">
          <Gem size={16} style={{ color }} />
        </div>
        <div className="dav2-header__text">
          <span className="dav2-title">Diamond Algo Premium</span>
          <span className="dav2-version">v2</span>
        </div>
        <span className="dav2-subtitle">Volume · S/R · Multi-TF</span>
      </div>

      {/* ══ Position + Bull Score ════════════════════════════════════════════ */}
      <div className={`dav2-position ${isBull ? 'dav2-position--bull' : 'dav2-position--bear'}`}>
        <div className="dav2-position__left">
          {isBull ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
          <div>
            <div className="dav2-position__label">Current Position</div>
            <div className="dav2-position__value">{r.positionText}</div>
          </div>
        </div>
        <div className="dav2-position__right">
          <div className="dav2-score-ring" style={{ '--score': r.bullScore, '--color': color } as React.CSSProperties}>
            <span className="dav2-score-ring__num">{r.bullScore}</span>
            <span className="dav2-score-ring__den">/4</span>
          </div>
        </div>
      </div>

      {/* ══ Indicator Grid (RSI · MACD · Stoch · Squeeze) ═══════════════════ */}
      <div className="dav2-section-label">
        <Layers size={10} />
        Indicator Analysis
      </div>

      <div className="dav2-grid">
        {/* RSI */}
        <div className="dav2-cell">
          <div className="dav2-cell__label">RSI 14</div>
          <div className="dav2-cell__value">{isNaN(r.rsiVal) ? '…' : r.rsiVal.toFixed(1)}</div>
          {/* RSI gauge bar */}
          <div className="dav2-rsi-bar">
            <div
              className="dav2-rsi-bar__fill"
              style={{ width: `${Math.min(100, isNaN(r.rsiVal) ? 0 : r.rsiVal)}%`,
                background: r.rsiVal >= 70 ? 'var(--red)' : r.rsiVal <= 30 ? 'var(--green)' : 'var(--amber)' }}
            />
          </div>
          <div className={`dav2-cell__tag
            ${r.rsiSignal === 'OVERBOUGHT' ? 'tag--red' :
              r.rsiSignal === 'OVERSOLD'   ? 'tag--green' : 'tag--amber'}`}>
            {r.rsiSignal}
          </div>
        </div>

        {/* MACD */}
        <div className="dav2-cell">
          <div className="dav2-cell__label">MACD</div>
          <div className={`dav2-cell__value ${r.macdBull ? 'val--green' : 'val--red'}`}>
            {isNaN(r.macdLine) ? '…' : r.macdLine.toFixed(2)}
          </div>
          <div className="dav2-cell__hint">vs Signal line</div>
          <div className={`dav2-cell__tag ${r.macdBull ? 'tag--green' : 'tag--red'}`}>
            {r.macdSignal}
          </div>
        </div>

        {/* Stoch */}
        <div className="dav2-cell">
          <div className="dav2-cell__label">Stoch %K</div>
          <div className="dav2-cell__value">{isNaN(r.stochK) ? '…' : r.stochK.toFixed(1)}</div>
          <div className="dav2-rsi-bar">
            <div
              className="dav2-rsi-bar__fill"
              style={{ width: `${Math.min(100, isNaN(r.stochK) ? 0 : r.stochK)}%`,
                background: r.stochK > 80 ? 'var(--red)' : r.stochK < 20 ? 'var(--green)' : 'var(--blue)' }}
            />
          </div>
          <div className={`dav2-cell__tag
            ${r.stochSignal === 'OVERBOUGHT' ? 'tag--red' :
              r.stochSignal === 'OVERSOLD'   ? 'tag--green' :
              r.stochBull ? 'tag--green' : 'tag--red'}`}>
            {r.stochSignal}
          </div>
        </div>

        {/* Squeeze */}
        <div className="dav2-cell">
          <div className="dav2-cell__label">Squeeze Mtm</div>
          <div className={`dav2-cell__value ${r.sqzBull ? 'val--green' : 'val--red'}`}>
            {isNaN(r.sqzVal) ? '…' : r.sqzVal.toFixed(4)}
          </div>
          <div className="dav2-cell__hint">{r.sqzLabel}</div>
          <div className={`dav2-cell__tag ${r.sqzBull ? 'tag--green' : 'tag--red'}`}>
            {r.sqzBull ? '▲ Bullish' : '▼ Bearish'}
          </div>
        </div>
      </div>

      {/* ══ Entry Setup Checklist ════════════════════════════════════════════ */}
      <div className="dav2-section-label">
        <CheckCircle2 size={10} />
        Entry Setup
        <span className="dav2-section-sub">Pine: longSignal / shortSignal</span>
      </div>

      {/* Build condition arrays inline */}
      {(() => {
        const longConds = [
          { label: 'MACD Bull',    met: r.macdBull },
          { label: 'Stoch Bull',   met: r.stochBull },
          { label: 'Sqz Bull',     met: r.sqzBull },
          { label: 'RSI < 70',     met: r.rsiVal < 70 },
          { label: 'Vol ≥ 1.5×',   met: r.highVol },
        ];
        const shortConds = [
          { label: 'MACD Bear',    met: !r.macdBull },
          { label: 'Stoch Bear',   met: !r.stochBull },
          { label: 'Sqz Bear',     met: !r.sqzBull },
          { label: 'RSI > 30',     met: r.rsiVal > 30 },
          { label: 'Vol ≥ 1.5×',   met: r.highVol },
        ];
        const longMet  = longConds.filter(c => c.met).length;
        const shortMet = shortConds.filter(c => c.met).length;
        const longReady  = longMet  === 5;
        const shortReady = shortMet === 5;

        const alertStates = [
          { label: 'RSI Overbought',     active: r.rsiVal >= 70,  icon: '🔴', msg: 'RSI Overbought!' },
          { label: 'RSI Oversold',       active: r.rsiVal <= 30,  icon: '🟢', msg: 'RSI Oversold!' },
          { label: 'Squeeze ON',         active: r.sqzOn,          icon: '🔴', msg: 'Coiling — watch breakout' },
          { label: 'Squeeze OFF',        active: r.sqzOff,         icon: '🟢', msg: 'Breakout released' },
          { label: 'High Vol + Long',    active: r.highVol && r.entrySignal === 'BUY',  icon: '🔥', msg: 'LONG + Volume Spike!' },
          { label: 'High Vol + Short',   active: r.highVol && r.entrySignal === 'SELL', icon: '🔥', msg: 'SHORT + Volume Spike!' },
        ];

        return (
          <>
            {/* ─ Dual-column condition tables ─ */}
            <div className="es-cols">
              {/* LONG */}
              <div className={`es-col ${longReady ? 'es-col--long-ready' : 'es-col--long'}`}>
                <div className="es-col__header">
                  <TrendingUp size={10} />
                  <span>LONG</span>
                  <span className="es-col__score">{longMet}/5</span>
                </div>
                <div className="es-progress">
                  <div className="es-progress__fill" style={{ width: `${(longMet / 5) * 100}%`, background: longReady ? 'var(--green)' : 'var(--amber)' }} />
                </div>
                {longConds.map(({ label, met }) => (
                  <div key={label} className={`es-row ${met ? 'es-row--met' : 'es-row--miss'}`}>
                    {met
                      ? <CheckCircle2 size={9} className="es-icon--ok" />
                      : <XCircle      size={9} className="es-icon--no" />}
                    <span className="es-row__label">{label}</span>
                  </div>
                ))}
              </div>

              {/* SHORT */}
              <div className={`es-col ${shortReady ? 'es-col--short-ready' : 'es-col--short'}`}>
                <div className="es-col__header">
                  <TrendingDown size={10} />
                  <span>SHORT</span>
                  <span className="es-col__score">{shortMet}/5</span>
                </div>
                <div className="es-progress">
                  <div className="es-progress__fill" style={{ width: `${(shortMet / 5) * 100}%`, background: shortReady ? 'var(--red)' : 'rgba(239,68,68,0.5)' }} />
                </div>
                {shortConds.map(({ label, met }) => (
                  <div key={label} className={`es-row ${met ? 'es-row--met-short' : 'es-row--miss'}`}>
                    {met
                      ? <CheckCircle2 size={9} className="es-icon--short" />
                      : <XCircle      size={9} className="es-icon--no" />}
                    <span className="es-row__label">{label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* ─ Alert Conditions ─ */}
            <div className="dav2-section-label" style={{ marginTop: 2 }}>
              <Bell size={10} />
              Alert Conditions
              <span className="dav2-section-sub">Live state</span>
            </div>
            <div className="es-alerts">
              {alertStates.map(({ label, active, icon, msg }) => (
                <div key={label} className={`es-alert ${active ? 'es-alert--on' : 'es-alert--off'}`}>
                  <span className="es-alert__icon">{icon}</span>
                  <div className="es-alert__text">
                    <span className="es-alert__label">{label}</span>
                    {active && <span className="es-alert__msg">{msg}</span>}
                  </div>
                  <span className={`es-alert__dot ${active ? 'es-alert__dot--on' : ''}`} />
                </div>
              ))}
            </div>
          </>
        );
      })()}

      {/* ══ Volume Analysis ══════════════════════════════════════════════════ */}
      <div className="dav2-section-label">
        <BarChart3 size={10} />
        Volume Analysis
      </div>

      <div className="dav2-vol-panel">
        <div className="dav2-vol-left">
          <div className="dav2-vol-ratio" style={{ color: r.highVol ? 'var(--green)' : 'var(--amber)' }}>
            {isNaN(r.volRatio) ? '…' : r.volRatio.toFixed(2)}<span className="dav2-vol-x">x</span>
          </div>
          <div className="dav2-vol-label">Vol / MA({20})</div>
        </div>
        <div className="dav2-vol-right">
          <div className={`dav2-vol-badge ${r.highVol ? 'vol-badge--high' : 'vol-badge--low'}`}>
            {r.volSignal}
          </div>
          {/* vol bar — capped at 3x for display */}
          <div className="dav2-vol-bar">
            <div className="dav2-vol-bar__track">
              <div
                className="dav2-vol-bar__fill"
                style={{
                  width: `${Math.min(100, (r.volRatio / 3) * 100)}%`,
                  background: r.highVol ? 'var(--green)' : 'var(--amber)',
                }}
              />
              {/* multiplier threshold marker at 1.5x */}
              <div className="dav2-vol-bar__mark" style={{ left: `${(1.5 / 3) * 100}%` }} />
            </div>
            <div className="dav2-vol-bar__legend">
              <span>0x</span><span style={{ marginLeft: 'auto' }}>3x</span>
            </div>
          </div>
        </div>
      </div>

      {/* ══ S/R Pivot Levels ════════════════════════════════════════════════ */}
      <div className="dav2-section-label">
        <Target size={10} />
        Pivot S/R Levels
      </div>

      <div className="dav2-sr-wrap">
        {/* Resistance */}
        <div className="dav2-sr-col">
          <div className="dav2-sr-col__label dav2-sr-col__label--res">Resistance</div>
          {r.pivotResistances.length === 0 && (
            <div className="dav2-sr-empty">No nearby levels</div>
          )}
          {r.pivotResistances.map((lv, i) => (
            <div key={i} className="dav2-sr-row dav2-sr-row--res">
              <span className="dav2-sr-rank">R{i + 1}</span>
              <span className="dav2-sr-price">{fmt(lv.price)}</span>
            </div>
          ))}
        </div>
        {/* Support */}
        <div className="dav2-sr-col">
          <div className="dav2-sr-col__label dav2-sr-col__label--sup">Support</div>
          {r.pivotSupports.length === 0 && (
            <div className="dav2-sr-empty">No nearby levels</div>
          )}
          {r.pivotSupports.map((lv, i) => (
            <div key={i} className="dav2-sr-row dav2-sr-row--sup">
              <span className="dav2-sr-rank">S{i + 1}</span>
              <span className="dav2-sr-price">{fmt(lv.price)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ══ Multi-Timeframe Alignment ════════════════════════════════════════ */}
      <div className="dav2-section-label">
        <Clock size={10} />
        Timeframe Alignment
        <button
          className="dav2-mtf-refresh"
          onClick={refresh}
          title="Refresh MTF data"
          disabled={mtfLoading}
        >
          <RefreshCw size={9} className={mtfLoading ? 'spin' : ''} />
        </button>
      </div>

      {/* Alignment summary bar */}
      {totalDone > 0 && (
        <div className="dav2-mtf-summary">
          <div className={`dav2-mtf-trend dav2-mtf-trend--${mtfTrendCls}`}>{mtfTrend}</div>
          <div className="dav2-mtf-pct-wrap">
            <div
              className="dav2-mtf-pct-bar"
              style={{ width: `${mtfBullPct}%`, background: bullCount >= 4 ? 'var(--green)' : bullCount >= 2 ? 'var(--amber)' : 'var(--red)' }}
            />
          </div>
          <span className="dav2-mtf-count">{bullCount}/{totalDone} Bull</span>
        </div>
      )}

      <div className="dav2-mtf-table">
        {MTF_TFS.map(({ key, label }) => {
          const bias = biases[key];
          const isLoading = mtfLoading && bias === undefined;
          const isBullish = bias === true;
          const isBearish = bias === false;
          return (
            <div key={key} className={`dav2-mtf-row ${isBullish ? 'mtf--bull' : isBearish ? 'mtf--bear' : 'mtf--loading'}`}>
              <span className="dav2-mtf-tf">{label}</span>
              <div className="dav2-mtf-bar-wrap">
                <div className={`dav2-mtf-pill ${isBullish ? 'mtf-pill--bull' : isBearish ? 'mtf-pill--bear' : 'mtf-pill--wait'}`}>
                  {isLoading || bias === undefined ? (
                    <span className="dav2-mtf-dots">···</span>
                  ) : isBullish ? (
                    <><TrendingUp size={9} /> BULLISH</>
                  ) : isBearish ? (
                    <><TrendingDown size={9} /> BEARISH</>
                  ) : (
                    <><Minus size={9} /> N/A</>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ══ Entry Signal ════════════════════════════════════════════════════ */}
      <div className="dav2-section-label" style={{ marginTop: 2 }}>
        <Zap size={10} />
        Entry Signal
        <span className="dav2-section-sub">Vol-confirmed</span>
      </div>

      <div className={`dav2-signal
        ${r.entrySignalVol === 'BUY'  ? 'dav2-signal--buy'  :
          r.entrySignalVol === 'SELL' ? 'dav2-signal--sell' : 'dav2-signal--none'}`}>
        {r.entrySignalVol === 'BUY'  && <><Zap size={14} /> ⚡ BUY SIGNAL <span className="dav2-signal-vol">Vol ✅</span></>}
        {r.entrySignalVol === 'SELL' && <><Zap size={14} /> ⚡ SELL SIGNAL <span className="dav2-signal-vol">Vol ✅</span></>}
        {r.entrySignalVol === 'NONE' && r.entrySignal === 'BUY'  && <><Zap size={14} />BUY (Low Vol ⚠️)</>}
        {r.entrySignalVol === 'NONE' && r.entrySignal === 'SELL' && <><Zap size={14} />SELL (Low Vol ⚠️)</>}
        {r.entrySignalVol === 'NONE' && r.entrySignal === 'NONE' && <><Minus size={12} /> No Entry Signal</>}
      </div>

      <p className="dav2-footer">💎 Not financial advice — indicator only</p>
    </div>
  );
}
