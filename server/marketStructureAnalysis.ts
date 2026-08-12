// ─────────────────────────────────────────────────────────────────────────────
// MARKET STRUCTURE ANALYSIS — SMC/ICT-based engine
// ─────────────────────────────────────────────────────────────────────────────
// This is the PRIMARY FILE TO EDIT when refining analysis logic.
//
// Algorithms implemented:
//   1. Swing High/Low detection (N-bar fractal)
//   2. BOS / CHoCH detection → establishes bias
//   3. Order Block identification (last opposing candle before impulse BOS)
//   4. Fair Value Gap (FVG) detection (3-candle imbalance)
//   5. Equal Highs / Equal Lows (liquidity pool clusters)
//   6. Previous Day & Week High/Low
//   7. Bias scoring + confidence
// ─────────────────────────────────────────────────────────────────────────────

import type {
  OHLCBar,
  SwingPoint,
  StructureEvent,
  OrderBlock,
  FairValueGap,
  LiquidityLevel,
  KeyLevels,
  LiquidityConcentration,
  Bias,
  Confidence,
  HTFZone,
  HTFZoneSource,
  HTFAnalysisResult,
  HTFTimeframe,
  ZoneSourceType,
  ZoneStrengthTier,
} from '../src/types/marketStructure.js';

// ── Configuration — adjust these to tune sensitivity ──────────────────────────
const SWING_LOOKBACK = 3;          // N candles each side for swing detection
const EQ_LEVEL_TOLERANCE = 0.002;  // 0.2% — how close prices are to be "equal"
const MAX_OBS_RETURNED = 4;        // Max order blocks to return
const MAX_FVGS_RETURNED = 5;       // Max FVGs to return

