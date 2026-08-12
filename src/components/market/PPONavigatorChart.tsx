// ─────────────────────────────────────────────────────────────────────────────
// PPO Navigator Chart
// Renders two linked lightweight-charts panels:
//   1. Main price chart  — Entry / SL / TP lines + risk/reward fills
//   2. Sub-chart (below) — PPO histogram + PPO line + Signal line + zero line
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useMemo } from 'react';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type LineData,
  type HistogramData,
  ColorType,
  CrosshairMode,
  LineStyle,
} from 'lightweight-charts';
import type { OHLCBar } from '../../types/marketStructure';
import { calculatePPONavigator, type PPOParams, type TradeLevels } from '../../utils/ppoNavigator';

interface Props {
  ohlcData: OHLCBar[];
  color?:   string;        // instrument accent colour
  params?:  PPOParams;
}

function toBar(b: OHLCBar): CandlestickData {
  return { time: b.time as CandlestickData['time'], open: b.open, high: b.high, low: b.low, close: b.close };
}

const CHART_OPTS = {
  layout:  { background: { type: ColorType.Solid, color: '#0a0d14' }, textColor: '#8892a4' },
  grid:    { vertLines: { color: 'rgba(255,255,255,0.03)' }, horzLines: { color: 'rgba(255,255,255,0.03)' } },
  crosshair: { mode: CrosshairMode.Normal },
  rightPriceScale: { borderColor: 'rgba(255,255,255,0.07)' },
  timeScale: { borderColor: 'rgba(255,255,255,0.07)', timeVisible: true, secondsVisible: false },
} as const;

