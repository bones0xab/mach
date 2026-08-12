// ─────────────────────────────────────────────────────────────────────────────
// 💎 Diamond Algo Premium v2 – TypeScript translation
//
// New vs v1:
//   • Volume analysis  (SMA-based filter, vol ratio)
//   • S/R Pivot detection (pivot highs / lows)
//   • Volume-confirmed entry signals
//   • Richer per-indicator state exposed for UI
//
// All helper functions are exported so the MTF hook can reuse RSI + MACD.
// ─────────────────────────────────────────────────────────────────────────────

import type { OHLCBar } from '../types/marketStructure';

// ─── Settings (Pine Script defaults) ──────────────────────────────────────────
const RSI_LEN = 14;  const RSI_OB = 70;  const RSI_OS = 30;
const FAST    = 12;  const SLOW  = 26;   const SIG    = 9;
const K_LEN   = 14;  const D_LEN = 3;    const SMOOTH = 3;
const SQZ_LEN = 20;  const BB_M  = 2.0;  const KC_M   = 1.5;
const VOL_LEN = 20;  const VOL_M = 1.5;
const SR_LEN  = 20;

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface PivotLevel { price: number; time: number; }

export interface DiamondV2Result {
  // Direction
  marketDirection: 'BULLISH' | 'BEARISH';
  bullScore: number;      // 0-4
  positionText: '▲ LONG' | '▼ SHORT';

  // RSI
  rsiVal: number;
  rsiSignal: 'OVERBOUGHT' | 'OVERSOLD' | 'NEUTRAL';

  // MACD
  macdBull: boolean;
  macdLine: number;
  macdSignal: 'BULLISH' | 'BEARISH';

  // Stochastic
  stochBull: boolean;
  stochK: number;
  stochSignal: 'OVERBOUGHT' | 'OVERSOLD' | 'BULLISH' | 'BEARISH';

  // Squeeze
  sqzVal: number;
  sqzBull: boolean;
  sqzOn: boolean;
  sqzOff: boolean;
  sqzLabel: 'SQUEEZE ON 🔴' | 'SQUEEZE OFF 🟢' | 'NEUTRAL';

  // Volume
  volRatio: number;       // volume / volMA
  highVol: boolean;
  volSignal: 'HIGH VOL ✅' | 'LOW VOL ⚠️';
  volMA: number;
  currentVol: number;

  // Entry signals
  entrySignal: 'BUY' | 'SELL' | 'NONE';          // edge-triggered, no vol filter
  entrySignalVol: 'BUY' | 'SELL' | 'NONE';       // edge-triggered, vol-confirmed

  // S/R Pivots
  pivotResistances: PivotLevel[];   // top-5 most recent
  pivotSupports: PivotLevel[];      // top-5 most recent
}

// ─────────────────────────────────────────────────────────────────────────────
// Exported primitive helpers (reused by MTF hook)
// ─────────────────────────────────────────────────────────────────────────────

export function buildSmaOf(src: number[], len: number): number[] {
  const out: number[] = new Array(src.length).fill(NaN);
  for (let i = len - 1; i < src.length; i++) {
    const slice = src.slice(i - len + 1, i + 1);
    if (slice.some(isNaN)) continue;
    out[i] = slice.reduce((a, b) => a + b, 0) / len;
  }
  return out;
}

function stdevOf(src: number[], len: number): number {
  if (src.length < len) return NaN;
  const slice = src.slice(src.length - len);
  const mean  = slice.reduce((a, b) => a + b, 0) / len;
  return Math.sqrt(slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / len);
}

