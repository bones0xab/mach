// ─────────────────────────────────────────────────────────────────────────────
// GET /api/calendar/:week        — ForexFactory public JSON mirror proxy
// POST /api/sentiment            — Single event AI analysis via Ollama
// POST /api/sentiment/batch      — Batch AI analysis via Ollama
// GET /api/market/:inst/:tf      — OHLC bars for an instrument + timeframe
// GET /api/market/:inst/analyze  — Full SMC analysis + AI path for instrument
// ─────────────────────────────────────────────────────────────────────────────
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { analyzeSentimentPrompt } from './sentimentPrompt.js';
import { fetchOHLC, fetchDailyBars, fetchExtendedDailyBars, aggregateToWeekly, aggregateToMonthly, INSTRUMENTS, type InstrumentKey, type TFKey } from './marketData.js';
import { analyzeMarketStructure, analyzeHTFZones } from './marketStructureAnalysis.js';
import { buildMarketDirectionPrompt } from './marketDirectionPrompt.js';
import { computeGVI, buildGVISnapshot } from './volatilityEngine.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// ── Ollama config (no API key needed for local inference) ─────────────────────
const OLLAMA_BASE = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:7b-instruct';
const OLLAMA_URL = `${OLLAMA_BASE}/v1/chat/completions`;

app.use(cors({ origin: true }));
app.use(express.json());

// ─────────────────────────────────────────────────────────────────────────────
// Shared helper: call Ollama and return parsed JSON result
// ─────────────────────────────────────────────────────────────────────────────
async function callOllama(prompt: string): Promise<Record<string, unknown>> {
  const response = await fetch(OLLAMA_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      temperature: 0.2,
      // Ollama supports format:"json" to force JSON output
      format: 'json',
      stream: false,
      messages: [
        {
          role: 'system',
          content:
            'You are a professional forex and macro analyst. ' +
            'You MUST respond with a single valid JSON object only — no markdown fences, no extra text.',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Ollama error ${response.status}: ${errText}`);
  }

  const data = (await response.json()) as {
    choices: { message: { content: string } }[];
  };

  const raw = data.choices[0].message.content.trim();

  // Strip any accidental markdown fences Qwen might add
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');

  return JSON.parse(cleaned) as Record<string, unknown>;
}

// ── Calendar proxy with in-memory caching & fallbacks ───────────────────────
const calendarCache: Record<string, { data: unknown; timestamp: number }> = {};
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache

app.get('/api/calendar/:week', async (req, res) => {
  const { week } = req.params;
  const allowed = ['thisweek', 'lastweek', 'nextweek'];
  if (!allowed.includes(week)) {
    return res.status(400).json({ error: 'Invalid week parameter' });
  }

  const now = Date.now();
  const cached = calendarCache[week];

  // Return cached data if fresh (< 5 minutes)
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json(cached.data);
  }

  // List of mirror endpoints to try (nfs.faireconomy.media only provides ff_calendar_thisweek.json)
  const endpoints = [
    `https://nfs.faireconomy.media/ff_calendar_${week}.json`,
  ];

  let lastStatus: number | null = null;

  for (const url of endpoints) {
    try {
      const upstream = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      lastStatus = upstream.status;

      if (upstream.ok) {
        const data = await upstream.json();
        if (Array.isArray(data) && data.length > 0) {
          calendarCache[week] = { data, timestamp: now };
          res.setHeader('Cache-Control', 'public, max-age=300');
          return res.json(data);
        }
      }
      console.warn(`Mirror ${url} returned status ${upstream.status}`);
    } catch (err) {
      console.warn(`Fetch failed for mirror ${url}:`, err);
    }
  }

  // If all live fetches failed, fall back to stale cache if available
  if (cached) {
    console.log(`Serving stale cached calendar data for ${week}`);
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.json(cached.data);
  }

  if (week !== 'thisweek' && lastStatus === 404) {
    return res.status(404).json({
      error: `The public ForexFactory mirror (faireconomy.media) only publishes data for the current week. "${week}" data is not hosted on the public mirror.`,
    });
  }

  return res.status(502).json({
    error: 'ForexFactory mirror unreachable or rate-limited. Please try refreshing in a few moments.',
  });
});

// ── Sentiment (single event) ──────────────────────────────────────────────────
app.post('/api/sentiment', async (req, res) => {
  const { event } = req.body;
  if (!event) return res.status(400).json({ error: 'Missing event body' });

  try {
    const prompt = analyzeSentimentPrompt(event);
    const result = await callOllama(prompt);
    return res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Analysis failed';
    console.error('Sentiment route error:', msg);

    // Helpful message if Ollama isn't reachable
    if (msg.includes('ECONNREFUSED') || msg.includes('fetch failed')) {
      return res.status(503).json({
        error: 'Cannot connect to Ollama',
        detail: `Make sure Ollama is running: ollama serve  (tried ${OLLAMA_URL})`,
      });
    }
    return res.status(500).json({ error: msg });
  }
});

// ── Sentiment (batch) ─────────────────────────────────────────────────────────
// Ollama runs locally so we keep concurrency LOW (2) to avoid context switching
// overhead on the GPU / CPU and OOM errors.
app.post('/api/sentiment/batch', async (req, res) => {
  const { events } = req.body as { events: { id: string; [key: string]: unknown }[] };
  if (!Array.isArray(events) || events.length === 0) {
    return res.status(400).json({ error: 'Missing or empty events array' });
  }

  const results: Record<string, unknown> = {};

  // Reduced concurrency for local inference (2 vs 5 for cloud APIs)
  const CONCURRENCY = 2;

  for (let i = 0; i < events.length; i += CONCURRENCY) {
    const chunk = events.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (event) => {
        try {
          const prompt = analyzeSentimentPrompt(event);
          results[event.id] = await callOllama(prompt);
        } catch (err) {
          results[event.id] = {
            error: err instanceof Error ? err.message : 'Failed to analyze event',
          };
        }
      })
    );
  }

  return res.json({ results });
});

