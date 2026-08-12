// ─────────────────────────────────────────────────────────────────────────────
// 💎 Diamond Algo Premium – TypeScript translation of the Pine Script indicator
//
// Indicator settings (mirrors Pine Script defaults):
//   RSI:     length=14, overbought=70, oversold=30
//   MACD:    fast=12, slow=26, signal=9
//   Stoch:   k=14, d=3, smooth=3
//   Squeeze: bbLen=20, bbMult=2.0, kcMult=1.5
//
// Entry signal is edge-triggered: it only fires on the bar where the
// condition *first becomes true*, by comparing current bar to previous bar.
// ─────────────────────────────────────────────────────────────────────────────

import type { OHLCBar } from '../types/marketStructure';

// ─────────────────────────────────────────────────────────────────────────────
// Public output shape
// ─────────────────────────────────────────────────────────────────────────────

export type DiamondSignal    = 'BUY' | 'SELL' | 'NONE';
export type DiamondDirection = 'BULLISH' | 'BEARISH';

export interface DiamondDebug {
  /** Last-bar RSI value (0–100) */
  rsiVal: number;
  /**
   * Squeeze momentum linear-regression value on the last bar.
   * Positive = bullish momentum; negative = bearish.
   * This is Pine's ta.linreg(src, sqzLen, 0) — the OLS fitted value at the
   * current bar (offset 0), computed by regressing over the last sqzLen bars.
   */
  sqzVal: number;
  /** Bull-score tally (0–4); direction = BULLISH when >= 2 */
  bullScore: number;
  /** True when Bollinger Bands are inside Keltner Channels (squeeze-on state) */
  sqzOn: boolean;
}

export interface DiamondAlgoResult {
  marketDirection: DiamondDirection;
  entrySignal:     DiamondSignal;
  debug:           DiamondDebug;
}

// ─────────────────────────────────────────────────────────────────────────────
// Primitive helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Simple Moving Average over the last `len` values in `src`.
 * Returns NaN when there are fewer than `len` values.
 */
function sma(src: number[], len: number): number {
  if (src.length < len) return NaN;
  const slice = src.slice(src.length - len);
  return slice.reduce((a, b) => a + b, 0) / len;
}

/**
 * Population standard deviation over the last `len` values in `src`.
 */
function stdev(src: number[], len: number): number {
  if (src.length < len) return NaN;
  const slice = src.slice(src.length - len);
  const mean  = slice.reduce((a, b) => a + b, 0) / len;
  return Math.sqrt(slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / len);
}

/**
 * Build a full EMA series over `src` with period `len`.
 * Seeds the first EMA value from the first SMA (standard Pine behaviour).
 */
