// ─────────────────────────────────────────────────────────────────────────────
// MARKET DIRECTION AI PROMPT
// ─────────────────────────────────────────────────────────────────────────────
// Edit this function to refine the AI's plain-English path explanation.
// The prompt receives the structured analysis result and asks the LLM to write
// the "targetPath" summary used in the Market Direction panel.
// ─────────────────────────────────────────────────────────────────────────────

import type { Bias, Confidence, KeyLevels, LiquidityConcentration } from '../src/types/marketStructure.js';

export function buildMarketDirectionPrompt(params: {
  instrument: string;
  bias: Bias;
  confidence: Confidence;
  currentPrice: number;
  keyLevels: KeyLevels;
  liquidityConcentration: LiquidityConcentration;
}): string {
  const { instrument, bias, confidence, currentPrice, keyLevels, liquidityConcentration } = params;
  const { support, resistance, orderBlocks, fvgs, previousDayHigh, previousDayLow,
          previousWeekHigh, previousWeekLow, liquidityLevels } = keyLevels;

  const nearestOBs = orderBlocks.slice(0, 2)
    .map((ob) => `${ob.type.toUpperCase()} OB at ${ob.bottom.toFixed(2)}–${ob.top.toFixed(2)}`)
    .join(', ') || 'none identified';

  const nearestFVGs = fvgs.slice(0, 2)
    .map((f) => `${f.type} FVG at ${f.bottom.toFixed(2)}–${f.top.toFixed(2)}`)
    .join(', ') || 'none identified';

  const eqHighs = liquidityLevels.filter((l) => l.type === 'equal_highs' && l.price > currentPrice)
    .slice(0, 2)
    .map((l) => `${l.price.toFixed(2)} (${l.count}x)`)
    .join(', ') || 'none';

  const eqLows = liquidityLevels.filter((l) => l.type === 'equal_lows' && l.price < currentPrice)
    .slice(0, 2)
    .map((l) => `${l.price.toFixed(2)} (${l.count}x)`)
    .join(', ') || 'none';

  return `You are a professional SMC (Smart Money Concepts) / ICT-based trader and analyst.
Based on the structural analysis below, write a concise, plain-English trading narrative (3-5 sentences) explaining:
1. The current market bias and why
2. Where liquidity is concentrated and which side is likely to be swept first
3. The most likely price path (e.g. "Price is likely to sweep X before reversing toward Y")
4. Any key levels to watch

INSTRUMENT: ${instrument}
CURRENT PRICE: ${currentPrice.toFixed(2)}
STRUCTURE BIAS: ${bias.toUpperCase()}
CONFIDENCE: ${confidence.toUpperCase()}

KEY LEVELS:
- Nearest Support: ${support.slice(0,2).map(p => p.toFixed(2)).join(', ') || 'N/A'}
- Nearest Resistance: ${resistance.slice(0,2).map(p => p.toFixed(2)).join(', ') || 'N/A'}
- Order Blocks: ${nearestOBs}
- Fair Value Gaps: ${nearestFVGs}
- Equal Highs (buy-side liq): ${eqHighs}
- Equal Lows (sell-side liq): ${eqLows}
- Previous Day High: ${previousDayHigh.toFixed(2)}
- Previous Day Low: ${previousDayLow.toFixed(2)}
- Previous Week High: ${previousWeekHigh.toFixed(2)}
- Previous Week Low: ${previousWeekLow.toFixed(2)}

LIQUIDITY CONCENTRATION:
- Side: ${liquidityConcentration.side.toUpperCase()} current price
- Key liquidity price: ${liquidityConcentration.price.toFixed(2)}
- Note: ${liquidityConcentration.note}

IMPORTANT RULES:
- Keep the response to 3-5 sentences maximum
- Use specific price levels in your explanation
- Do NOT give financial advice or tell the trader to buy/sell
- Frame it as "the market structure suggests..." or "price is likely to..."
- Be direct and informative, trader-style language

OUTPUT — respond with ONLY this JSON object, no markdown, no extra text:
{
  "targetPath": "<your 3-5 sentence plain-English market path explanation>"
}`.trim();
}
