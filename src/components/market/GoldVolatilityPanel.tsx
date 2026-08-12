import { useEffect, useRef, useState, useCallback } from 'react';
import { fetchGVI } from '../../services/volatilityApi';
import type { GVISnapshot, GVIRow } from '../../types/volatility';
import { RefreshCw, TrendingUp, AlertTriangle, Flame, Wind, Loader2, AlertCircle, Radio } from 'lucide-react';

// ── TradingView live CFD chart (XAUUSD / Gold Spot) ──────────────────────────
// Uses a Blob URL iframe: builds the full TV widget HTML (with both the inline
// JSON config script AND the loader script, exactly as TradingView provides),
// converts it to a Blob, and loads it in an <iframe>. Avoids all script
// injection issues (React transpilation, SyntaxError from DOM evaluation, etc.)
function TradingViewChart() {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const config = JSON.stringify({
      autosize:            true,
      symbol:              'OANDA:XAUUSD',
      interval:            '5',
      timezone:            'Etc/UTC',
      theme:               'dark',
      style:               '1',
      locale:              'en',
      backgroundColor:     '#141824',
      gridColor:           'rgba(255,255,255,0.04)',
      hide_top_toolbar:    false,
      hide_legend:         false,
      allow_symbol_change: false,
      save_image:          false,
      calendar:            false,
      hide_volume:         false,
      support_host:        'https://www.tradingview.com',
    });

    // Build a self-contained HTML page — exactly what TradingView's copy-paste
    // embed code looks like inside a standalone file.
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    html, body { margin: 0; padding: 0; height: 100%; background: #141824; }
    .tradingview-widget-container { height: 100%; }
    .tradingview-widget-container__widget { height: calc(100% - 28px); }
    .tradingview-widget-copyright { font-size: 11px; font-family: sans-serif; color: #6b7280; padding: 4px 8px; }
    .tradingview-widget-copyright a { color: #6b7280; text-decoration: none; }
  </style>
</head>
<body>
  <div class="tradingview-widget-container">
    <div class="tradingview-widget-container__widget"></div>
    <div class="tradingview-widget-copyright">
      <a href="https://www.tradingview.com/" rel="noopener nofollow" target="_blank">Track all markets on TradingView</a>
    </div>
    <script type="text/javascript" src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js" async>
    ${config}
    <\/script>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html' });
    const url  = URL.createObjectURL(blob);

    const iframe = iframeRef.current;
    if (iframe) iframe.src = url;

    return () => { URL.revokeObjectURL(url); };
  }, []);

  return (
    <iframe
      ref={iframeRef}
      style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
      title="XAUUSD Live Chart — OANDA CFD"
      sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
    />
  );
}


// ── Regime palette ────────────────────────────────────────────────────────────
const REGIMES: Record<string, { label: string; color: string; bg: string; border: string; icon: JSX.Element }> = {
  Low: {
    label: 'Low — Calm Market',
    color: '#10b981',
    bg: 'rgba(16,185,129,0.12)',
    border: 'rgba(16,185,129,0.35)',
    icon: <Wind size={18} />,
  },
  Normal: {
    label: 'Normal — Balanced',
    color: '#3b82f6',
    bg: 'rgba(59,130,246,0.12)',
    border: 'rgba(59,130,246,0.35)',
    icon: <TrendingUp size={18} />,
  },
  Elevated: {
    label: 'Elevated — Caution',
    color: '#f59e0b',
    bg: 'rgba(245,158,11,0.12)',
    border: 'rgba(245,158,11,0.35)',
    icon: <AlertTriangle size={18} />,
  },
  Extreme: {
    label: 'Extreme — Danger',
    color: '#ef4444',
    bg: 'rgba(239,68,68,0.12)',
    border: 'rgba(239,68,68,0.35)',
    icon: <Flame size={18} />,
  },
  'N/A': {
    label: 'N/A',
    color: '#6b7280',
    bg: 'rgba(107,114,128,0.12)',
    border: 'rgba(107,114,128,0.35)',
    icon: <TrendingUp size={18} />,
  },
};

const ZONE_COLORS = [
  { from: 0,  to: 25,  color: '#10b981', label: 'Low',      alpha: 0.10 },
  { from: 25, to: 50,  color: '#eab308', label: 'Normal',   alpha: 0.08 },
  { from: 50, to: 75,  color: '#f97316', label: 'Elevated', alpha: 0.10 },
  { from: 75, to: 100, color: '#ef4444', label: 'Extreme',  alpha: 0.12 },
];

// ── Canvas chart component ────────────────────────────────────────────────────
function GVIChart({ series, currentGVI }: { series: GVIRow[]; currentGVI: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || series.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.offsetWidth;
    const H = canvas.offsetHeight;
    canvas.width  = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    const pad = { top: 16, right: 16, bottom: 36, left: 44 };
    const chartW = W - pad.left - pad.right;
    const chartH = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    // ── Zone backgrounds ────────────────────────────────────────────────────
    ZONE_COLORS.forEach(({ from, to, color, alpha }) => {
      const y1 = pad.top + chartH * (1 - to / 100);
      const y2 = pad.top + chartH * (1 - from / 100);
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.fillRect(pad.left, y1, chartW, y2 - y1);
      ctx.globalAlpha = 1;
    });

    // ── Grid lines ──────────────────────────────────────────────────────────
    [0, 25, 50, 75, 100].forEach((v) => {
      const y = pad.top + chartH * (1 - v / 100);
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + chartW, y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Y label
      ctx.fillStyle = 'rgba(136,146,164,0.8)';
      ctx.font = '10px Inter, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(String(v), pad.left - 6, y + 3);
    });

    // ── X axis labels ───────────────────────────────────────────────────────
    const step = Math.floor(series.length / 6);
    series.forEach((row, i) => {
      if (i % step === 0) {
        const x = pad.left + (i / (series.length - 1)) * chartW;
        const label = row.date.slice(0, 7); // YYYY-MM
        ctx.fillStyle = 'rgba(136,146,164,0.7)';
        ctx.font = '9px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, x, H - 8);
      }
    });

    // ── GVI line ────────────────────────────────────────────────────────────
    const validRows = series.filter((r) => r.gvi !== null);
    if (validRows.length < 2) return;

    // Gradient fill under GVI
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + chartH);
    grad.addColorStop(0, 'rgba(201,162,75,0.25)');
    grad.addColorStop(1, 'rgba(201,162,75,0)');

    ctx.beginPath();
    validRows.forEach((row, i) => {
      const allIdx = series.findIndex((s) => s.date === row.date);
      const x = pad.left + (allIdx / (series.length - 1)) * chartW;
      const y = pad.top + chartH * (1 - (row.gvi as number) / 100);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    const lastIdx = series.findIndex((s) => s.date === validRows[validRows.length - 1].date);
    ctx.lineTo(pad.left + (lastIdx / (series.length - 1)) * chartW, pad.top + chartH);
    ctx.lineTo(pad.left, pad.top + chartH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    validRows.forEach((row, i) => {
      const allIdx = series.findIndex((s) => s.date === row.date);
      const x = pad.left + (allIdx / (series.length - 1)) * chartW;
      const y = pad.top + chartH * (1 - (row.gvi as number) / 100);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#C9A24B';
    ctx.lineWidth = 2;
    ctx.stroke();

    // ── Current level marker ────────────────────────────────────────────────
    const cy = pad.top + chartH * (1 - currentGVI / 100);
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(201,162,75,0.5)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.moveTo(pad.left, cy);
    ctx.lineTo(pad.left + chartW, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Current value badge
    const cx = pad.left + chartW;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#C9A24B';
    ctx.fill();

    ctx.fillStyle = '#C9A24B';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`GVI ${currentGVI.toFixed(1)}`, cx - 8, cy - 6);

  }, [series, currentGVI]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: '100%', display: 'block' }}
    />
  );
}

// ── Price sparkline ───────────────────────────────────────────────────────────
function PriceSparkline({ series }: { series: GVIRow[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || series.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.offsetWidth;
    const H = canvas.offsetHeight;
    canvas.width  = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    const pad = { top: 8, right: 8, bottom: 24, left: 52 };
    const chartW = W - pad.left - pad.right;
    const chartH = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    const closes = series.map((r) => r.close);
    const minC = Math.min(...closes);
    const maxC = Math.max(...closes);
    const range = maxC - minC || 1;

    // Grid
    [0, 0.5, 1].forEach((t) => {
      const y = pad.top + chartH * (1 - t);
      const val = minC + t * range;
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + chartW, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(136,146,164,0.7)';
      ctx.font = '9px Inter, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`$${val.toFixed(0)}`, pad.left - 4, y + 3);
    });

    // X labels
    const step = Math.floor(series.length / 5);
    series.forEach((row, i) => {
      if (i % step === 0) {
        const x = pad.left + (i / (series.length - 1)) * chartW;
        ctx.fillStyle = 'rgba(136,146,164,0.7)';
        ctx.font = '9px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(row.date.slice(0, 7), x, H - 6);
      }
    });

    // Gradient fill
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + chartH);
    grad.addColorStop(0, 'rgba(201,162,75,0.2)');
    grad.addColorStop(1, 'rgba(201,162,75,0)');

    ctx.beginPath();
    series.forEach((row, i) => {
      const x = pad.left + (i / (series.length - 1)) * chartW;
      const y = pad.top + chartH * (1 - (row.close - minC) / range);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(pad.left + chartW, pad.top + chartH);
    ctx.lineTo(pad.left, pad.top + chartH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    series.forEach((row, i) => {
      const x = pad.left + (i / (series.length - 1)) * chartW;
      const y = pad.top + chartH * (1 - (row.close - minC) / range);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#C9A24B';
    ctx.lineWidth = 1.5;
    ctx.stroke();

  }, [series]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: '100%', display: 'block' }}
    />
  );
}

// ── Gauge component ───────────────────────────────────────────────────────────
function GVIGauge({ value, regime }: { value: number; regime: string }) {
  const meta = REGIMES[regime] ?? REGIMES['N/A'];
  const clamp = Math.min(100, Math.max(0, value));
  // Semicircle: -180deg to 0deg (left to right)
  const angle = -180 + (clamp / 100) * 180; // degrees from negative x axis
  const rad = (angle * Math.PI) / 180;
  const r = 80;
  const cx = 110, cy = 100;
  const nx = cx + r * Math.cos(rad);
  const ny = cy + r * Math.sin(rad);

  const zoneColors = ['#10b981', '#eab308', '#f97316', '#ef4444'];

  return (
    <div className="gvi-gauge-wrap">
      <svg viewBox="0 0 220 115" className="gvi-gauge-svg">
        {/* Zone arcs */}
        {[
          { start: -180, end: -135, color: '#10b981' },
          { start: -135, end: -90,  color: '#eab308' },
          { start: -90,  end: -45,  color: '#f97316' },
          { start: -45,  end: 0,    color: '#ef4444' },
        ].map(({ start, end, color }, idx) => {
          const s = (start * Math.PI) / 180;
          const e = (end   * Math.PI) / 180;
          const x1 = cx + r * Math.cos(s);
          const y1 = cy + r * Math.sin(s);
          const x2 = cx + r * Math.cos(e);
          const y2 = cy + r * Math.sin(e);
          return (
            <path
              key={idx}
              d={`M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`}
              fill="none"
              stroke={color}
              strokeWidth="16"
              strokeOpacity="0.25"
            />
          );
        })}

        {/* Active arc */}
        {(() => {
          const startRad = (-180 * Math.PI) / 180;
          const x1 = cx + r * Math.cos(startRad);
          const y1 = cy + r * Math.sin(startRad);
          const largeArc = clamp > 50 ? 1 : 0;
          return (
            <path
              d={`M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${nx} ${ny}`}
              fill="none"
              stroke={meta.color}
              strokeWidth="16"
              strokeLinecap="round"
              strokeOpacity="0.85"
            />
          );
        })()}

        {/* Needle */}
        <line
          x1={cx}
          y1={cy}
          x2={nx}
          y2={ny}
          stroke={meta.color}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r="5" fill={meta.color} />

        {/* Center value */}
        <text x={cx} y={cy + 22} textAnchor="middle" fill={meta.color} fontSize="22" fontWeight="700" fontFamily="Inter, sans-serif">
          {clamp.toFixed(1)}
        </text>
        <text x={cx} y={cy + 36} textAnchor="middle" fill="rgba(136,146,164,0.8)" fontSize="9" fontFamily="Inter, sans-serif">
          GVI / 100
        </text>
      </svg>

      {/* Zone labels */}
      <div className="gvi-gauge-labels">
        {zoneColors.map((color, i) => {
          const labels = ['Low', 'Normal', 'Elevated', 'Extreme'];
          return (
            <span key={i} className="gvi-zone-label" style={{ color }}>
              {labels[i]}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ── Regime donut ──────────────────────────────────────────────────────────────
function RegimeDonut({ distribution }: { distribution: Record<string, number> }) {
  const order = ['Low', 'Normal', 'Elevated', 'Extreme'];
  const colors: Record<string, string> = {
    Low: '#10b981', Normal: '#3b82f6', Elevated: '#f59e0b', Extreme: '#ef4444',
  };
  const total = Object.values(distribution).reduce((a, b) => a + b, 0) || 1;
  const data = order.filter((k) => distribution[k]).map((k) => ({
    key: k, count: distribution[k] ?? 0, color: colors[k],
  }));

  let startAngle = -Math.PI / 2;
  const cx = 50, cy = 50, r = 36, ir = 22;

  return (
    <div className="regime-donut-wrap">
      <svg viewBox="0 0 100 100" width="110" height="110">
        {data.map(({ key, count, color }) => {
          const sweep = (count / total) * 2 * Math.PI;
          const endAngle = startAngle + sweep;
          const x1 = cx + r * Math.cos(startAngle);
          const y1 = cy + r * Math.sin(startAngle);
          const x2 = cx + r * Math.cos(endAngle);
          const y2 = cy + r * Math.sin(endAngle);
          const ix1 = cx + ir * Math.cos(startAngle);
          const iy1 = cy + ir * Math.sin(startAngle);
          const ix2 = cx + ir * Math.cos(endAngle);
          const iy2 = cy + ir * Math.sin(endAngle);
          const large = sweep > Math.PI ? 1 : 0;
          const path = `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${ix2} ${iy2} A ${ir} ${ir} 0 ${large} 0 ${ix1} ${iy1} Z`;
          startAngle = endAngle;
          return <path key={key} d={path} fill={color} fillOpacity="0.85" />;
        })}
        <text x={cx} y={cy - 4} textAnchor="middle" fill="white" fontSize="9" fontWeight="600" fontFamily="Inter">
          Last
        </text>
        <text x={cx} y={cy + 7} textAnchor="middle" fill="white" fontSize="9" fontWeight="600" fontFamily="Inter">
          500d
        </text>
      </svg>
      <div className="regime-legend">
        {data.map(({ key, count, color }) => (
          <div key={key} className="regime-legend-item">
            <span className="regime-dot" style={{ background: color }} />
            <span className="regime-legend-label">{key}</span>
            <span className="regime-legend-pct" style={{ color }}>
              {((count / total) * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main volatility panel ─────────────────────────────────────────────────────
export function GoldVolatilityPanel() {
  const [data, setData]       = useState<GVISnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [lastFetch, setLastFetch] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snapshot = await fetchGVI();
      setData(snapshot);
      setLastFetch(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load GVI data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const regime = data ? (REGIMES[data.regime] ?? REGIMES['N/A']) : null;

  return (
    <div className="gvi-panel">
      {/* ── Header ── */}
      <div className="gvi-header">
        <div className="gvi-header-left">
          <div className="gvi-logo">🏅</div>
          <div>
            <h2 className="gvi-title">Gold Volatility Index (GVI)</h2>
            <p className="gvi-subtitle">Proxy VIX-style · Realized Vol · 0 – 100 scale</p>
          </div>
        </div>
        <div className="gvi-header-right">
          {lastFetch && (
            <span className="gvi-timestamp">
              Updated {lastFetch.toLocaleTimeString()}
            </span>
          )}
          <button
            className={`gvi-refresh-btn ${loading ? 'gvi-refresh-btn--loading' : ''}`}
            onClick={load}
            disabled={loading}
            title="Refresh GVI"
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            {loading ? 'Computing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* ── Loading ── */}
      {loading && !data && (
        <div className="state-screen">
          <Loader2 size={32} className="spin" style={{ color: '#C9A24B' }} />
          <p>Computing Gold Volatility Index from 3-year historical data…</p>
          <p className="state-screen__hint">This calculates realized volatility percentile in real-time.</p>
        </div>
      )}

      {/* ── Error ── */}
      {error && !loading && (
        <div className="state-screen state-screen--error">
          <AlertCircle size={32} />
          <p>{error}</p>
          <p className="state-screen__hint">Check that the backend server is running: <code>npm run dev:all</code></p>
        </div>
      )}

      {/* ── Content ── */}
      {data && !loading && regime && (
        <div className="gvi-content">
          {/* ── Top stats row ── */}
          <div className="gvi-stats-row">
            {/* Regime card */}
            <div
              className="gvi-stat-card gvi-regime-card"
              style={{ background: regime.bg, borderColor: regime.border }}
            >
              <div className="gvi-regime-icon" style={{ color: regime.color }}>
                {regime.icon}
              </div>
              <div>
                <div className="gvi-stat-label">Current Regime</div>
                <div className="gvi-stat-value" style={{ color: regime.color }}>
                  {regime.label}
                </div>
              </div>
            </div>

            {/* Price */}
            <div className="gvi-stat-card">
              <div className="gvi-stat-label">XAUUSD Price</div>
              <div className="gvi-stat-value gvi-price">${data.close.toFixed(2)}</div>
              <div className="gvi-stat-sub">as of {data.date}</div>
            </div>

            {/* Short-term vol */}
            <div className="gvi-stat-card">
              <div className="gvi-stat-label">Short Vol (10d)</div>
              <div className="gvi-stat-value gvi-vol-short">{data.volShort.toFixed(2)}%</div>
              <div className="gvi-stat-sub">Annualized realized</div>
            </div>

            {/* Long-term vol */}
            <div className="gvi-stat-card">
              <div className="gvi-stat-label">Long Vol (30d)</div>
              <div className="gvi-stat-value gvi-vol-long">{data.volLong.toFixed(2)}%</div>
              <div className="gvi-stat-sub">Annualized realized</div>
            </div>

            {/* Blended vol */}
            <div className="gvi-stat-card">
              <div className="gvi-stat-label">Blended Vol</div>
              <div className="gvi-stat-value" style={{ color: '#C9A24B' }}>{data.blendedVol.toFixed(2)}%</div>
              <div className="gvi-stat-sub">60% short · 40% long</div>
            </div>
          </div>

          {/* ── Gauge + Donut row ── */}
          <div className="gvi-gauge-row">
            {/* Gauge */}
            <div className="gvi-card gvi-gauge-card">
              <div className="gvi-card-title">GVI Gauge</div>
              <GVIGauge value={data.gvi} regime={data.regime} />
              {/* Zone legend strip */}
              <div className="gvi-zone-strip">
                {ZONE_COLORS.map((z) => (
                  <div
                    key={z.label}
                    className="gvi-zone-block"
                    style={{ background: z.color, flex: 1, opacity: 0.75 }}
                    title={`${z.label}: ${z.from}–${z.to}`}
                  >
                    <span>{z.label}</span>
                    <span style={{ opacity: 0.7 }}>{z.from}–{z.to}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Regime distribution donut */}
            <div className="gvi-card gvi-donut-card">
              <div className="gvi-card-title">Regime Distribution <span className="gvi-card-subtitle">last 500 trading days</span></div>
              <RegimeDonut distribution={data.regimeDistribution} />
              <div className="gvi-donut-note">
                Based on percentile rank vs. last 5 years of realized vol history.
              </div>
            </div>
          </div>

          {/* ── LIVE TradingView CFD Chart ── */}
          <div className="gvi-card gvi-chart-card gvi-tv-card">
            <div className="gvi-card-title">
              <Radio size={13} className="gvi-live-icon" />
              XAUUSD / Gold CFD — Live
              <span className="gvi-live-badge">LIVE</span>
              <span className="gvi-card-subtitle">OANDA:XAUUSD · 5m · TradingView</span>
            </div>
            <div className="gvi-tv-chart-wrap">
              <TradingViewChart />
            </div>
          </div>

          {/* ── GVI chart ── */}
          <div className="gvi-card gvi-chart-card">
            <div className="gvi-card-title">
              Gold Volatility Index — Historical
              <span className="gvi-card-subtitle">last 500 trading days · 0 – 100 percentile</span>
            </div>
            <div className="gvi-chart-canvas-wrap">
              <GVIChart series={data.series} currentGVI={data.gvi} />
            </div>
            <div className="gvi-chart-legend">
              {ZONE_COLORS.map((z) => (
                <span key={z.label} className="gvi-chart-legend-item">
                  <span className="gvi-dot" style={{ background: z.color }} />
                  {z.label} ({z.from}–{z.to})
                </span>
              ))}
            </div>
          </div>

          {/* ── Methodology note ── */}
          <div className="gvi-methodology">
            <div className="gvi-method-title">📐 Methodology</div>
            <div className="gvi-method-body">
              <span><strong>Realized Volatility</strong> (not implied) computed from daily log-returns of GC=F (Gold Futures).</span>
              <span><strong>Blend:</strong> 60% short-term (10d) + 40% long-term (30d) annualized vol.</span>
              <span><strong>Normalization:</strong> rolling percentile rank vs. last 5 years (~1260 trading days) → 0–100 scale.</span>
              <span><strong>Regimes:</strong> Low &lt;25 · Normal 25–50 · Elevated 50–75 · Extreme &gt;75</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
