// ─────────────────────────────────────────────────────────────────────────────
// Percentage Price Oscillator Navigator [MarkitTick]
// Native TypeScript translation of the Pine Script indicator.
//
// Default parameters (mirror Pine Script defaults):
//   Fast EMA: 12 | Slow EMA: 26 | Signal EMA: 9
//   ADX filter: off (len=14, min=20)
//   Volatility filter: off (ATR len=14, mult=1.0)
//   Volume filter: off (vol MA len=20, mult=1.0)
//   Slope filter: off (bars=2)
//   SL ATR mult: 1.5 | TP R:R → 1.0 / 2.0 / 3.0
// ─────────────────────────────────────────────────────────────────────────────

import type { OHLCBar } from '../types/marketStructure';

// ─── Public Types ─────────────────────────────────────────────────────────────

export interface PPOParams {
  fastLen?:   number;   // default 12
  slowLen?:   number;   // default 26
  sigLen?:    number;   // default 9
  maType?:    'EMA' | 'SMA'; // default 'EMA'

  // Filters (all disabled by default, matching Pine)
  useAdx?:    boolean; adxLen?: number; adxMin?: number;
  useVola?:   boolean; atrLen?: number; atrMult?: number;
  useVol?:    boolean; volLen?: number; volMult?: number;
  useSlope?:  boolean; slopeBars?: number;

  // Trade levels
  slAtrMult?: number;   // default 1.5
  tp1RR?:     number;   // default 1.0
  tp2RR?:     number;   // default 2.0
  tp3RR?:     number;   // default 3.0
}

export interface TradeLevels {
  direction:   'LONG' | 'SHORT';
  entryPrice:  number;
  stopLoss:    number;
  riskAmount:  number;
  tp1:         number;
  tp2:         number;
  tp3:         number;
}

export interface PPOResult {
  ppo:              number;
  signal:           number;
  histogram:        number;
  bullCross:        boolean;   // PPO crosses above signal AND all filters pass
  bearCross:        boolean;   // PPO crosses below signal AND all filters pass
  smartFiltersPass: boolean;
  direction:        'BULLISH' | 'BEARISH';
  trade:            TradeLevels | null;  // populated only when a new cross fires
}

// ─── Primitive helpers ────────────────────────────────────────────────────────

function buildEma(src: number[], len: number): number[] {
  const out: number[] = new Array(src.length).fill(NaN);
  if (src.length < len) return out;
  const k = 2 / (len + 1);
  let ema = src.slice(0, len).reduce((a, b) => a + b, 0) / len;
  out[len - 1] = ema;
  for (let i = len; i < src.length; i++) {
    ema    = src[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function buildSma(src: number[], len: number): number[] {
  const out: number[] = new Array(src.length).fill(NaN);
  for (let i = len - 1; i < src.length; i++) {
    out[i] = src.slice(i - len + 1, i + 1).reduce((a, b) => a + b, 0) / len;
  }
  return out;
}

function buildMa(src: number[], len: number, type: 'EMA' | 'SMA'): number[] {
  return type === 'EMA' ? buildEma(src, len) : buildSma(src, len);
}

/** ATR (Wilder): matches Pine's ta.atr */
function buildAtr(highs: number[], lows: number[], closes: number[], len: number): number[] {
  const n   = highs.length;
  const out: number[] = new Array(n).fill(NaN);
  if (n < 2) return out;

  const tr: number[] = [NaN];
  for (let i = 1; i < n; i++) {
    tr.push(Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i]  - closes[i - 1]),
    ));
  }

  // Seed with SMA, then Wilder smoothing
  if (n < len + 1) return out;
  let atr = tr.slice(1, len + 1).reduce((a, b) => a + b, 0) / len;
  out[len] = atr;
  const alpha = 1 / len;
  for (let i = len + 1; i < n; i++) {
    atr    = tr[i] * alpha + atr * (1 - alpha);
    out[i] = atr;
  }
  return out;
}

