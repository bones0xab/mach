import type { MarketStructureResult } from '../../types/marketStructure';
import { Zap, ArrowUp, ArrowDown } from 'lucide-react';

interface Props { result: MarketStructureResult }

export function LiquidityPanel({ result }: Props) {
  const { keyLevels: kl, liquidityConcentration, currentPrice } = result;
  const { side, note } = liquidityConcentration;

  return (
    <div className="liquidity-panel">
      {/* Header */}
      <div className="lp-header">
        <Zap size={14} className="text-amber-400" />
        <span className="lp-title">Liquidity Concentration</span>
        <span className={`lp-side-badge lp-side-badge--${side}`}>
          {side === 'above' ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
          {side === 'above' ? 'Buy-Side (Above)' : 'Sell-Side (Below)'}
        </span>
      </div>

      <p className="lp-note">{note}</p>

      {/* Key levels grid */}
      <div className="lp-grid">
        <LevelItem label="PDH" value={kl.previousDayHigh} current={currentPrice} color="#94a3b8" />
        <LevelItem label="PDL" value={kl.previousDayLow}  current={currentPrice} color="#94a3b8" />
        <LevelItem label="PWH" value={kl.previousWeekHigh} current={currentPrice} color="#64748b" />
        <LevelItem label="PWL" value={kl.previousWeekLow}  current={currentPrice} color="#64748b" />
      </div>

      {/* Order blocks */}
      {kl.orderBlocks.length > 0 && (
        <div className="lp-section">
          <div className="lp-section-label">Unmitigated Order Blocks</div>
          {kl.orderBlocks.slice(0, 3).map((ob, i) => (
            <div key={i} className={`ob-item ob-item--${ob.type}`}>
              <span className={`ob-type-dot ob-type-dot--${ob.type}`} />
              <span className="ob-label">{ob.type === 'bullish' ? '🟢 Bullish OB' : '🔴 Bearish OB'}</span>
              <span className="ob-range">{ob.bottom.toFixed(2)} – {ob.top.toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}

      {/* FVGs */}
      {kl.fvgs.length > 0 && (
        <div className="lp-section">
          <div className="lp-section-label">Fair Value Gaps</div>
          {kl.fvgs.slice(0, 3).map((fvg, i) => (
            <div key={i} className={`ob-item ob-item--${fvg.type}`}>
              <span className={`ob-type-dot ob-type-dot--${fvg.type}`} />
              <span className="ob-label">{fvg.type === 'bullish' ? '⬆ Bullish FVG' : '⬇ Bearish FVG'}</span>
              <span className="ob-range">{fvg.bottom.toFixed(2)} – {fvg.top.toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Liquidity clusters */}
      {kl.liquidityLevels.length > 0 && (
        <div className="lp-section">
          <div className="lp-section-label">Equal Highs / Equal Lows</div>
          {kl.liquidityLevels.slice(0, 4).map((lvl, i) => (
            <div key={i} className="ob-item">
              <span className={`ob-type-dot ob-type-dot--${lvl.type === 'equal_highs' ? 'bearish' : 'bullish'}`} />
              <span className="ob-label">{lvl.type === 'equal_highs' ? '⚡ EQH' : '⚡ EQL'}</span>
              <span className="ob-range">{lvl.price.toFixed(2)}</span>
              <span className="ob-count">×{lvl.count}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LevelItem({ label, value, current, color }: { label: string; value: number; current: number; color: string }) {
  if (!value) return null;
  const abovePrice = value > current;
  return (
    <div className="level-item">
      <span className="level-label" style={{ color }}>{label}</span>
      <span className="level-value">{value.toFixed(2)}</span>
      <span className={`level-dir ${abovePrice ? 'level-dir--above' : 'level-dir--below'}`}>
        {abovePrice ? '↑' : '↓'}
      </span>
    </div>
  );
}
