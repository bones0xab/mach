// ─────────────────────────────────────────────────────────────────────────────
// TypeScript types for the Market Direction & Key Levels module
// ─────────────────────────────────────────────────────────────────────────────

export type Bias = 'bullish' | 'bearish' | 'ranging';
export type Confidence = 'low' | 'medium' | 'high';
export type Side = 'above' | 'below';
export type OBType = 'bullish' | 'bearish';
export type Timeframe = '5m' | '15m' | '30m' | '1h' | '4h' | '1d';
export type HTFTimeframe = 'daily' | 'weekly' | 'monthly';
export type ZoneStrengthTier = 'critical' | 'strong' | 'moderate' | 'weak';
export type ZoneSourceType = 'prev_period' | 'swing_pivot' | 'round_number' | 'period_close' | 'liquidity_cluster';

export interface OHLCBar {
  time: number;   // Unix timestamp (seconds)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SwingPoint {
  time: number;
  price: number;
  type: 'high' | 'low';
  index: number;
}

export interface StructureEvent {
  time: number;
  price: number;
  type: 'BOS' | 'CHoCH';
  direction: 'bullish' | 'bearish';
}

export interface OrderBlock {
  time: number;
  top: number;
  bottom: number;
  midpoint: number;
  type: OBType;
  mitigated: boolean;
}

export interface FairValueGap {
  time: number;
  top: number;
  bottom: number;
  type: OBType;    // bullish FVG = price should come back up to fill
  filled: boolean;
}

export interface LiquidityLevel {
  price: number;
  count: number;   // how many swing points clustered here
  type: 'equal_highs' | 'equal_lows';
}

export interface KeyLevels {
  support: number[];
  resistance: number[];
  orderBlocks: OrderBlock[];
  fvgs: FairValueGap[];
  liquidityLevels: LiquidityLevel[];
  previousDayHigh: number;
  previousDayLow: number;
  previousWeekHigh: number;
  previousWeekLow: number;
}

export interface LiquidityConcentration {
  side: Side;
  price: number;
  note: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// HTF SUPPORT & RESISTANCE ZONE TYPES
// ─────────────────────────────────────────────────────────────────────────────

/** A single signal that contributed to an HTF zone */
export interface HTFZoneSource {
  type: ZoneSourceType;
  timeframe: HTFTimeframe;
  price: number;
}

/** A merged, scored higher-timeframe S/R zone */
export interface HTFZone {
  price: number;           // Zone center (weighted average of contributing signals)
  top: number;             // Upper boundary of zone
  bottom: number;          // Lower boundary of zone
  type: 'support' | 'resistance' | 'near';
  strengthScore: number;   // 0–100
  strengthTier: ZoneStrengthTier;
  timeframe: HTFTimeframe; // Highest timeframe that contributed a signal
  sources: HTFZoneSource[];
  lastTouch: number;       // Unix timestamp of most recent signal
  status: 'active' | 'broken';
}

/** The full HTF S/R analysis result */
export interface HTFAnalysisResult {
  zones: HTFZone[];        // Active zones, sorted by strengthScore DESC
  htfBias: Bias;           // Derived from zone balance around current price
  htfBiasNote: string;     // Human-readable explanation of the HTF bias
  analyzedAt: string;
}

// The full market structure result returned by the server
export interface MarketStructureResult {
  instrument: string;
  instrumentLabel: string;
  timeframe: Timeframe;
  bias: Bias;
  currentPrice: number;
  keyLevels: KeyLevels;
  liquidityConcentration: LiquidityConcentration;
  swingPoints: SwingPoint[];
  structureEvents: StructureEvent[];
  ohlcData: OHLCBar[];
  targetPath: string;        // AI-generated plain-English explanation
  confidence: Confidence;
  analyzedAt: string;        // ISO timestamp
  htfAnalysis?: HTFAnalysisResult; // Higher-timeframe S/R zones (optional for backward compat)
}

// Per-instrument state in the Zustand store
export interface InstrumentState {
  key: 'NAS100' | 'XAUUSD';
  result: MarketStructureResult | null;
  isLoading: boolean;
  error: string | null;
  selectedTimeframe: Timeframe;
}