/** ADX (Wilder DX smoothed).  Returns [adx, plusDI, minusDI] arrays. */
function buildAdx(
  highs: number[], lows: number[], closes: number[], len: number,
): { adx: number[]; plusDI: number[]; minusDI: number[] } {
  const n = highs.length;
  const adx:     number[] = new Array(n).fill(NaN);
  const plusDI:  number[] = new Array(n).fill(NaN);
  const minusDI: number[] = new Array(n).fill(NaN);
  if (n < len * 2 + 1) return { adx, plusDI, minusDI };

  const tr:  number[] = [0];
  const pdm: number[] = [0];  // +DM
  const ndm: number[] = [0];  // -DM

  for (let i = 1; i < n; i++) {
    const upMove   = highs[i]  - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    const trVal    = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i]  - closes[i - 1]),
    );
    tr.push(trVal);
    pdm.push(upMove > downMove && upMove > 0 ? upMove : 0);
    ndm.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  // Wilder smooth
  let trS  = tr.slice(1, len + 1).reduce((a, b) => a + b, 0);
  let pdmS = pdm.slice(1, len + 1).reduce((a, b) => a + b, 0);
  let ndmS = ndm.slice(1, len + 1).reduce((a, b) => a + b, 0);

  const dx: number[] = new Array(n).fill(NaN);

  const calcDI = (pos: number) => {
    const pDI = trS > 0 ? (pdmS / trS) * 100 : 0;
    const nDI = trS > 0 ? (ndmS / trS) * 100 : 0;
    plusDI[pos]  = pDI;
    minusDI[pos] = nDI;
    const diSum  = pDI + nDI;
    dx[pos] = diSum > 0 ? Math.abs(pDI - nDI) / diSum * 100 : 0;
  };

  calcDI(len);
  for (let i = len + 1; i < n; i++) {
    trS  = trS  - trS / len  + tr[i];
    pdmS = pdmS - pdmS / len + pdm[i];
    ndmS = ndmS - ndmS / len + ndm[i];
    calcDI(i);
  }

  // Smooth DX → ADX
  let adxVal = dx.slice(len, len * 2).reduce((a, b) => (isNaN(b) ? a : a + b), 0) / len;
  adx[len * 2 - 1] = adxVal;
  for (let i = len * 2; i < n; i++) {
    if (!isNaN(dx[i])) {
      adxVal = (adxVal * (len - 1) + dx[i]) / len;
      adx[i] = adxVal;
    }
  }

  return { adx, plusDI, minusDI };
}

// ─── Main Calculation Function ────────────────────────────────────────────────

/**
 * calculatePPONavigator(candles, params?)
 *
 * Translates the PPO Navigator [MarkitTick] Pine Script v6 indicator.
 * Returns a per-bar result array (same length as `candles`).
 *
 * Edge-detection (Pine [1] behaviour): bullCross / bearCross fire TRUE only
 * on the single bar where the crossover occurs — the previous bar's PPO was
 * on the opposite side of Signal.
 *
 * lockSignal: once a cross fires, subsequent crosses are ignored until the
 * PPO crosses back through zero (i.e. direction fully reverses).
 */