function buildEma(src: number[], len: number): number[] {
  const out: number[] = new Array(src.length).fill(NaN);
  if (src.length < len) return out;
  let ema = src.slice(0, len).reduce((a, b) => a + b, 0) / len;
  out[len - 1] = ema;
  const k = 2 / (len + 1);
  for (let i = len; i < src.length; i++) {
    ema = src[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

/** RSI with Wilder RMA. Exported for MTF hook. */
export function buildRsi(src: number[], len: number): number[] {
  const out: number[] = new Array(src.length).fill(NaN);
  if (src.length < len + 1) return out;
  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < src.length; i++) {
    const d = src[i] - src[i - 1];
    gains.push(d > 0 ? d : 0);
    losses.push(d < 0 ? -d : 0);
  }
  let avgG = gains.slice(0, len).reduce((a, b) => a + b, 0) / len;
  let avgL = losses.slice(0, len).reduce((a, b) => a + b, 0) / len;
  const alpha = 1 / len;
  out[len] = 100 - 100 / (1 + (avgL === 0 ? Infinity : avgG / avgL));
  for (let i = len; i < gains.length; i++) {
    avgG = gains[i] * alpha + avgG * (1 - alpha);
    avgL = losses[i] * alpha + avgL * (1 - alpha);
    out[i + 1] = 100 - 100 / (1 + (avgL === 0 ? Infinity : avgG / avgL));
  }
  return out;
}

/** MACD. Exported for MTF hook. */
export function buildMacd(
  src: number[], fastLen: number, slowLen: number, sigLen: number,
): [number[], number[], number[]] {
  const fastEma = buildEma(src, fastLen);
  const slowEma = buildEma(src, slowLen);
  const macdLine  = fastEma.map((f, i) => isNaN(f) || isNaN(slowEma[i]) ? NaN : f - slowEma[i]);
  const signalLine: number[] = new Array(src.length).fill(NaN);
  const histogram:  number[] = new Array(src.length).fill(NaN);
  let first = -1;
  for (let i = 0; i < macdLine.length; i++) { if (!isNaN(macdLine[i])) { first = i; break; } }
  if (first === -1 || first + sigLen > macdLine.length) return [macdLine, signalLine, histogram];
  let sig = macdLine.slice(first, first + sigLen).reduce((a, b) => a + b, 0) / sigLen;
  signalLine[first + sigLen - 1] = sig;
  const k = 2 / (sigLen + 1);
  for (let i = first + sigLen; i < macdLine.length; i++) {
    sig = macdLine[i] * k + sig * (1 - k);
    signalLine[i] = sig;
    histogram[i] = macdLine[i] - sig;
  }
  return [macdLine, signalLine, histogram];
}

// ─── Private helpers ─────────────────────────────────────────────────────────

function buildRawStoch(closes: number[], highs: number[], lows: number[], kLen: number): number[] {
  const out: number[] = new Array(closes.length).fill(NaN);
  for (let i = kLen - 1; i < closes.length; i++) {
    const hh = Math.max(...highs.slice(i - kLen + 1, i + 1));
    const ll = Math.min(...lows.slice(i - kLen + 1,  i + 1));
    out[i] = (hh - ll) === 0 ? 50 : (100 * (closes[i] - ll)) / (hh - ll);
  }
  return out;
}

function linreg(src: number[], len: number): number {
  if (src.length < len) return NaN;
  const w = src.slice(src.length - len);
  const n = len;
  let sx = 0, sy = 0, sxy = 0, sx2 = 0;
  for (let i = 0; i < n; i++) { sx += i; sy += w[i]; sxy += i * w[i]; sx2 += i * i; }
  const denom = n * sx2 - sx * sx;
  if (denom === 0) return NaN;
  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  return intercept + slope * (n - 1);
}

/** Find pivot highs: bar i is a pivot high if high[i] > all highs in ±srLen window */
function findPivotHighs(candles: OHLCBar[], srLen: number): PivotLevel[] {
  const out: PivotLevel[] = [];
  for (let i = srLen; i < candles.length - srLen; i++) {
    const center = candles[i].high;
    let isPivot = true;
    for (let j = i - srLen; j <= i + srLen; j++) {
      if (j === i) continue;
      if (candles[j].high >= center) { isPivot = false; break; }
    }
    if (isPivot) out.push({ price: center, time: candles[i].time });
  }
  return out;
}

/** Find pivot lows: bar i is a pivot low if low[i] < all lows in ±srLen window */
function findPivotLows(candles: OHLCBar[], srLen: number): PivotLevel[] {
  const out: PivotLevel[] = [];
  for (let i = srLen; i < candles.length - srLen; i++) {
    const center = candles[i].low;
    let isPivot = true;
    for (let j = i - srLen; j <= i + srLen; j++) {
      if (j === i) continue;
      if (candles[j].low <= center) { isPivot = false; break; }
    }
    if (isPivot) out.push({ price: center, time: candles[i].time });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main exported function
// ─────────────────────────────────────────────────────────────────────────────

/**
 * analyzeV2(candles)
 *
 * Translates 💎 Diamond Algo Premium v2 Pine Script into TypeScript.
 * Includes Volume Analysis and S/R Pivot detection on top of v1.
 * Entry signals require volume confirmation (Pine: volConfirm = not showVol or highVol).
 * Volume filter is always active here (showVol = true).
 */
export function analyzeV2(candles: OHLCBar[]): DiamondV2Result {
  const n    = candles.length;
  const last = n - 1;
  const prev = n - 2;

  if (n < SQZ_LEN + 10) {
    return {
      marketDirection: 'BEARISH', bullScore: 0, positionText: '▼ SHORT',
      rsiVal: NaN, rsiSignal: 'NEUTRAL',
      macdBull: false, macdLine: NaN, macdSignal: 'BEARISH',
      stochBull: false, stochK: NaN, stochSignal: 'BEARISH',
      sqzVal: NaN, sqzBull: false, sqzOn: false, sqzOff: false, sqzLabel: 'NEUTRAL',
      volRatio: NaN, highVol: false, volSignal: 'LOW VOL ⚠️', volMA: NaN, currentVol: 0,
      entrySignal: 'NONE', entrySignalVol: 'NONE',
      pivotResistances: [], pivotSupports: [],
    };
  }

  const closes  = candles.map(c => c.close);
  const highs   = candles.map(c => c.high);
  const lows    = candles.map(c => c.low);
  const volumes = candles.map(c => c.volume);

  // ── RSI ─────────────────────────────────────────────────────────────────────
  const rsiSeries = buildRsi(closes, RSI_LEN);
  const rsiVal    = rsiSeries[last];
  const rsiPrev   = rsiSeries[prev];
  const rsiSignal = rsiVal >= RSI_OB ? 'OVERBOUGHT' : rsiVal <= RSI_OS ? 'OVERSOLD' : 'NEUTRAL';

  // ── MACD ────────────────────────────────────────────────────────────────────
  const [macdLine, signalLine] = buildMacd(closes, FAST, SLOW, SIG);
  const macdBull     = macdLine[last] > signalLine[last];
  const macdBullPrev = macdLine[prev] > signalLine[prev];

  // ── Stochastic ──────────────────────────────────────────────────────────────
  const rawK   = buildRawStoch(closes, highs, lows, K_LEN);
  const stochK = buildSmaOf(rawK, SMOOTH);
  const stochD = buildSmaOf(stochK, D_LEN);

  const stochBull     = stochK[last] > stochD[last];
  const stochBullPrev = stochK[prev] > stochD[prev];
  const sk = stochK[last];
  const stochSignal =
    sk > 80 ? 'OVERBOUGHT' : sk < 20 ? 'OVERSOLD' : stochBull ? 'BULLISH' : 'BEARISH';

  // ── Squeeze Momentum ────────────────────────────────────────────────────────
  const basisArr = buildSmaOf(closes, SQZ_LEN);

  const getBB = (i: number) => {
    if (i < SQZ_LEN - 1 || isNaN(basisArr[i])) return { upper: NaN, lower: NaN, mid: NaN };
    const sd    = stdevOf(closes.slice(i - SQZ_LEN + 1, i + 1), SQZ_LEN);
    const upper = basisArr[i] + BB_M * sd;
    const lower = basisArr[i] - BB_M * sd;
    return { upper, lower, mid: (upper + lower) / 2 };
  };

  const hlRanges = candles.map(c => c.high - c.low);
  const atrSma   = buildSmaOf(hlRanges, SQZ_LEN);

  const { upper: upperBB, lower: lowerBB } = getBB(last);
  const upperKC = basisArr[last] + KC_M * atrSma[last];
  const lowerKC = basisArr[last] - KC_M * atrSma[last];

  const sqzOn  = lowerBB > lowerKC && upperBB < upperKC;
  const sqzOff = lowerBB < lowerKC && upperBB > upperKC;
  const sqzLabel = sqzOn ? 'SQUEEZE ON 🔴' : sqzOff ? 'SQUEEZE OFF 🟢' : 'NEUTRAL';

  const sqzSrc: number[] = closes.map((c, i) => {
    if (i < SQZ_LEN - 1 || isNaN(basisArr[i])) return NaN;
    const hh  = Math.max(...highs.slice(i - SQZ_LEN + 1, i + 1));
    const ll  = Math.min(...lows.slice(i - SQZ_LEN + 1,  i + 1));
    const { mid } = getBB(i);
    return c - ((hh + ll) / 2 + mid) / 2;
  });

  const validSqzSrc  = sqzSrc.filter(v => !isNaN(v));
  const sqzVal       = linreg(validSqzSrc, SQZ_LEN);
  const sqzBull      = sqzVal > 0;

  const prevSqzSrc  = sqzSrc.slice(0, last).filter(v => !isNaN(v));
  const sqzValPrev  = linreg(prevSqzSrc, SQZ_LEN);
  const sqzBullPrev = sqzValPrev > 0;

  // ── Volume ──────────────────────────────────────────────────────────────────
  const volMASeries = buildSmaOf(volumes, VOL_LEN);
  const volMA       = volMASeries[last];
  const currentVol  = volumes[last];
  const volRatio    = isNaN(volMA) || volMA === 0 ? 1 : currentVol / volMA;
  const highVol     = volRatio >= VOL_M;
  const volSignal   = highVol ? 'HIGH VOL ✅' : 'LOW VOL ⚠️';

  // ── Bull Score & Direction ───────────────────────────────────────────────────
  const bullScore =
    (macdBull    ? 1 : 0) +
    (stochBull   ? 1 : 0) +
    (rsiVal > 50 ? 1 : 0) +
    (sqzBull     ? 1 : 0);

  const marketDirection = bullScore >= 2 ? 'BULLISH' : 'BEARISH';
  const positionText    = bullScore >= 2 ? '▲ LONG' : '▼ SHORT';

  // ── Entry Signals (edge-triggered) ──────────────────────────────────────────
  const longNow   = macdBull  && stochBull  && sqzBull  && rsiVal < RSI_OB;
  const shortNow  = !macdBull && !stochBull && !sqzBull && rsiVal > RSI_OS;
  const longPrev  = macdBullPrev  && stochBullPrev  && sqzBullPrev  && rsiPrev < RSI_OB;
  const shortPrev = !macdBullPrev && !stochBullPrev && !sqzBullPrev && rsiPrev > RSI_OS;

  let entrySignal: 'BUY' | 'SELL' | 'NONE' = 'NONE';
  if (longNow  && !longPrev)  entrySignal = 'BUY';
  else if (shortNow && !shortPrev) entrySignal = 'SELL';

  // With volume confirmation (Pine: volConfirm = not showVol or highVol)
  const longNowVol   = longNow  && highVol;
  const shortNowVol  = shortNow && highVol;
  const longPrevVol  = longPrev; // prev bar vol filter not practical, use same prev condition
  const shortPrevVol = shortPrev;

  let entrySignalVol: 'BUY' | 'SELL' | 'NONE' = 'NONE';
  if (longNowVol  && !longPrevVol)  entrySignalVol = 'BUY';
  else if (shortNowVol && !shortPrevVol) entrySignalVol = 'SELL';

  // ── S/R Pivot Levels ────────────────────────────────────────────────────────
  const allResistances = findPivotHighs(candles, SR_LEN).reverse(); // newest first
  const allSupports    = findPivotLows(candles, SR_LEN).reverse();

  const currentPrice  = closes[last];
  // Keep only levels above current price for resistance, below for support
  const pivotResistances = allResistances
    .filter(p => p.price > currentPrice)
    .slice(0, 5);
  const pivotSupports = allSupports
    .filter(p => p.price < currentPrice)
    .slice(0, 5);

  return {
    marketDirection, bullScore, positionText,
    rsiVal, rsiSignal,
    macdBull, macdLine: macdLine[last], macdSignal: macdBull ? 'BULLISH' : 'BEARISH',
    stochBull, stochK: sk, stochSignal,
    sqzVal, sqzBull, sqzOn, sqzOff, sqzLabel,
    volRatio, highVol, volSignal, volMA, currentVol,
    entrySignal, entrySignalVol,
    pivotResistances, pivotSupports,
  };
}