function buildEma(src: number[], len: number): number[] {
  const out: number[] = new Array(src.length).fill(NaN);
  if (src.length < len) return out;

  let ema = src.slice(0, len).reduce((a, b) => a + b, 0) / len;
  out[len - 1] = ema;

  const k = 2 / (len + 1);
  for (let i = len; i < src.length; i++) {
    ema    = src[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

/**
 * RSI using Wilder's RMA smoothing (matches Pine's ta.rsi).
 * Returns an array the same length as `src`; early values are NaN.
 */
function buildRsi(src: number[], len: number): number[] {
  const out: number[] = new Array(src.length).fill(NaN);
  if (src.length < len + 1) return out;

  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < src.length; i++) {
    const diff = src[i] - src[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? -diff : 0);
  }

  // Seed with SMA
  let avgGain = gains.slice(0, len).reduce((a, b) => a + b, 0) / len;
  let avgLoss = losses.slice(0, len).reduce((a, b) => a + b, 0) / len;

  const alpha = 1 / len; // Wilder smoothing factor

  // First RSI value
  {
    const rs = avgLoss === 0 ? Infinity : avgGain / avgLoss;
    out[len]  = 100 - 100 / (1 + rs);
  }

  for (let i = len; i < gains.length; i++) {
    avgGain    = gains[i]  * alpha + avgGain * (1 - alpha);
    avgLoss    = losses[i] * alpha + avgLoss * (1 - alpha);
    const rs   = avgLoss === 0 ? Infinity : avgGain / avgLoss;
    out[i + 1] = 100 - 100 / (1 + rs);
  }

  return out;
}

/**
 * MACD – returns [macdLine, signalLine, histogram] arrays of the same length as `src`.
 * Early values are NaN.
 */
function buildMacd(
  src: number[],
  fastLen: number,
  slowLen: number,
  sigLen: number,
): [number[], number[], number[]] {
  const fastEma = buildEma(src, fastLen);
  const slowEma = buildEma(src, slowLen);

  const macdLine: number[] = fastEma.map((f, i) =>
    isNaN(f) || isNaN(slowEma[i]) ? NaN : f - slowEma[i],
  );

  const signalLine: number[] = new Array(src.length).fill(NaN);
  const histogram:  number[] = new Array(src.length).fill(NaN);

  // Find first non-NaN MACD value to seed the signal EMA
  let firstValid = -1;
  for (let i = 0; i < macdLine.length; i++) {
    if (!isNaN(macdLine[i])) { firstValid = i; break; }
  }
  if (firstValid === -1 || firstValid + sigLen > macdLine.length) {
    return [macdLine, signalLine, histogram];
  }

  let sig = macdLine.slice(firstValid, firstValid + sigLen).reduce((a, b) => a + b, 0) / sigLen;
  signalLine[firstValid + sigLen - 1] = sig;

  const k = 2 / (sigLen + 1);
  for (let i = firstValid + sigLen; i < macdLine.length; i++) {
    sig           = macdLine[i] * k + sig * (1 - k);
    signalLine[i] = sig;
    histogram[i]  = macdLine[i] - sig;
  }

  return [macdLine, signalLine, histogram];
}

/**
 * Raw Stochastic %K series (before smoothing).
 * Matches Pine: ta.stoch(close, high, low, kLen)
 *   = 100 * (close - lowest(low, kLen)) / (highest(high, kLen) - lowest(low, kLen))
 */
function buildRawStoch(
  closes: number[],
  highs:  number[],
  lows:   number[],
  kLen:   number,
): number[] {
  const out: number[] = new Array(closes.length).fill(NaN);
  for (let i = kLen - 1; i < closes.length; i++) {
    const hh    = Math.max(...highs.slice(i - kLen + 1, i + 1));
    const ll    = Math.min(...lows.slice(i - kLen + 1,  i + 1));
    const range = hh - ll;
    out[i]      = range === 0 ? 50 : (100 * (closes[i] - ll)) / range;
  }
  return out;
}

/**
 * SMA of a series, bar-by-bar, producing an array of the same length.
 * Values before `len - 1` remain NaN.
 */
function buildSmaOf(src: number[], len: number): number[] {
  const out: number[] = new Array(src.length).fill(NaN);
  for (let i = len - 1; i < src.length; i++) {
    const slice = src.slice(i - len + 1, i + 1);
    if (slice.some(isNaN)) continue;
    out[i] = slice.reduce((a, b) => a + b, 0) / len;
  }
  return out;
}

/**
 * Linear Regression – matches Pine's ta.linreg(src, len, 0).
 *
 * Computes OLS slope over the last `len` bars of `src` and returns the
 * *fitted value at the final (current) bar* (offset = 0).
 *
 * Calculation (explicitly):
 *   x indices = [0, 1, …, len-1]  (0 = oldest bar in window)
 *   slope     = (n·Σxy - Σx·Σy) / (n·Σx² - (Σx)²)
 *   intercept = (Σy - slope·Σx) / n
 *   result    = intercept + slope * (len - 1)   ← fitted value at current bar
 *
 * Positive result → upward momentum (bull); negative → downward (bear).
 */
function linreg(src: number[], len: number): number {
  if (src.length < len) return NaN;
  const window = src.slice(src.length - len);
  const n      = len;
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX  += i;
    sumY  += window[i];
    sumXY += i * window[i];
    sumX2 += i * i;
  }
  const denom     = n * sumX2 - sumX * sumX;
  if (denom === 0) return NaN;
  const slope     = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return intercept + slope * (n - 1);   // fitted at x = len-1 (current bar)
}

// ─────────────────────────────────────────────────────────────────────────────
// Main exported function
// ─────────────────────────────────────────────────────────────────────────────

/**
 * analyze(candles)
 *
 * Translates the 💎 Diamond Algo Premium Pine Script logic into native
 * TypeScript, operating on the app's standard OHLCBar[] candle array.
 *
 * @param candles  Array of OHLCBar sorted oldest → newest.
 *                 Minimum ~60 bars recommended for stable readings.
 * @returns DiamondAlgoResult
 *
 * --- Signal logic (mirrors Pine Script) ---
 * longSignal  = macdBull  && stochBull  && sqzBull  && rsiVal < 70
 * shortSignal = !macdBull && !stochBull && !sqzBull && rsiVal > 30
 *
 * --- Edge-triggered entry ---
 * BUY  fires only on the first bar where longSignal becomes true
 *       (i.e. it was false on the previous bar).
 * SELL fires only on the first bar where shortSignal becomes true.
 * NONE otherwise.
 */
export function analyze(candles: OHLCBar[]): DiamondAlgoResult {

  // ── Settings ──────────────────────────────────────────────────────────────
  const rsiLen  = 14, rsiOB = 70, rsiOS = 30;
  const fastLen = 12, slowLen = 26, sigLen = 9;
  const kLen    = 14, dLen = 3, smoothLen = 3;
  const sqzLen  = 20, sqzMult = 2.0, kcMult = 1.5;

  // ── Guard ─────────────────────────────────────────────────────────────────
  const n    = candles.length;
  const last = n - 1;
  const prev = n - 2;

  if (n < sqzLen + 10) {
    return {
      marketDirection: 'BEARISH',
      entrySignal:     'NONE',
      debug: { rsiVal: NaN, sqzVal: NaN, bullScore: 0, sqzOn: false },
    };
  }

  // ── Raw series ────────────────────────────────────────────────────────────
  const closes = candles.map((c) => c.close);
  const highs  = candles.map((c) => c.high);
  const lows   = candles.map((c) => c.low);

  // ── RSI ───────────────────────────────────────────────────────────────────
  const rsiSeries = buildRsi(closes, rsiLen);
  const rsiVal    = rsiSeries[last];
  const rsiPrev   = rsiSeries[prev];

  // ── MACD ─────────────────────────────────────────────────────────────────
  const [macdLine, signalLine] = buildMacd(closes, fastLen, slowLen, sigLen);
  const macdBull     = macdLine[last] > signalLine[last];
  const macdBullPrev = macdLine[prev] > signalLine[prev];

  // ── Stochastic Momentum ───────────────────────────────────────────────────
  const rawK       = buildRawStoch(closes, highs, lows, kLen);
  const stochK     = buildSmaOf(rawK, smoothLen);   // smoothed %K
  const stochD     = buildSmaOf(stochK, dLen);      // %D

  const stochBull     = stochK[last] > stochD[last];
  const stochBullPrev = stochK[prev] > stochD[prev];

  // ── Squeeze Momentum (Lazybear style) ─────────────────────────────────────

  // Bollinger Bands
  const basisArr = buildSmaOf(closes, sqzLen);

  const getBB = (i: number) => {
    if (i < sqzLen - 1) return { upper: NaN, lower: NaN, mid: NaN };
    const sd   = stdev(closes.slice(i - sqzLen + 1, i + 1), sqzLen);
    const upper = basisArr[i] + sqzMult * sd;
    const lower = basisArr[i] - sqzMult * sd;
    return { upper, lower, mid: (upper + lower) / 2 };
  };

  // Keltner Channels (Pine squeeze uses SMA of H-L as ATR approximation)
  const hlRanges = candles.map((c) => c.high - c.low);
  const atrSma   = buildSmaOf(hlRanges, sqzLen);

  const { upper: upperBB, lower: lowerBB } = getBB(last);
  const upperKC = basisArr[last] + kcMult * atrSma[last];
  const lowerKC = basisArr[last] - kcMult * atrSma[last];

  const sqzOn  = lowerBB > lowerKC && upperBB < upperKC;
  // const sqzOff = lowerBB < lowerKC && upperBB > upperKC; // available for UI if needed

  // Squeeze momentum source series:
  //   Pine: close - avg( avg(highest(high, sqzLen), lowest(low, sqzLen)), midBB )
  const sqzSrc: number[] = closes.map((c, i) => {
    if (i < sqzLen - 1 || isNaN(basisArr[i])) return NaN;
    const hh  = Math.max(...highs.slice(i - sqzLen + 1, i + 1));
    const ll  = Math.min(...lows.slice(i - sqzLen + 1,  i + 1));
    const { mid } = getBB(i);
    return c - ((hh + ll) / 2 + mid) / 2;
  });

  // Linear regression of sqzSrc over last sqzLen bars.
  // Returns the OLS fitted value at the current bar (ta.linreg offset=0).
  // Positive = bullish momentum; negative = bearish.
  const validSqzSrc     = sqzSrc.filter((v) => !isNaN(v));
  const sqzVal          = linreg(validSqzSrc, sqzLen);
  const sqzBull         = sqzVal > 0;

  // Previous-bar squeeze momentum for edge detection
  const validSqzSrcPrev = sqzSrc.slice(0, last).filter((v) => !isNaN(v));
  const sqzValPrev      = linreg(validSqzSrcPrev, sqzLen);
  const sqzBullPrev     = sqzValPrev > 0;

  // ── Overall Bias ──────────────────────────────────────────────────────────
  const bullScore: number =
    (macdBull    ? 1 : 0) +
    (stochBull   ? 1 : 0) +
    (rsiVal > 50 ? 1 : 0) +
    (sqzBull     ? 1 : 0);

  const marketDirection: DiamondDirection = bullScore >= 2 ? 'BULLISH' : 'BEARISH';

  // ── Entry Signals (edge-triggered) ────────────────────────────────────────
  const longNow  = macdBull  && stochBull  && sqzBull  && rsiVal < rsiOB;
  const shortNow = !macdBull && !stochBull && !sqzBull && rsiVal > rsiOS;

  // Previous-bar long/short conditions (rsiVal condition uses prev bar RSI)
  const longPrev  = macdBullPrev  && stochBullPrev  && sqzBullPrev  && rsiPrev < rsiOB;
  const shortPrev = !macdBullPrev && !stochBullPrev && !sqzBullPrev && rsiPrev > rsiOS;

  let entrySignal: DiamondSignal = 'NONE';
  if (longNow  && !longPrev)  entrySignal = 'BUY';
  else if (shortNow && !shortPrev) entrySignal = 'SELL';

  return {
    marketDirection,
    entrySignal,
    debug: { rsiVal, sqzVal, bullScore, sqzOn },
  };
}
