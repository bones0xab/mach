import { useMemo } from 'react';
import { Gem, TrendingUp, TrendingDown, Minus, Activity, Zap } from 'lucide-react';
import { analyze } from '../../utils/diamondAlgo';
import type { OHLCBar } from '../../types/marketStructure';

interface Props {
  ohlcData: OHLCBar[];
  color: string;
}

export function DiamondAlgoPanel({ ohlcData, color }: Props) {
  const result = useMemo(() => analyze(ohlcData), [ohlcData]);
  const { marketDirection, entrySignal, debug } = result;

  const isBuy  = entrySignal === 'BUY';
  const isSell = entrySignal === 'SELL';
  const isNone = entrySignal === 'NONE';
  const isBull = marketDirection === 'BULLISH';

  const rsiLabel =
    debug.rsiVal >= 70 ? 'Overbought' :
    debug.rsiVal <= 30 ? 'Oversold'   : 'Neutral';

  const rsiClass =
    debug.rsiVal >= 70 ? 'da-rsi--ob' :
    debug.rsiVal <= 30 ? 'da-rsi--os' : 'da-rsi--neutral';

  return (
    <div className="da-panel">
      {/* ── Header ── */}
      <div className="da-header">
        <Gem size={13} style={{ color }} />
        <span className="da-title">Diamond Algo Premium</span>
        <span className="da-tag">RSI · MACD · Stoch · Squeeze</span>
      </div>

      {/* ── Market Direction ── */}
      <div className={`da-direction ${isBull ? 'da-direction--bull' : 'da-direction--bear'}`}>
        {isBull ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
        <span>{marketDirection}</span>
        <span className="da-score-badge">{debug.bullScore} / 4</span>
      </div>

      {/* ── Entry Signal ── */}
      <div className={`da-signal ${isBuy ? 'da-signal--buy' : isSell ? 'da-signal--sell' : 'da-signal--none'}`}>
        {isBuy  && <><Zap size={14} /> BUY SIGNAL</>}
        {isSell && <><Zap size={14} /> SELL SIGNAL</>}
        {isNone && <><Minus size={14} /> NO ENTRY SIGNAL</>}
        {!isNone && (
          <span className="da-signal-hint">
            {isBuy  ? 'All bull conditions aligned →' : 'All bear conditions aligned →'}
          </span>
        )}
      </div>

      {/* ── Indicator Grid ── */}
      <div className="da-grid">
        {/* RSI */}
        <div className="da-cell">
          <div className="da-cell__label">RSI (14)</div>
          <div className="da-cell__value">{isNaN(debug.rsiVal) ? '…' : debug.rsiVal.toFixed(1)}</div>
          <div className={`da-cell__tag ${rsiClass}`}>{rsiLabel}</div>
        </div>

        {/* Squeeze Momentum */}
        <div className="da-cell">
          <div className="da-cell__label">Sqz Momentum</div>
          <div className="da-cell__value">{isNaN(debug.sqzVal) ? '…' : debug.sqzVal.toFixed(4)}</div>
          <div className={`da-cell__tag ${debug.sqzVal > 0 ? 'da-cell__tag--bull' : 'da-cell__tag--bear'}`}>
            {debug.sqzVal > 0 ? '▲ Bullish' : '▼ Bearish'}
          </div>
        </div>

        {/* Bull Score */}
        <div className="da-cell">
          <div className="da-cell__label">Bull Score</div>
          <div className="da-cell__value">{debug.bullScore} / 4</div>
          <div className="da-score-bar">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`da-score-bar__seg ${i < debug.bullScore ? 'da-score-bar__seg--active' : ''}`}
                style={i < debug.bullScore ? { background: color } : {}}
              />
            ))}
          </div>
        </div>

        {/* Squeeze State */}
        <div className="da-cell">
          <div className="da-cell__label">Squeeze</div>
          <div className="da-cell__value da-cell__value--sm">
            {debug.sqzOn ? '🔴 ON' : '🟢 OFF'}
          </div>
          <div className="da-cell__hint">
            {debug.sqzOn ? 'BB inside KC — coiling' : 'Expanded — momentum free'}
          </div>
        </div>
      </div>

      {/* ── Condition checklist ── */}
      <div className="da-checklist">
        <CondItem label="MACD Bull" active={debug.bullScore > 0 && isBull} />
        <CondItem label="Stoch Bull" active={debug.bullScore > 1 && isBull} />
        <CondItem label="RSI > 50"   active={debug.rsiVal > 50} />
        <CondItem label="Sqz Bull"   active={debug.sqzVal > 0} />
      </div>

      <p className="da-footer">💎 Not financial advice — indicator signal only</p>
    </div>
  );
}

function CondItem({ label, active }: { label: string; active: boolean }) {
  return (
    <div className={`da-cond ${active ? 'da-cond--on' : 'da-cond--off'}`}>
      <Activity size={9} />
      <span>{label}</span>
      <span className="da-cond__state">{active ? '✓' : '✗'}</span>
    </div>
  );
}
