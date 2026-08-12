// ─────────────────────────────────────────────────────────────────────────────
// Gold Volatility Index (GVI) — proxy VIX-style
// ─────────────────────────────────────────────────────────────────────────────
// Methodology (ported from Python script):
//   1. Compute rolling Realized Volatility (short-term 10d, long-term 30d)
//   2. Blend: 60% short + 40% long
//   3. Normalize to 0-100 percentile rank over a rolling 5-year window
//   4. Classify regime: Low / Normal / Elevated / Extreme
// ─────────────────────────────────────────────────────────────────────────────

export interface GVIRow {
  date: string;        // ISO date string
  close: number;
  volShort: number;    // annualized realized vol short-term (%)
  volLong: number;     // annualized realized vol long-term (%)
  blendedVol: number;
  gvi: number | null;  // 0-100
  regime: string;
}

export interface GVISnapshot {
  date: string;
  close: number;
  volShort: number;
  volLong: number;
  blendedVol: number;
  gvi: number;
  regime: string;
  regimeDistribution: Record<string, number>; // last 500 rows
  series: GVIRow[];                            // last 500 rows for charting
}

const SHORT_WINDOW = 10;
const LONG_WINDOW  = 30;
const TRADING_DAYS = 252;
const LOOKBACK_YEARS = 5;
const LOOKBACK_DAYS  = LOOKBACK_YEARS * TRADING_DAYS; // ~1260

// ── Log returns ─────────────────────────────────────────────────────────────
function logReturns(closes: number[]): (number | null)[] {
  return closes.map((c, i) => (i === 0 ? null : Math.log(c / closes[i - 1])));
}

// ── Rolling standard deviation ───────────────────────────────────────────────
function rollingStd(values: (number | null)[], window: number): (number | null)[] {
  return values.map((_, i) => {
    if (i < window - 1) return null;
    const slice = values.slice(i - window + 1, i + 1).filter((v): v is number => v !== null);
    if (slice.length < window) return null;
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / (slice.length - 1);
    return Math.sqrt(variance);
  });
}

// ── Percentile rank of the last element in a window ─────────────────────────
function percentileRank(window: number[]): number {
  const current = window[window.length - 1];
  return (window.filter((v) => v < current).length / window.length) * 100;
}

// ── Classify GVI value ───────────────────────────────────────────────────────
export function classifyRegime(gvi: number | null): string {
  if (gvi === null || isNaN(gvi)) return 'N/A';
  if (gvi < 25)  return 'Low';
  if (gvi < 50)  return 'Normal';
  if (gvi < 75)  return 'Elevated';
  return 'Extreme';
}

// ── Main computation ─────────────────────────────────────────────────────────
export function computeGVI(
  bars: { time: number; close: number }[]
): GVIRow[] {
  const closes = bars.map((b) => b.close);
  const dates  = bars.map((b) => new Date(b.time * 1000).toISOString().slice(0, 10));

  const returns = logReturns(closes);
  const stdShort = rollingStd(returns, SHORT_WINDOW);
  const stdLong  = rollingStd(returns, LONG_WINDOW);

  // Annualize and convert to %
  const volShort = stdShort.map((v) => (v !== null ? v * Math.sqrt(TRADING_DAYS) * 100 : null));
  const volLong  = stdLong.map((v)  => (v !== null ? v * Math.sqrt(TRADING_DAYS) * 100 : null));

  // Blended volatility
  const blended = volShort.map((s, i) => {
    const l = volLong[i];
    if (s === null || l === null) return null;
    return 0.6 * s + 0.4 * l;
  });

  // Compute rolling percentile rank (GVI)
  const gvi: (number | null)[] = blended.map((_, i) => {
    const windowSize = Math.min(LOOKBACK_DAYS, i + 1);
    const slice = blended
      .slice(Math.max(0, i - windowSize + 1), i + 1)
      .filter((v): v is number => v !== null);
    if (slice.length < 60) return null;
    return percentileRank(slice);
  });

  return dates.map((date, i) => ({
    date,
    close:      closes[i],
    volShort:   volShort[i] ?? 0,
    volLong:    volLong[i]  ?? 0,
    blendedVol: blended[i]  ?? 0,
    gvi:        gvi[i],
    regime:     classifyRegime(gvi[i]),
  }));
}

// ── Build snapshot (last data point + series for chart) ──────────────────────
export function buildGVISnapshot(rows: GVIRow[]): GVISnapshot {
  const validRows = rows.filter((r) => r.gvi !== null);
  const series    = validRows.slice(-500);
  const last      = series[series.length - 1];

  const regimeCounts: Record<string, number> = {};
  for (const r of series) {
    regimeCounts[r.regime] = (regimeCounts[r.regime] ?? 0) + 1;
  }

  return {
    date:                last.date,
    close:               last.close,
    volShort:            last.volShort,
    volLong:             last.volLong,
    blendedVol:          last.blendedVol,
    gvi:                 last.gvi as number,
    regime:              last.regime,
    regimeDistribution:  regimeCounts,
    series,
  };
}