// ── Full market structure analysis endpoint ───────────────────────────────────
// GET /api/market/:instrument/analyze
// Fetches OHLC data, runs SMC analysis, calls Ollama for targetPath
app.get('/api/market/:instrument/analyze', async (req, res) => {
  const { instrument } = req.params;
  const tf = (req.query.tf as TFKey) || '4h';

  if (!INSTRUMENTS[instrument as InstrumentKey]) {
    return res.status(400).json({ error: `Unknown instrument: ${instrument}` });
  }

  try {
    // Fetch OHLC + daily bars in parallel
    const [bars, dailyBars] = await Promise.all([
      fetchOHLC(instrument as InstrumentKey, tf),
      fetchDailyBars(instrument as InstrumentKey),
    ]);

    if (!bars.length) {
      return res.status(502).json({ error: 'No market data returned from Yahoo Finance' });
    }

    // Run SMC analysis (intraday)
    const analysis = analyzeMarketStructure(bars, dailyBars);

    // Run HTF S/R zone analysis using daily bars aggregated to weekly/monthly
    const weeklyBars  = aggregateToWeekly(dailyBars);
    const monthlyBars = aggregateToMonthly(dailyBars);
    const htfAnalysis = analyzeHTFZones(
      dailyBars,
      weeklyBars,
      monthlyBars,
      analysis.currentPrice,
      instrument,
    );

    // Build AI prompt and get targetPath from Ollama
    const prompt = buildMarketDirectionPrompt({
      instrument: INSTRUMENTS[instrument as InstrumentKey].name,
      ...analysis,
    });

    let targetPath = 'AI analysis unavailable — Ollama may not be running.';
    try {
      const aiResult = await callOllama(prompt);
      targetPath = String(aiResult.targetPath ?? targetPath);
    } catch (aiErr) {
      console.warn('Market direction AI failed:', aiErr);
    }

    const result = {
      instrument,
      instrumentLabel: INSTRUMENTS[instrument as InstrumentKey].name,
      timeframe: tf,
      analyzedAt: new Date().toISOString(),
      currentPrice: analysis.currentPrice,
      bias: analysis.bias,
      confidence: analysis.confidence,
      keyLevels: analysis.keyLevels,
      liquidityConcentration: analysis.liquidityConcentration,
      swingPoints: analysis.swingPoints,
      structureEvents: analysis.structureEvents,
      ohlcData: bars.slice(-200), // last 200 bars for chart
      targetPath,
      htfAnalysis,              // HTF S/R zones (D/W/M confluence)
    };

    return res.json(result);
  } catch (err) {
    console.error('Market analysis error:', err);
    return res.status(500).json({ error: 'Market analysis failed', detail: String(err) });
  }
});

// ── Gold Volatility Index (GVI) endpoint ────────────────────────────────────
// GET /api/market/XAUUSD/volatility
// ⚠️ Must be registered BEFORE the generic /:instrument/:timeframe route
// Returns real-time GVI computed from Yahoo Finance daily bars
app.get('/api/market/XAUUSD/volatility', async (_req, res) => {
  try {
    const bars = await fetchExtendedDailyBars('XAUUSD', 3);

    if (bars.length < 60) {
      return res.status(502).json({ error: 'Not enough historical data to compute GVI' });
    }

    const rows     = computeGVI(bars);
    const snapshot = buildGVISnapshot(rows);
    return res.json(snapshot);
  } catch (err) {
    console.error('GVI endpoint error:', err);
    return res.status(500).json({ error: 'Failed to compute Gold Volatility Index', detail: String(err) });
  }
});

// ── Market OHLC data endpoint ─────────────────────────────────────────────────
// GET /api/market/:instrument/:timeframe
// Returns raw OHLC bars for charting
app.get('/api/market/:instrument/:timeframe', async (req, res) => {
  const { instrument, timeframe } = req.params;
  if (!INSTRUMENTS[instrument as InstrumentKey]) {
    return res.status(400).json({ error: `Unknown instrument: ${instrument}` });
  }
  const validTFs: TFKey[] = ['5m', '15m', '30m', '1h', '4h', '1d'];
  if (!validTFs.includes(timeframe as TFKey)) {
    return res.status(400).json({ error: `Invalid timeframe: ${timeframe}` });
  }
  try {
    const bars = await fetchOHLC(instrument as InstrumentKey, timeframe as TFKey);
    return res.json({ bars });
  } catch (err) {
    console.error('Market OHLC error:', err);
    return res.status(502).json({ error: 'Failed to fetch market data', detail: String(err) });
  }
});


app.listen(PORT, () => {
  console.log(`\n🚀 Sentiment API server running at http://localhost:${PORT}`);
  console.log(`   🦙 Ollama endpoint : ${OLLAMA_URL}`);
  console.log(`   🤖 Model           : ${OLLAMA_MODEL}`);
  console.log(`   ℹ️  No API key required — local inference only\n`);
});