// ─────────────────────────────────────────────────────────────────────────────
// 1. SWING HIGH / LOW DETECTION
// A bar is a swing high if its high is the highest in the ±N window.
// A bar is a swing low if its low is the lowest in the ±N window.
// ─────────────────────────────────────────────────────────────────────────────
export function detectSwingPoints(bars: OHLCBar[], N = SWING_LOOKBACK): SwingPoint[] {
  const swings: SwingPoint[] = [];
  for (let i = N; i < bars.length - N; i++) {
    const b = bars[i];
    let isHigh = true;
    let isLow = true;
    for (let j = i - N; j <= i + N; j++) {
      if (j === i) continue;
      if (bars[j].high >= b.high) isHigh = false;
      if (bars[j].low  <= b.low)  isLow  = false;
    }
    if (isHigh) swings.push({ time: b.time, price: b.high, type: 'high', index: i });
    if (isLow)  swings.push({ time: b.time, price: b.low,  type: 'low',  index: i });
  }
  return swings.sort((a, b) => a.time - b.time);
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. BOS / CHoCH DETECTION
// Tracks alternating swing highs/lows and identifies when price closes
// beyond the last swing point, classifying as BOS or CHoCH.
// ─────────────────────────────────────────────────────────────────────────────
export function detectStructureEvents(
  bars: OHLCBar[],
  swings: SwingPoint[]
): { events: StructureEvent[]; bias: Bias } {
  const events: StructureEvent[] = [];
  let currentBias: Bias = 'ranging';
  let lastSwingHigh: SwingPoint | null = null;
  let lastSwingLow:  SwingPoint | null = null;

  // Build a map of swing points by bar index for fast lookup
  const swingByIndex = new Map<number, SwingPoint[]>();
  for (const s of swings) {
    const arr = swingByIndex.get(s.index) ?? [];
    arr.push(s);
    swingByIndex.set(s.index, arr);
  }

  for (let i = SWING_LOOKBACK; i < bars.length; i++) {
    const bar = bars[i];
    const pts = swingByIndex.get(i) ?? [];
    for (const pt of pts) {
      if (pt.type === 'high') lastSwingHigh = pt;
      if (pt.type === 'low')  lastSwingLow  = pt;
    }

    // Check for bullish break (close above last swing high)
    if (lastSwingHigh && bar.close > lastSwingHigh.price) {
      const isCHoCH = currentBias === 'bearish';
      events.push({
        time:      bar.time,
        price:     lastSwingHigh.price,
        type:      isCHoCH ? 'CHoCH' : 'BOS',
        direction: 'bullish',
      });
      currentBias = 'bullish';
      lastSwingHigh = null; // consumed
    }

    // Check for bearish break (close below last swing low)
    if (lastSwingLow && bar.close < lastSwingLow.price) {
      const isCHoCH = currentBias === 'bullish';
      events.push({
        time:      bar.time,
        price:     lastSwingLow.price,
        type:      isCHoCH ? 'CHoCH' : 'BOS',
        direction: 'bearish',
      });
      currentBias = 'bearish';
      lastSwingLow = null; // consumed
    }
  }

  return { events, bias: currentBias };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. ORDER BLOCK DETECTION
// Bullish OB = last bearish candle before a bullish BOS/CHoCH impulse.
// Bearish OB = last bullish candle before a bearish BOS/CHoCH impulse.
// Only unmitigated OBs (price hasn't re-entered them) are flagged.
// ─────────────────────────────────────────────────────────────────────────────
export function detectOrderBlocks(
  bars: OHLCBar[],
  events: StructureEvent[],
  currentPrice: number
): OrderBlock[] {
  const obs: OrderBlock[] = [];

  for (const evt of events) {
    const evtIdx = bars.findIndex((b) => b.time >= evt.time);
    if (evtIdx < 2) continue;

    // Walk back from the BOS to find the "origin" candle
    // (last candle in the opposite direction before the impulse)
    if (evt.direction === 'bullish') {
      // Find last bearish candle before this bullish BOS
      for (let i = evtIdx - 1; i >= Math.max(0, evtIdx - 15); i--) {
        const b = bars[i];
        if (b.close < b.open) {
          // Bearish candle = bullish order block zone
          const ob: OrderBlock = {
            time:      b.time,
            top:       b.open,   // Top of bearish candle = body open
            bottom:    b.low,    // Bottom = wick low (conservative)
            midpoint:  (b.open + b.low) / 2,
            type:      'bullish',
            mitigated: currentPrice < b.low, // price traded below = mitigated
          };
          obs.push(ob);
          break;
        }
      }
    } else {
      // Find last bullish candle before this bearish BOS
      for (let i = evtIdx - 1; i >= Math.max(0, evtIdx - 15); i--) {
        const b = bars[i];
        if (b.close > b.open) {
          const ob: OrderBlock = {
            time:      b.time,
            top:       b.high,   // Top = wick high
            bottom:    b.open,   // Bottom of bullish candle = body open
            midpoint:  (b.high + b.open) / 2,
            type:      'bearish',
            mitigated: currentPrice > b.high, // price traded above = mitigated
          };
          obs.push(ob);
          break;
        }
      }
    }
  }

  // Return most recent unmitigated OBs first
  return obs
    .filter((ob) => !ob.mitigated)
    .sort((a, b) => b.time - a.time)
    .slice(0, MAX_OBS_RETURNED);
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. FAIR VALUE GAP (FVG) DETECTION
// A 3-candle imbalance where the wicks of candle[0] and candle[2] don't overlap.
// Bullish FVG: candle[2].low > candle[0].high
// Bearish FVG: candle[2].high < candle[0].low
// ─────────────────────────────────────────────────────────────────────────────
export function detectFVGs(bars: OHLCBar[], currentPrice: number): FairValueGap[] {
  const fvgs: FairValueGap[] = [];
  for (let i = 0; i < bars.length - 2; i++) {
    const [a, , c] = [bars[i], bars[i + 1], bars[i + 2]];

    // Bullish FVG: gap above
    if (c.low > a.high) {
      const filled = currentPrice <= a.high; // price came back to fill it
      fvgs.push({ time: a.time, top: c.low, bottom: a.high, type: 'bullish', filled });
    }

    // Bearish FVG: gap below
    if (c.high < a.low) {
      const filled = currentPrice >= a.low;
      fvgs.push({ time: a.time, top: a.low, bottom: c.high, type: 'bearish', filled });
    }
  }

  // Return most recent unfilled FVGs closest to current price
  return fvgs
    .filter((f) => !f.filled)
    .sort((a, b) => {
      const distA = Math.abs((a.top + a.bottom) / 2 - currentPrice);
      const distB = Math.abs((b.top + b.bottom) / 2 - currentPrice);
      return distA - distB;
    })
    .slice(0, MAX_FVGS_RETURNED);
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. EQUAL HIGHS / EQUAL LOWS (Liquidity Pools)
// Multiple swing highs within tolerance% of each other = buy-side liquidity.
// Multiple swing lows within tolerance% = sell-side liquidity.
// ─────────────────────────────────────────────────────────────────────────────
export function detectLiquidityLevels(swings: SwingPoint[]): LiquidityLevel[] {
  const levels: LiquidityLevel[] = [];

  const highs = swings.filter((s) => s.type === 'high').map((s) => s.price);
  const lows  = swings.filter((s) => s.type === 'low').map((s) => s.price);

  const cluster = (prices: number[], type: 'equal_highs' | 'equal_lows') => {
    const visited = new Set<number>();
    for (let i = 0; i < prices.length; i++) {
      if (visited.has(i)) continue;
      const group = [prices[i]];
      for (let j = i + 1; j < prices.length; j++) {
        if (Math.abs(prices[j] - prices[i]) / prices[i] <= EQ_LEVEL_TOLERANCE) {
          group.push(prices[j]);
          visited.add(j);
        }
      }
      if (group.length >= 2) {
        levels.push({
          price: group.reduce((s, p) => s + p, 0) / group.length, // average
          count: group.length,
          type,
        });
      }
    }
  };

  cluster(highs, 'equal_highs');
  cluster(lows,  'equal_lows');

  return levels.sort((a, b) => b.count - a.count);
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. PREVIOUS DAY / WEEK HIGH-LOW
// From daily bars, extract the last complete day's H/L and last week's H/L.
// ─────────────────────────────────────────────────────────────────────────────
export function getPreviousDayWeekLevels(dailyBars: OHLCBar[]) {
  const complete = dailyBars.slice(0, -1); // exclude today (incomplete)
  const pdBar = complete[complete.length - 1] ?? null;

  // Last 5 trading days = last week approximation
  const weekBars = complete.slice(-5);

  return {
    previousDayHigh: pdBar?.high ?? 0,
    previousDayLow:  pdBar?.low  ?? 0,
    previousWeekHigh: weekBars.length ? Math.max(...weekBars.map((b) => b.high)) : 0,
    previousWeekLow:  weekBars.length ? Math.min(...weekBars.map((b) => b.low))  : 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. LIQUIDITY CONCENTRATION
// Determine which side (above/below current price) has more untapped liquidity.
// ─────────────────────────────────────────────────────────────────────────────
export function computeLiquidityConcentration(
  currentPrice: number,
  liquidityLevels: LiquidityLevel[],
  obs: OrderBlock[],
  bias: Bias
): LiquidityConcentration {
  // Weight liquidity above vs below current price
  let aboveScore = 0;
  let belowScore = 0;
  let abovePrice = 0;
  let belowPrice = 0;

  for (const lvl of liquidityLevels) {
    if (lvl.price > currentPrice) {
      aboveScore += lvl.count;
      if (abovePrice === 0 || lvl.price < abovePrice) abovePrice = lvl.price;
    } else {
      belowScore += lvl.count;
      if (belowPrice === 0 || lvl.price > belowPrice) belowPrice = lvl.price;
    }
  }

  // OBs also indicate where liquidity sits
  for (const ob of obs) {
    if (ob.midpoint > currentPrice) aboveScore += 1;
    else belowScore += 1;
  }

  const side = aboveScore >= belowScore ? 'above' : 'below';
  const price = side === 'above' ? abovePrice || currentPrice * 1.005 : belowPrice || currentPrice * 0.995;

  const sweepDirection = side === 'above' ? 'buy-side' : 'sell-side';
  const note =
    side === 'above'
      ? `${aboveScore} liquidity clusters above ${price.toFixed(2)} — market likely sweeps ${sweepDirection} before potential reversal.`
      : `${belowScore} liquidity clusters below ${price.toFixed(2)} — market likely sweeps ${sweepDirection} before potential reversal.`;

  return { side, price, note };
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. CONFIDENCE SCORING
// ─────────────────────────────────────────────────────────────────────────────
export function scoreConfidence(
  events: StructureEvent[],
  bias: Bias,
  obs: OrderBlock[],
  fvgs: FairValueGap[]
): Confidence {
  if (bias === 'ranging') return 'low';

  const recentEvents = events.slice(-6);
  const recentBOS    = recentEvents.filter((e) => e.type === 'BOS').length;
  const recentCHoCH  = recentEvents.filter((e) => e.type === 'CHoCH').length;
  const unmitigatedOBs = obs.length;

  if (recentBOS >= 2 && unmitigatedOBs >= 1 && fvgs.length >= 1) return 'high';
  if (recentBOS >= 1 || (recentCHoCH >= 1 && unmitigatedOBs >= 1)) return 'medium';
  return 'low';
}

// ─────────────────────────────────────────────────────────────────────────────
// HTF SUPPORT & RESISTANCE ANALYSIS — confluence-based zone clustering
// ─────────────────────────────────────────────────────────────────────────────
// Strategy: collect raw signals from 5 distinct HTF sources, cluster nearby
// signals into merged zones, score by confluence quality, then filter and rank.
// All signals come from CLOSED bars only — zero repaint risk.
// ─────────────────────────────────────────────────────────────────────────────

/** How close (as a fraction of price) signals must be to merge into one zone */
const HTF_ZONE_WIDTH_PCT   = 0.004; // 0.4%
/** Price must close 0.2% beyond a zone for it to be considered broken */
const HTF_BREAK_THRESHOLD  = 0.002;
/** Maximum zones to return; quality > quantity */
const HTF_MAX_ZONES        = 8;
/** Minimum strength score (0–100) to include a zone */
const HTF_MIN_STRENGTH     = 18;

/** Round-number increment per instrument (used for psychological level detection) */
const ROUND_NUMBER_STEP: Record<string, number> = {
  XAUUSD: 50,   // $50 increments for Gold
  NAS100: 250,  // 250-point increments for Nasdaq
};

interface RawSignal {
  price:        number;
  source:       ZoneSourceType;
  timeframe:    HTFTimeframe;
  baseStrength: number;
  time:         number; // Unix timestamp of originating bar
}

// ── Base strength weights per source/timeframe ────────────────────────────────
const SIGNAL_WEIGHTS: Record<ZoneSourceType, Record<HTFTimeframe, number>> = {
  prev_period:       { daily: 30, weekly: 40, monthly: 50 },
  swing_pivot:       { daily: 20, weekly: 28, monthly: 35 },
  round_number:      { daily: 15, weekly: 15, monthly: 15 },
  period_close:      { daily: 22, weekly: 30, monthly: 38 },
  liquidity_cluster: { daily: 18, weekly: 25, monthly: 32 },
};

/** Map timeframe hierarchy to a number for comparison */
const TF_RANK: Record<HTFTimeframe, number> = { daily: 1, weekly: 2, monthly: 3 };

/**
 * analyzeHTFZones — main HTF S/R entry point.
 * @param dailyBars  Closed daily OHLC bars (90+ bars recommended)
 * @param weeklyBars Completed weekly aggregated bars
 * @param monthlyBars Completed monthly aggregated bars
 * @param currentPrice Live/latest close price
 * @param instrumentKey Instrument key for round-number step lookup
 */
export function analyzeHTFZones(
  dailyBars:    OHLCBar[],
  weeklyBars:   OHLCBar[],
  monthlyBars:  OHLCBar[],
  currentPrice: number,
  instrumentKey: string,
): HTFAnalysisResult {
  const signals: RawSignal[] = [];

  // ── Source A: Previous Period High / Low ─────────────────────────────────
  // Uses the last COMPLETE bar of each timeframe.
  const addPrevHL = (bars: OHLCBar[], tf: HTFTimeframe) => {
    if (bars.length < 2) return;
    const prev = bars[bars.length - 1]; // last complete bar (current is excluded upstream)
    signals.push({ price: prev.high, source: 'prev_period', timeframe: tf, baseStrength: SIGNAL_WEIGHTS.prev_period[tf], time: prev.time });
    signals.push({ price: prev.low,  source: 'prev_period', timeframe: tf, baseStrength: SIGNAL_WEIGHTS.prev_period[tf], time: prev.time });
  };
  addPrevHL(dailyBars.slice(0, -1),   'daily');
  addPrevHL(weeklyBars,               'weekly');
  addPrevHL(monthlyBars,              'monthly');

  // ── Source B: Daily Swing Pivots (HTF fractals) ──────────────────────────
  // N=3 lookback on daily bars gives high-quality, low-noise pivots.
  const dailySwings = detectSwingPoints(dailyBars, 3);
  const recentSwings = dailySwings.slice(-12); // last 12 pivots
  for (const s of recentSwings) {
    signals.push({ price: s.price, source: 'swing_pivot', timeframe: 'daily', baseStrength: SIGNAL_WEIGHTS.swing_pivot.daily, time: s.time });
  }
  // Add weekly swing pivots from weekly bars
  const weeklySwings = detectSwingPoints(weeklyBars, 2);
  for (const s of weeklySwings.slice(-6)) {
    signals.push({ price: s.price, source: 'swing_pivot', timeframe: 'weekly', baseStrength: SIGNAL_WEIGHTS.swing_pivot.weekly, time: s.time });
  }

  // ── Source C: Round Number / Psychological Levels ────────────────────────
  const step = ROUND_NUMBER_STEP[instrumentKey] ?? 100;
  const rangePct = 0.05; // ±5% of current price
  const lo = Math.floor(currentPrice * (1 - rangePct) / step) * step;
  const hi = Math.ceil(currentPrice  * (1 + rangePct) / step) * step;
  const refTime = dailyBars[dailyBars.length - 1]?.time ?? Math.floor(Date.now() / 1000);
  for (let p = lo; p <= hi; p += step) {
    signals.push({ price: p, source: 'round_number', timeframe: 'daily', baseStrength: SIGNAL_WEIGHTS.round_number.daily, time: refTime });
  }

  // ── Source D: Previous Period Close (institutional reference) ────────────
  const addClose = (bars: OHLCBar[], tf: HTFTimeframe) => {
    if (bars.length < 2) return;
    const prev = bars[bars.length - 1];
    signals.push({ price: prev.close, source: 'period_close', timeframe: tf, baseStrength: SIGNAL_WEIGHTS.period_close[tf], time: prev.time });
  };
  addClose(dailyBars.slice(0, -1),   'daily');
  addClose(weeklyBars,               'weekly');
  addClose(monthlyBars,              'monthly');

  // ── Source E: Daily Equal Highs / Equal Lows (liquidity clusters) ────────
  const dailyLiqLevels = detectLiquidityLevels(dailySwings);
  for (const lvl of dailyLiqLevels.filter((l) => l.count >= 2)) {
    const strength = Math.min(SIGNAL_WEIGHTS.liquidity_cluster.daily * lvl.count, 60);
    signals.push({ price: lvl.price, source: 'liquidity_cluster', timeframe: 'daily', baseStrength: strength, time: refTime });
  }

  // ── Cluster signals into zones ────────────────────────────────────────────
  const zones = clusterSignalsToZones(signals, currentPrice, instrumentKey);

  // ── Derive HTF bias from zone balance ────────────────────────────────────
  const strongAbove = zones.filter((z) => z.type === 'resistance' && z.strengthScore >= 40);
  const strongBelow = zones.filter((z) => z.type === 'support'    && z.strengthScore >= 40);
  let htfBias: Bias = 'ranging';
  let htfBiasNote = 'HTF zone distribution is balanced — no directional edge.';

  if (strongBelow.length > strongAbove.length + 1) {
    htfBias = 'bullish';
    htfBiasNote = `${strongBelow.length} strong support zones hold below price vs ${strongAbove.length} resistance — HTF structure leans bullish.`;
  } else if (strongAbove.length > strongBelow.length + 1) {
    htfBias = 'bearish';
    htfBiasNote = `${strongAbove.length} strong resistance zones cap price vs ${strongBelow.length} support — HTF structure leans bearish.`;
  }

  return {
    zones: zones.slice(0, HTF_MAX_ZONES),
    htfBias,
    htfBiasNote,
    analyzedAt: new Date().toISOString(),
  };
}

/** Merge raw signals into scored, tiered HTF zones using greedy clustering */
function clusterSignalsToZones(
  signals:      RawSignal[],
  currentPrice: number,
  _instrumentKey: string,
): HTFZone[] {
  if (!signals.length) return [];

  // Sort ascending by price
  const sorted = [...signals].sort((a, b) => a.price - b.price);

  // Greedy forward-pass: absorb signals within HTF_ZONE_WIDTH_PCT of zone center
  const rawZones: RawSignal[][] = [];
  let current: RawSignal[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const center = weightedCenter(current);
    if (Math.abs(sorted[i].price - center) / center <= HTF_ZONE_WIDTH_PCT) {
      current.push(sorted[i]);
    } else {
      rawZones.push(current);
      current = [sorted[i]];
    }
  }
  rawZones.push(current);

  // Score, classify, and filter zones
  const allScores = rawZones.map(computeRawScore);
  const maxScore  = Math.max(...allScores, 1);

  const scored: HTFZone[] = rawZones.map((group, i) => {
    const center     = weightedCenter(group);
    const halfWidth  = center * HTF_ZONE_WIDTH_PCT;
    const sources    = group.map((s): HTFZoneSource => ({ type: s.source, timeframe: s.timeframe, price: s.price }));
    const rawScore   = allScores[i];
    const normalized = Math.round((rawScore / maxScore) * 100);

    // Highest timeframe that contributed
    const topTF = group.reduce<HTFTimeframe>((best, s) =>
      TF_RANK[s.timeframe] > TF_RANK[best] ? s.timeframe : best, 'daily'
    );

    // Zone type: support below price, resistance above, near if within 0.3%
    const distPct = Math.abs(center - currentPrice) / currentPrice;
    let type: HTFZone['type'] = center > currentPrice ? 'resistance' : 'support';
    if (distPct < 0.003) type = 'near';

    // Broken check: price has decisively closed through the zone
    const broken =
      (type === 'support'    && currentPrice < center * (1 - HTF_BREAK_THRESHOLD)) ||
      (type === 'resistance' && currentPrice > center * (1 + HTF_BREAK_THRESHOLD));

    const lastTouch = Math.max(...group.map((s) => s.time));

    return {
      price:         center,
      top:           center + halfWidth,
      bottom:        center - halfWidth,
      type,
      strengthScore: normalized,
      strengthTier:  scoreTier(normalized),
      timeframe:     topTF,
      sources,
      lastTouch,
      status:        broken ? 'broken' : 'active',
    };
  });

  return scored
    .filter((z) => z.status === 'active' && z.strengthScore >= HTF_MIN_STRENGTH)
    .sort((a, b) => b.strengthScore - a.strengthScore);
}

/** Weighted center: signals with higher baseStrength pull the centroid harder */
function weightedCenter(group: RawSignal[]): number {
  const totalW = group.reduce((s, r) => s + r.baseStrength, 0);
  return group.reduce((s, r) => s + r.price * r.baseStrength, 0) / totalW;
}

/** Raw score: sum of base strengths + confluence bonuses */
function computeRawScore(group: RawSignal[]): number {
  const base = group.reduce((s, r) => s + r.baseStrength, 0);
  const uniqueSources = new Set(group.map((r) => r.source)).size;
  const uniqueTFs     = new Set(group.map((r) => r.timeframe)).size;
  const touchBonus    = (uniqueSources - 1) * 10;  // +10 per extra distinct source type
  const confluenceBonus = uniqueTFs >= 2 ? 15 : 0; // +15 if multi-timeframe confluence
  return base + touchBonus + confluenceBonus;
}

/** Map normalized score to a human-readable tier */
function scoreTier(score: number): ZoneStrengthTier {
  if (score >= 80) return 'critical';
  if (score >= 60) return 'strong';
  if (score >= 40) return 'moderate';
  return 'weak';
}

// ─────────────────────────────────────────────────────────────────────────────
// MASTER ANALYSIS FUNCTION — compose all sub-analyses
// ─────────────────────────────────────────────────────────────────────────────
export function analyzeMarketStructure(
  bars: OHLCBar[],
  dailyBars: OHLCBar[]
): {
  bias: Bias;
  confidence: Confidence;
  currentPrice: number;
  swingPoints: SwingPoint[];
  structureEvents: StructureEvent[];
  keyLevels: KeyLevels;
  liquidityConcentration: LiquidityConcentration;
} {
  const currentPrice = bars[bars.length - 1]?.close ?? 0;
  const swingPoints  = detectSwingPoints(bars);
  const { events, bias } = detectStructureEvents(bars, swingPoints);
  const obs          = detectOrderBlocks(bars, events, currentPrice);
  const fvgs         = detectFVGs(bars, currentPrice);
  const liquidity    = detectLiquidityLevels(swingPoints);
  const { previousDayHigh, previousDayLow, previousWeekHigh, previousWeekLow } =
    getPreviousDayWeekLevels(dailyBars);
  const liquidityConcentration = computeLiquidityConcentration(
    currentPrice, liquidity, obs, bias
  );
  const confidence = scoreConfidence(events, bias, obs, fvgs);

  // Support = recent swing lows below price, resistance = swing highs above
  const recentSwings = swingPoints.slice(-30);
  const support = recentSwings
    .filter((s) => s.type === 'low' && s.price < currentPrice)
    .map((s) => s.price)
    .sort((a, b) => b - a) // closest first
    .slice(0, 3);
  const resistance = recentSwings
    .filter((s) => s.type === 'high' && s.price > currentPrice)
    .map((s) => s.price)
    .sort((a, b) => a - b) // closest first
    .slice(0, 3);

  const keyLevels: KeyLevels = {
    support,
    resistance,
    orderBlocks: obs,
    fvgs,
    liquidityLevels: liquidity,
    previousDayHigh,
    previousDayLow,
    previousWeekHigh,
    previousWeekLow,
  };

  return {
    bias,
    confidence,
    currentPrice,
    swingPoints: swingPoints.slice(-50), // last 50 swings for chart
    structureEvents: events.slice(-10),
    keyLevels,
    liquidityConcentration,
  };
}