export function PPONavigatorChart({ ohlcData, color = '#8b5cf6', params }: Props) {
  // ── Refs for price chart ────────────────────────────────────────────────────
  const priceRef    = useRef<HTMLDivElement>(null);
  const priceChart  = useRef<IChartApi | null>(null);
  const candlesSeries = useRef<ISeriesApi<'Candlestick'> | null>(null);

  // ── Refs for PPO subchart ────────────────────────────────────────────────────
  const ppoRef      = useRef<HTMLDivElement>(null);
  const ppoChart    = useRef<IChartApi | null>(null);
  const histSeries  = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ppoLineSer  = useRef<ISeriesApi<'Line'> | null>(null);
  const sigLineSer  = useRef<ISeriesApi<'Line'> | null>(null);
  const zeroLineSer = useRef<ISeriesApi<'Line'> | null>(null);

  // ── Create charts once ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!priceRef.current || !ppoRef.current) return;

    // ── Price chart ──────────────────────────────────────────────────────────
    const pc = createChart(priceRef.current, {
      ...CHART_OPTS,
      width:  priceRef.current.clientWidth,
      height: 320,
    });

    const cs = pc.addSeries(CandlestickSeries, {
      upColor: '#10b981', downColor: '#ef4444',
      borderUpColor: '#10b981', borderDownColor: '#ef4444',
      wickUpColor: '#10b981', wickDownColor: '#ef4444',
    });

    priceChart.current   = pc;
    candlesSeries.current = cs;

    // ── PPO sub-chart ────────────────────────────────────────────────────────
    const sc = createChart(ppoRef.current, {
      ...CHART_OPTS,
      width:  ppoRef.current.clientWidth,
      height: 160,
    });

    // Histogram
    const hs = sc.addSeries(HistogramSeries, { priceScaleId: 'right', base: 0 });

    // PPO line (blue)
    const pl = sc.addSeries(LineSeries, {
      color: '#3b82f6', lineWidth: 2, priceScaleId: 'right',
      lastValueVisible: true, priceLineVisible: false,
    });

    // Signal line (orange)
    const sl = sc.addSeries(LineSeries, {
      color: '#f59e0b', lineWidth: 1, lineStyle: LineStyle.Dashed,
      priceScaleId: 'right', lastValueVisible: true, priceLineVisible: false,
    });

    // Zero line (white/muted)
    const zl = sc.addSeries(LineSeries, {
      color: 'rgba(255,255,255,0.2)', lineWidth: 1, lineStyle: LineStyle.Solid,
      priceScaleId: 'right', lastValueVisible: false, priceLineVisible: false,
      crosshairMarkerVisible: false,
    });

    ppoChart.current   = sc;
    histSeries.current = hs;
    ppoLineSer.current = pl;
    sigLineSer.current = sl;
    zeroLineSer.current = zl;

    // ── Sync crosshairs ──────────────────────────────────────────────────────
    pc.timeScale().subscribeVisibleLogicalRangeChange(range => {
      if (range) sc.timeScale().setVisibleLogicalRange(range);
    });
    sc.timeScale().subscribeVisibleLogicalRangeChange(range => {
      if (range) pc.timeScale().setVisibleLogicalRange(range);
    });

    // ── Resize observers ─────────────────────────────────────────────────────
    const ro1 = new ResizeObserver(() => {
      if (priceRef.current) pc.applyOptions({ width: priceRef.current.clientWidth });
    });
    const ro2 = new ResizeObserver(() => {
      if (ppoRef.current) sc.applyOptions({ width: ppoRef.current.clientWidth });
    });
    ro1.observe(priceRef.current);
    ro2.observe(ppoRef.current);

    return () => {
      ro1.disconnect(); ro2.disconnect();
      pc.remove(); sc.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Compute PPO data ───────────────────────────────────────────────────────
  const ppoResults = useMemo(
    () => calculatePPONavigator(ohlcData, params),
    [ohlcData, params],
  );

  // ── Update data when ohlcData / params change ──────────────────────────────
  useEffect(() => {
    const pc = priceChart.current;
    const cs = candlesSeries.current;
    const hs = histSeries.current;
    const pl = ppoLineSer.current;
    const sl = sigLineSer.current;
    const zl = zeroLineSer.current;
    if (!pc || !cs || !hs || !pl || !sl || !zl) return;

    const sorted = [...ohlcData].sort((a, b) => a.time - b.time);

    // ── Candles ───────────────────────────────────────────────────────────────
    cs.setData(sorted.map(toBar));

    // ── PPO sub-chart data ────────────────────────────────────────────────────
    const histData:  HistogramData[] = [];
    const ppoData:   LineData[]      = [];
    const sigData:   LineData[]      = [];
    const zeroData:  LineData[]      = [];

    sorted.forEach((bar, i) => {
      const r = ppoResults[i];
      if (!r || isNaN(r.ppo)) return;
      const t = bar.time as LineData['time'];

      // Histogram: green gradient when positive, red gradient when negative
      // Stronger abs value → more saturated
      const absH  = Math.abs(r.histogram);
      const maxH  = 0.5; // visual cap for saturation
      const sat   = Math.min(absH / maxH, 1);
      const histColor =
        r.histogram > 0
          ? `rgba(${Math.round(16 + (16 * sat))},${Math.round(185 - (50 * sat))},${Math.round(129 - (80 * sat))},${0.5 + 0.5 * sat})`
          : `rgba(${Math.round(239 - (20 * sat))},${Math.round(68 + (10 * sat))},${Math.round(68)},${0.5 + 0.5 * sat})`;

      histData.push({ time: t, value: r.histogram, color: histColor });
      ppoData.push({ time: t, value: r.ppo });
      sigData.push({ time: t, value: r.signal });
      zeroData.push({ time: t, value: 0 });
    });

    hs.setData(histData);
    pl.setData(ppoData);
    sl.setData(sigData);
    zl.setData(zeroData);

    // ── Remove old price lines before adding fresh ones ───────────────────────
    // lightweight-charts v5: series.removeAllPriceLevels() doesn't exist,
    // so we recreate the series — simplest approach for our use case.
    // Instead we just overlay using createPriceLine which persists per-result call.
    // We track them via the result's trade field.

    // ── Overlay trade levels on the main price chart ──────────────────────────
    // Find the most recent signal that has a trade
    let lastTrade: TradeLevels | null = null;
    for (let i = ppoResults.length - 1; i >= 0; i--) {
      if (ppoResults[i].trade) { lastTrade = ppoResults[i].trade; break; }
    }

    if (lastTrade) {
      const t = lastTrade;
      const isLong = t.direction === 'LONG';

      cs.createPriceLine({ price: t.entryPrice, color: '#ffffff',   lineWidth: 2, lineStyle: LineStyle.Solid,  title: `ENTRY ${t.entryPrice.toFixed(2)}`,  axisLabelVisible: true });
      cs.createPriceLine({ price: t.stopLoss,   color: '#ef4444',   lineWidth: 2, lineStyle: LineStyle.Dashed, title: `SL ${t.stopLoss.toFixed(2)}`,        axisLabelVisible: true });
      cs.createPriceLine({ price: t.tp1,        color: '#10b981',   lineWidth: 1, lineStyle: LineStyle.Dashed, title: `TP1 ${t.tp1.toFixed(2)} (1R)`,       axisLabelVisible: true });
      cs.createPriceLine({ price: t.tp2,        color: '#10b981',   lineWidth: 2, lineStyle: LineStyle.Dashed, title: `TP2 ${t.tp2.toFixed(2)} (2R)`,       axisLabelVisible: true });
      cs.createPriceLine({ price: t.tp3,        color: '#10b981',   lineWidth: 2, lineStyle: LineStyle.Solid,  title: `TP3 ${t.tp3.toFixed(2)} (3R)`,       axisLabelVisible: true });

      // Risk zone overlay — Entry ↔ SL (red band)
      const riskTop = isLong ? t.entryPrice : t.stopLoss;
      const riskBot = isLong ? t.stopLoss   : t.entryPrice;
      cs.createPriceLine({ price: riskTop, color: 'rgba(239,68,68,0.15)',  lineWidth: 1, lineStyle: LineStyle.Solid, title: '', axisLabelVisible: false });
      cs.createPriceLine({ price: riskBot, color: 'rgba(239,68,68,0.15)',  lineWidth: 1, lineStyle: LineStyle.Solid, title: '', axisLabelVisible: false });

      // Reward zone overlay — Entry ↔ TP3 (green band)
      const rewardTop = isLong ? t.tp3       : t.entryPrice;
      const rewardBot = isLong ? t.entryPrice : t.tp3;
      cs.createPriceLine({ price: rewardTop, color: 'rgba(16,185,129,0.10)', lineWidth: 1, lineStyle: LineStyle.Solid, title: '', axisLabelVisible: false });
      cs.createPriceLine({ price: rewardBot, color: 'rgba(16,185,129,0.10)', lineWidth: 1, lineStyle: LineStyle.Solid, title: '', axisLabelVisible: false });
    }

    pc.timeScale().fitContent();
    priceChart.current?.timeScale().fitContent();
  }, [ohlcData, ppoResults]);

  // ── Last result for the info bar ───────────────────────────────────────────
  const last    = ppoResults[ppoResults.length - 1];
  const lastTrade = (() => {
    for (let i = ppoResults.length - 1; i >= 0; i--) {
      if (ppoResults[i].trade) return ppoResults[i].trade;
    }
    return null;
  })();

  const signalCount = ppoResults.filter(r => r.bullCross || r.bearCross).length;

  return (
    <div className="ppo-nav-wrap">

      {/* ── Header ── */}
      <div className="ppo-nav-header">
        <div className="ppo-nav-header__left">
          <span className="ppo-nav-title">PPO Navigator</span>
          <span className="ppo-nav-sub">MarkitTick · EMA 12/26/9</span>
        </div>
        <div className="ppo-nav-header__badges">
          {last && (
            <span className={`ppo-dir-badge ${last.direction === 'BULLISH' ? 'ppo-dir-badge--bull' : 'ppo-dir-badge--bear'}`}>
              {last.direction === 'BULLISH' ? '▲' : '▼'} {last.direction}
            </span>
          )}
          {last?.bullCross && <span className="ppo-signal-flash ppo-signal-flash--buy">⚡ LONG</span>}
          {last?.bearCross && <span className="ppo-signal-flash ppo-signal-flash--sell">⚡ SHORT</span>}
          <span className="ppo-nav-count">{signalCount} signals</span>
        </div>
      </div>

      {/* ── Live values bar ── */}
      {last && (
        <div className="ppo-vals">
          <div className="ppo-val">
            <span className="ppo-val__label">PPO</span>
            <span className={`ppo-val__num ${last.ppo > 0 ? 'ppo-green' : 'ppo-red'}`}>{last.ppo.toFixed(4)}</span>
          </div>
          <div className="ppo-val">
            <span className="ppo-val__label">Signal</span>
            <span className="ppo-val__num ppo-amber">{last.signal.toFixed(4)}</span>
          </div>
          <div className="ppo-val">
            <span className="ppo-val__label">Hist</span>
            <span className={`ppo-val__num ${last.histogram > 0 ? 'ppo-green' : 'ppo-red'}`}>{last.histogram.toFixed(4)}</span>
          </div>
          <div className="ppo-val">
            <span className="ppo-val__label">Filters</span>
            <span className={`ppo-val__num ${last.smartFiltersPass ? 'ppo-green' : 'ppo-muted'}`}>
              {last.smartFiltersPass ? '✓ PASS' : '— N/A'}
            </span>
          </div>
        </div>
      )}

      {/* ── Main price chart ── */}
      <div ref={priceRef} className="ppo-price-chart" />

      {/* ── Trade levels panel ── */}
      {lastTrade && (
        <div className={`ppo-trade-levels ${lastTrade.direction === 'LONG' ? 'ppo-trade--long' : 'ppo-trade--short'}`}>
          <div className="ppo-trade-header">
            {lastTrade.direction === 'LONG' ? '▲ LONG SETUP' : '▼ SHORT SETUP'}
            <span className="ppo-trade-rr">Risk: {lastTrade.riskAmount.toFixed(2)}</span>
          </div>
          <div className="ppo-trade-grid">
            <LevelRow label="ENTRY" price={lastTrade.entryPrice} cls="level--entry" />
            <LevelRow label="SL"    price={lastTrade.stopLoss}   cls="level--sl" />
            <LevelRow label="TP1"   price={lastTrade.tp1}        cls="level--tp" rr="1R" />
            <LevelRow label="TP2"   price={lastTrade.tp2}        cls="level--tp" rr="2R" />
            <LevelRow label="TP3"   price={lastTrade.tp3}        cls="level--tp3" rr="3R" />
          </div>
        </div>
      )}

      {/* ── PPO Sub-chart ── */}
      <div className="ppo-sub-label">
        <span className="ppo-sub-label__dot ppo-sub-label__dot--blue" /> PPO
        <span className="ppo-sub-label__dot ppo-sub-label__dot--amber" /> Signal
        <span className="ppo-sub-label__dot ppo-sub-label__dot--muted" /> Zero
      </div>
      <div ref={ppoRef} className="ppo-sub-chart" />
    </div>
  );
}

function LevelRow({ label, price, cls, rr }: { label: string; price: number; cls: string; rr?: string }) {
  return (
    <div className={`ppo-level ${cls}`}>
      <span className="ppo-level__label">{label}</span>
      <span className="ppo-level__price">{price.toFixed(2)}</span>
      {rr && <span className="ppo-level__rr">{rr}</span>}
    </div>
  );
}
