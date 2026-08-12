// ─────────────────────────────────────────────────────────────────────────────
// SENTIMENT PROMPT BUILDER
// ─────────────────────────────────────────────────────────────────────────────
//
// This is the MAIN FUNCTION TO EDIT if you want to refine the AI's analysis.
// Optimised for qwen2.5:7b-instruct running locally via Ollama.
//
// OUTPUT SCHEMA (enforced via Ollama's format:"json" mode):
// {
//   "sentiment":      "positive" | "neutral" | "negative",   // USD impact
//   "explanation":    string,                                 // 2-3 sentences
//   "summary":        string,                                 // ≤12 words
//   "goldRelevance":  "high" | "medium" | "low",
//   "goldBias":       "positive" | "neutral" | "negative",   // XAUUSD direction
//   "us100Relevance": "high" | "medium" | "low",
//   "us100Bias":      "positive" | "neutral" | "negative"    // Nasdaq direction
// }
//
// EDITING TIPS:
//   • Keep the "OUTPUT" section explicit — Qwen responds well to strict schemas.
//   • Avoid very long prompts; qwen2.5:7b has a ~32k context but inference is
//     slower on 4.7 GB GGUF. Concise prompts = faster responses.
//   • Set OLLAMA_MODEL=qwen2.5:14b-instruct in .env for higher accuracy.
//   • To add more assets (CHF, JPY, Oil) just extend the OUTPUT schema and
//     add a section to the analysis instructions below.
// ─────────────────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function analyzeSentimentPrompt(event: Record<string, any>): string {
  const { title, country, date, impact, forecast, previous, actual } = event;

  const hasActual = actual && String(actual).trim() !== '';
  const releaseStatus = hasActual
    ? `Actual result: ${actual} (RELEASED — this is the most important figure).`
    : `Actual result: NOT YET RELEASED. Base your analysis on forecast vs previous only.`;

  return `You are a professional forex/macro analyst. Analyze the economic event below and return a JSON object.

EVENT:
- Name: ${title}
- Country/Currency: ${country}
- Date: ${date}
- Impact: ${impact}
- Forecast: ${forecast || 'N/A'}
- Previous: ${previous || 'N/A'}
- Actual: ${actual || 'N/A'}

RELEASE STATUS: ${releaseStatus}

ANALYSIS FRAMEWORK:
1. Surprise factor (actual vs forecast) — most important driver
2. Trend (actual vs previous) — secondary
3. Event tier — is this tier-1 (NFP, CPI, FOMC, GDP) or lower?
4. Gold (XAUUSD) — rallies on USD weakness, risk-off, or inflation surprises
5. US100 (Nasdaq) — falls on hawkish Fed surprises or rate-hike fears; rises on soft-landing signals

SENTIMENT DEFINITIONS (for USD):
- "positive" = bullish USD (strong data, hawkish Fed outcome)
- "negative" = bearish USD (weak data, dovish Fed, miss vs forecast)
- "neutral"  = in-line, no meaningful surprise

GOLD BIAS:
- "positive" = price rises (USD weak, inflation, risk-off)
- "negative" = price falls (USD strong, risk-on, rate hike)

US100 BIAS:
- "positive" = Nasdaq rises (risk-on, rate-cut hopes, soft landing)
- "negative" = Nasdaq falls (hot inflation, rate-hike fears, recession)

OUTPUT — respond with ONLY this JSON object, no markdown, no extra text:
{
  "sentiment": "<positive|neutral|negative>",
  "explanation": "<2-3 sentences: what happened, the surprise factor, likely market reaction>",
  "summary": "<one punchy line max 12 words>",
  "goldRelevance": "<high|medium|low>",
  "goldBias": "<positive|neutral|negative>",
  "us100Relevance": "<high|medium|low>",
  "us100Bias": "<positive|neutral|negative>"
}`.trim();
}
