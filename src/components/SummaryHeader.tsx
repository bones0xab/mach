import { useCalendarStore } from '../store/calendarStore';
import { computeDaySummary } from '../utils/calendarUtils';
import { TrendingUp, TrendingDown, Minus, BarChart2, Zap } from 'lucide-react';
import type { SentimentLabel } from '../types/calendar';

const BiasIcon = ({ bias }: { bias: SentimentLabel }) => {
  if (bias === 'positive') return <TrendingUp size={18} className="text-emerald-400" />;
  if (bias === 'negative') return <TrendingDown size={18} className="text-red-400" />;
  return <Minus size={18} className="text-slate-400" />;
};

const BIAS_LABEL: Record<SentimentLabel, string> = {
  positive: 'Bullish USD',
  neutral:  'Neutral',
  negative: 'Bearish USD',
};

const BIAS_CLASS: Record<SentimentLabel, string> = {
  positive: 'summary-bias--bullish',
  neutral:  'summary-bias--neutral',
  negative: 'summary-bias--bearish',
};

export function SummaryHeader() {
  const { filteredEvents } = useCalendarStore();
  const events = filteredEvents();
  const analyzed = events.filter((e) => e.sentimentResult);

  if (analyzed.length === 0) {
    return (
      <div className="summary-header summary-header--empty">
        <BarChart2 size={16} />
        <span>Run AI analysis on events to see aggregate sentiment summary.</span>
      </div>
    );
  }

  const summary = computeDaySummary(analyzed);

  return (
    <div className={`summary-header ${BIAS_CLASS[summary.netBias]}`}>
      <div className="summary-main">
        <BiasIcon bias={summary.netBias} />
        <div>
          <div className="summary-bias-label">{BIAS_LABEL[summary.netBias]}</div>
          <div className="summary-counts">
            <span className="count count--pos">↑ {summary.posCount} bullish</span>
            <span className="count count--neu">→ {summary.neutCount} neutral</span>
            <span className="count count--neg">↓ {summary.negCount} bearish</span>
          </div>
        </div>
      </div>

      {summary.highImpactMisses > 0 && (
        <div className="summary-misses">
          <Zap size={13} />
          {summary.highImpactMisses} high-impact miss{summary.highImpactMisses > 1 ? 'es' : ''}
        </div>
      )}

      <div className="summary-meta">
        {analyzed.length}/{events.length} events analyzed
      </div>
    </div>
  );
}
