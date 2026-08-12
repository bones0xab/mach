// ─────────────────────────────────────────────────────────────────────────────
// HTFZonesPanel — displays higher-timeframe S/R confluence zones
// Shows zone type, timeframe, strength score/tier, and contributing sources.
// Rendered in the right column of the Market Direction module.
// ─────────────────────────────────────────────────────────────────────────────
import type { MarketStructureResult, HTFZone, ZoneStrengthTier } from '../../types/marketStructure';
import { Layers, TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface Props { result: MarketStructureResult }

// Source type labels shown as compact badges inside each zone row
const SOURCE_LABELS: Record<string, string> = {
  prev_period:       'Prev H/L',
  swing_pivot:       'Pivot',
  round_number:      'Round#',
  period_close:      'Close',
  liquidity_cluster: 'EQH/EQL',
};

const TIER_CONFIG: Record<ZoneStrengthTier, { cls: string; dot: string }> = {
  critical: { cls: 'htf-tier--critical', dot: '★' },
  strong:   { cls: 'htf-tier--strong',   dot: '●' },
  moderate: { cls: 'htf-tier--moderate', dot: '◐' },
  weak:     { cls: 'htf-tier--weak',     dot: '○' },
};

const TF_ORDER: Record<string, number> = { monthly: 3, weekly: 2, daily: 1 };

export function HTFZonesPanel({ result }: Props) {
  const htf = result.htfAnalysis;
  if (!htf || htf.zones.length === 0) return null;

  const { zones, htfBias, htfBiasNote } = htf;

  // Split into resistance (above) and support (below/near) for display ordering
  const resistanceZones = zones.filter((z) => z.type === 'resistance')
    .sort((a, b) => a.price - b.price);  // nearest resistance first (lowest)
  const supportZones    = zones.filter((z) => z.type !== 'resistance')
    .sort((a, b) => b.price - a.price);  // nearest support first (highest)

  const BiasIcon = htfBias === 'bullish' ? TrendingUp : htfBias === 'bearish' ? TrendingDown : Minus;
  const biasCls  = htfBias === 'bullish' ? 'htf-bias--bull' : htfBias === 'bearish' ? 'htf-bias--bear' : 'htf-bias--neutral';

  return (
    <div className="htf-panel">
      {/* Header */}
      <div className="htf-panel__header">
        <Layers size={14} className="text-blue-400" />
        <span className="htf-panel__title">HTF Support &amp; Resistance</span>
        <span className="htf-panel__sub">D/W/M</span>
      </div>

      {/* HTF bias badge */}
      <div className={`htf-bias-badge ${biasCls}`}>
        <BiasIcon size={12} />
        <span>{htfBias.charAt(0).toUpperCase() + htfBias.slice(1)} Structure</span>
      </div>
      <p className="htf-bias-note">{htfBiasNote}</p>

      {/* Resistance zones (above current price) */}
      {resistanceZones.length > 0 && (
        <div className="htf-section">
          <div className="htf-section__label">
            <span className="htf-dot htf-dot--res" />
            Resistance Zones
          </div>
          {resistanceZones.map((zone, i) => (
            <ZoneRow key={`r-${i}`} zone={zone} currentPrice={result.currentPrice} />
          ))}
        </div>
      )}

      {/* Support zones (at or below current price) */}
      {supportZones.length > 0 && (
        <div className="htf-section">
          <div className="htf-section__label">
            <span className="htf-dot htf-dot--sup" />
            Support Zones
          </div>
          {supportZones.map((zone, i) => (
            <ZoneRow key={`s-${i}`} zone={zone} currentPrice={result.currentPrice} />
          ))}
        </div>
      )}

      {/* Legend */}
      <div className="htf-legend">
        <span className="htf-legend__item"><span className="htf-tier--critical htf-legend__dot">★</span> Critical</span>
        <span className="htf-legend__item"><span className="htf-tier--strong   htf-legend__dot">●</span> Strong</span>
        <span className="htf-legend__item"><span className="htf-tier--moderate htf-legend__dot">◐</span> Moderate</span>
        <span className="htf-legend__item"><span className="htf-tier--weak     htf-legend__dot">○</span> Weak</span>
      </div>
    </div>
  );
}

// ── Individual zone row ───────────────────────────────────────────────────────
function ZoneRow({ zone, currentPrice }: { zone: HTFZone; currentPrice: number }) {
  const { cls, dot } = TIER_CONFIG[zone.strengthTier];
  const isAbove   = zone.price > currentPrice;
  const distPct   = Math.abs(zone.price - currentPrice) / currentPrice * 100;

  // Deduplicate sources for display and sort by highest timeframe first
  const uniqueSources = Array.from(
    new Map(zone.sources.map((s) => [`${s.type}-${s.timeframe}`, s])).values()
  ).sort((a, b) => TF_ORDER[b.timeframe] - TF_ORDER[a.timeframe]).slice(0, 3);

  const tfBadgeCls = zone.timeframe === 'monthly' ? 'htf-tf--monthly'
    : zone.timeframe === 'weekly' ? 'htf-tf--weekly' : 'htf-tf--daily';

  return (
    <div className={`htf-zone-row htf-zone-row--${zone.type}`}>
      {/* Left: tier indicator + price */}
      <div className="htf-zone-left">
        <span className={`htf-tier-dot ${cls}`}>{dot}</span>
        <div className="htf-zone-price-block">
          <span className="htf-zone-price">{zone.price.toFixed(2)}</span>
          <span className="htf-zone-range">{zone.bottom.toFixed(2)}–{zone.top.toFixed(2)}</span>
        </div>
      </div>

      {/* Right: badges */}
      <div className="htf-zone-right">
        {/* Timeframe badge */}
        <span className={`htf-tf-badge ${tfBadgeCls}`}>
          {zone.timeframe.charAt(0).toUpperCase()}
        </span>
        {/* Strength score */}
        <span className="htf-score">{zone.strengthScore}</span>
        {/* Distance from current price */}
        <span className={`htf-dist ${isAbove ? 'htf-dist--above' : 'htf-dist--below'}`}>
          {isAbove ? '↑' : '↓'}{distPct.toFixed(1)}%
        </span>
      </div>

      {/* Source tags */}
      <div className="htf-sources">
        {uniqueSources.map((src, i) => (
          <span key={i} className={`htf-source-tag htf-source-tag--${src.timeframe}`}>
            {SOURCE_LABELS[src.type] ?? src.type}
          </span>
        ))}
      </div>
    </div>
  );
}
