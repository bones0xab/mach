import { useEffect, useRef } from 'react';
import {
  createChart,
  CandlestickSeries,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  ColorType,
  CrosshairMode,
  LineStyle,
} from 'lightweight-charts';
import type { MarketStructureResult, OHLCBar } from '../../types/marketStructure';

interface Props {
  result: MarketStructureResult;
  color: string;
}

function toChartBar(b: OHLCBar): CandlestickData {
  return { time: b.time as CandlestickData['time'], open: b.open, high: b.high, low: b.low, close: b.close };
}

// Color and line-width lookup for HTF zone strength tiers
const HTF_TIER_STYLE = {
  critical: { width: 2, opacity: 'cc' },  // fuller alpha = more visible
  strong:   { width: 2, opacity: '99' },
  moderate: { width: 1, opacity: '66' },
  weak:     { width: 1, opacity: '44' },
} as const;

export function KeyLevelsChart({ result }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef     = useRef<IChartApi | null>(null);
  const seriesRef    = useRef<ISeriesApi<'Candlestick'> | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0f1219' },
        textColor: '#8892a4',
      },
      grid: {
        vertLines: { color: 'rgba(255,255,255,0.04)' },
        horzLines: { color: 'rgba(255,255,255,0.04)' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
      timeScale: {
        borderColor: 'rgba(255,255,255,0.08)',
        timeVisible: true,
        secondsVisible: false,
      },
      width:  containerRef.current.clientWidth,
      height: 340,
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor:          '#10b981',
      downColor:        '#ef4444',
      borderUpColor:    '#10b981',
      borderDownColor:  '#ef4444',
      wickUpColor:      '#10b981',
      wickDownColor:    '#ef4444',
    });

    chartRef.current  = chart;
    seriesRef.current = series;

    // Resize observer
    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: containerRef.current!.clientWidth });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, []);

  // Update data when result changes
  useEffect(() => {
    const series = seriesRef.current;
    const chart  = chartRef.current;
    if (!series || !chart) return;

    const data = result.ohlcData.map(toChartBar).sort((a, b) => Number(a.time) - Number(b.time));
    series.setData(data);
    const kl = result.keyLevels;

    // ── Previous Day High/Low ────────────────────────────────────────────────
    if (kl.previousDayHigh) {
      series.createPriceLine({ price: kl.previousDayHigh, color: '#94a3b8', lineWidth: 1, lineStyle: LineStyle.Dashed, title: 'PDH', axisLabelVisible: true });
    }
    if (kl.previousDayLow) {
      series.createPriceLine({ price: kl.previousDayLow, color: '#94a3b8', lineWidth: 1, lineStyle: LineStyle.Dashed, title: 'PDL', axisLabelVisible: true });
    }

    // ── Previous Week High/Low ───────────────────────────────────────────────
    if (kl.previousWeekHigh) {
      series.createPriceLine({ price: kl.previousWeekHigh, color: '#64748b', lineWidth: 1, lineStyle: LineStyle.Dotted, title: 'PWH', axisLabelVisible: true });
    }
    if (kl.previousWeekLow) {
      series.createPriceLine({ price: kl.previousWeekLow, color: '#64748b', lineWidth: 1, lineStyle: LineStyle.Dotted, title: 'PWL', axisLabelVisible: true });
    }

    // ── Support / Resistance ─────────────────────────────────────────────────
    kl.support.slice(0, 2).forEach((s) => {
      series.createPriceLine({ price: s, color: '#10b981', lineWidth: 1, lineStyle: LineStyle.Solid, title: 'S', axisLabelVisible: true });
    });
    kl.resistance.slice(0, 2).forEach((r) => {
      series.createPriceLine({ price: r, color: '#ef4444', lineWidth: 1, lineStyle: LineStyle.Solid, title: 'R', axisLabelVisible: true });
    });

    // ── Order Blocks (top + bottom lines) ───────────────────────────────────
    kl.orderBlocks.slice(0, 3).forEach((ob) => {
      const c = ob.type === 'bullish' ? '#10b981' : '#ef4444';
      series.createPriceLine({ price: ob.top,    color: c, lineWidth: 2, lineStyle: LineStyle.Solid, title: `${ob.type === 'bullish' ? '🟢' : '🔴'} OB`, axisLabelVisible: true });
      series.createPriceLine({ price: ob.bottom, color: c, lineWidth: 1, lineStyle: LineStyle.Dashed, title: '', axisLabelVisible: false });
    });

    // ── Liquidity Pool ───────────────────────────────────────────────────────
    const { keyLevels, liquidityConcentration } = result;
    const { side, price: liqPrice } = liquidityConcentration;
    if (liqPrice) {
      const liqColor = side === 'above' ? '#f59e0b' : '#8b5cf6';
      series.createPriceLine({ price: liqPrice, color: liqColor, lineWidth: 2, lineStyle: LineStyle.Dashed, title: `⚡ Liq ${side}`, axisLabelVisible: true });
    }

    // ── FVGs (midline) ───────────────────────────────────────────────────────
    keyLevels.fvgs.slice(0, 3).forEach((fvg) => {
      const mid = (fvg.top + fvg.bottom) / 2;
      series.createPriceLine({ price: mid, color: fvg.type === 'bullish' ? '#10b98180' : '#ef444480', lineWidth: 1, lineStyle: LineStyle.Dotted, title: 'FVG', axisLabelVisible: false });
    });

    // ── HTF S/R Zones (D/W/M confluence) ────────────────────────────────────
    // Overlay top-5 HTF zones as banded price lines — thicker & more prominent
    // than intraday levels to reflect their higher timeframe significance.
    const htfZones = result.htfAnalysis?.zones ?? [];
    htfZones.slice(0, 5).forEach((zone) => {
      const style = HTF_TIER_STYLE[zone.strengthTier];
      const baseColor =
        zone.type === 'support'    ? '#10b981' :
        zone.type === 'resistance' ? '#ef4444' :
        '#f59e0b'; // 'near'
      const color = `${baseColor}${style.opacity}`;
      const tfLabel    = zone.timeframe === 'monthly' ? 'M' : zone.timeframe === 'weekly' ? 'W' : 'D';
      const tierLabel  = zone.strengthTier === 'critical' ? '★' : zone.strengthTier === 'strong' ? '●' : '○';
      const typeLabel  = zone.type === 'support' ? 'S' : zone.type === 'resistance' ? 'R' : '≈';

      // Top boundary (carries the label)
      series.createPriceLine({
        price:            zone.top,
        color,
        lineWidth:        style.width,
        lineStyle:        LineStyle.Solid,
        title:            `${tierLabel} HTF-${tfLabel} ${typeLabel}`,
        axisLabelVisible: true,
      });
      // Bottom boundary (forms the zone band)
      series.createPriceLine({
        price:            zone.bottom,
        color,
        lineWidth:        1,
        lineStyle:        LineStyle.Dashed,
        title:            '',
        axisLabelVisible: false,
      });
    });

    chart.timeScale().fitContent();
  }, [result]);

  return <div ref={containerRef} className="key-levels-chart" />;
}