export function calculatePPONavigator(
  candles: OHLCBar[],
  params: PPOParams = {},
): PPOResult[] {
  // ── Params ──────────────────────────────────────────────────────────────────
  const {
    fastLen   = 12,
    slowLen   = 26,
    sigLen    = 9,
    maType    = 'EMA',
    useAdx    = false, adxLen  = 14, adxMin  = 20,
    useVola   = false, atrLen  = 14, atrMult = 1.0,
    useVol    = false, volLen  = 20, volMult = 1.0,
    useSlope  = false, slopeBars = 2,
    slAtrMult = 1.5,
    tp1RR     = 1.0, tp2RR = 2.0, tp3RR = 3.0,
  } = params;

  const n       = candles.length;
  const closes  = candles.map(c => c.close);
  const highs   = candles.map(c => c.high);
  const lows    = candles.map(c => c.low);
  const volumes = candles.map(c => c.volume);

  // ── PPO core ─────────────────────────────────────────────────────────────
  // PPO = (fastMA − slowMA) / slowMA * 100   (Percentage Price Oscillator)
  const fastMA = buildMa(closes, fastLen, maType);
  const slowMA = buildMa(closes, slowLen, maType);

  const ppoLine: number[] = fastMA.map((f, i) => {
    const s = slowMA[i];
    return isNaN(f) || isNaN(s) || s === 0 ? NaN : ((f - s) / s) * 100;
  });

  const validPpo  = ppoLine.map(v => isNaN(v) ? 0 : v);
  const signalArr = buildMa(validPpo, sigLen, maType);
  const histArr   = ppoLine.map((p, i) => isNaN(p) || isNaN(signalArr[i]) ? NaN : p - signalArr[i]);

  // ── Filters ───────────────────────────────────────────────────────────────
  // ATR (used by both Vola filter and SL calculation)
  const atrArr     = buildAtr(highs, lows, closes, atrLen);
  const atrSmaArr  = buildSma(atrArr.map(v => isNaN(v) ? 0 : v), atrLen);

  // ADX
  const { adx: adxArr } = useAdx ? buildAdx(highs, lows, closes, adxLen) : { adx: new Array(n).fill(NaN) };

  // Volume MA
  const volMaArr = useVol ? buildSma(volumes, volLen) : new Array(n).fill(NaN);

  // ── Output loop ───────────────────────────────────────────────────────────
  const results: PPOResult[] = [];
  let locked    = false;   // lockSignal state
  let lockDir   = '';      // 'BULL' or 'BEAR' — direction of the locked trade

  for (let i = 0; i < n; i++) {
    const ppo  = ppoLine[i];
    const sig  = signalArr[i];
    const hist = histArr[i];

    if (isNaN(ppo) || isNaN(sig)) {
      results.push({ ppo: 0, signal: 0, histogram: 0, bullCross: false, bearCross: false, smartFiltersPass: false, direction: 'BEARISH', trade: null });
      continue;
    }

    const direction: 'BULLISH' | 'BEARISH' = ppo > sig ? 'BULLISH' : 'BEARISH';

    // ── ADX Filter ──────────────────────────────────────────────────────────
    const adxOk = !useAdx || (isNaN(adxArr[i]) ? false : adxArr[i] >= adxMin);

    // ── Volatility Filter ───────────────────────────────────────────────────
    const atrCur   = isNaN(atrArr[i]) ? 0 : atrArr[i];
    const atrSma   = isNaN(atrSmaArr[i]) ? 0 : atrSmaArr[i];
    const volaOk   = !useVola || (atrSma > 0 && atrCur >= atrMult * atrSma);

    // ── Volume Filter ───────────────────────────────────────────────────────
    const volMa    = isNaN(volMaArr[i]) ? 0 : volMaArr[i];
    const volOk    = !useVol || (volMa > 0 && volumes[i] >= volMult * volMa);

    // ── Slope Filter ────────────────────────────────────────────────────────
    // Histogram must have consistent slope over last slopeBars bars
    let slopeOk = true;
    if (useSlope && i >= slopeBars) {
      const rising  = hist > 0;
      const falling = hist < 0;
      for (let s = 1; s <= slopeBars; s++) {
        const ph = histArr[i - s];
        if (isNaN(ph)) { slopeOk = false; break; }
        if (rising  && ph >= hist) { slopeOk = false; break; }
        if (falling && ph <= hist) { slopeOk = false; break; }
      }
    }

    const smartFiltersPass = adxOk && volaOk && volOk && slopeOk;

    // ── Cross detection (Pine [1] edge-trigger) ──────────────────────────────
    let bullCross = false;
    let bearCross = false;
    let trade: TradeLevels | null = null;

    if (i > 0) {
      const prevPpo = ppoLine[i - 1];
      const prevSig = signalArr[i - 1];
      if (!isNaN(prevPpo) && !isNaN(prevSig)) {
        const crossUp   = prevPpo <= prevSig && ppo > sig;
        const crossDown = prevPpo >= prevSig && ppo < sig;

        // unlock when direction fully reverses (ppo crosses zero)
        if (locked) {
          if (lockDir === 'BULL' && ppo < 0) locked = false;
          if (lockDir === 'BEAR' && ppo > 0) locked = false;
        }

        if (!locked && smartFiltersPass) {
          if (crossUp) {
            bullCross = true;
            locked    = true;
            lockDir   = 'BULL';
          } else if (crossDown) {
            bearCross = true;
            locked    = true;
            lockDir   = 'BEAR';
          }
        }
      }
    }

    // ── Trade Levels (fire on the cross bar) ─────────────────────────────────
    // entryPrice = close of the bar BEFORE the signal (Pine: close[1])
    if ((bullCross || bearCross) && i > 0) {
      const entryPrice = candles[i - 1].close;
      const riskAmount = atrCur * slAtrMult;

      if (riskAmount > 0) {
        if (bullCross) {
          const sl = entryPrice - riskAmount;
          trade = {
            direction: 'LONG',
            entryPrice,
            stopLoss: sl,
            riskAmount,
            tp1: entryPrice + riskAmount * tp1RR,
            tp2: entryPrice + riskAmount * tp2RR,
            tp3: entryPrice + riskAmount * tp3RR,
          };
        } else {
          const sl = entryPrice + riskAmount;
          trade = {
            direction: 'SHORT',
            entryPrice,
            stopLoss: sl,
            riskAmount,
            tp1: entryPrice - riskAmount * tp1RR,
            tp2: entryPrice - riskAmount * tp2RR,
            tp3: entryPrice - riskAmount * tp3RR,
          };
        }
      }
    }

    results.push({ ppo, signal: sig, histogram: hist, bullCross, bearCross, smartFiltersPass, direction, trade });
  }

  return results;
}

/**
 * getLastPPOResult(candles, params?)
 * Convenience wrapper — returns only the final bar's result.
 */
export function getLastPPOResult(candles: OHLCBar[], params?: PPOParams): PPOResult {
  const all = calculatePPONavigator(candles, params);
  return all[all.length - 1] ?? {
    ppo: 0, signal: 0, histogram: 0, bullCross: false, bearCross: false,
    smartFiltersPass: false, direction: 'BEARISH', trade: null,
  };
}
