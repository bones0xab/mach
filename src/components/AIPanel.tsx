import type { CalendarEvent } from '../types/calendar';
import { SentimentBadge } from './SentimentBadge';
import { Loader2, AlertCircle, Sparkles } from 'lucide-react';

interface Props {
  event: CalendarEvent;
}

const RELEVANCE_COLOR = {
  high:   'text-amber-400',
  medium: 'text-slate-300',
  low:    'text-slate-500',
};

export function AIPanel({ event }: Props) {
  if (event.isLoadingAI) {
    return (
      <div className="ai-panel ai-panel--loading">
        <Loader2 size={20} className="ai-spinner" />
        <span>Running AI sentiment analysis…</span>
      </div>
    );
  }

  if (event.aiError) {
    return (
      <div className="ai-panel ai-panel--error">
        <AlertCircle size={16} />
        <div>
          <strong>Analysis failed:</strong> {event.aiError}
          <p className="ai-error-hint">
            Make sure your <code>OPENAI_API_KEY</code> is set in <code>.env</code> and the
            backend server is running (<code>npm run server</code>).
          </p>
        </div>
      </div>
    );
  }

  if (!event.sentimentResult) {
    return (
      <div className="ai-panel ai-panel--empty">
        <Sparkles size={16} />
        <span>Click <strong>Analyze</strong> to generate AI sentiment for this event.</span>
      </div>
    );
  }

  const r = event.sentimentResult;

  return (
    <div className="ai-panel">
      {/* Header row */}
      <div className="ai-panel__header">
        <div className="ai-panel__sentiment-main">
          <span className="ai-panel__label">USD Sentiment</span>
          <SentimentBadge sentiment={r.sentiment} size="lg" />
        </div>
        <div className="ai-panel__summary">{r.summary}</div>
      </div>

      {/* Explanation */}
      <p className="ai-panel__explanation">{r.explanation}</p>

      {/* Asset grid */}
      <div className="ai-panel__assets">
        <div className="asset-card">
          <div className="asset-card__header">
            <span className="asset-card__name">⚡ XAUUSD (Gold)</span>
            <span className={`asset-card__relevance ${RELEVANCE_COLOR[r.goldRelevance]}`}>
              {r.goldRelevance} relevance
            </span>
          </div>
          <SentimentBadge sentiment={r.goldBias} size="md" />
        </div>

        <div className="asset-card">
          <div className="asset-card__header">
            <span className="asset-card__name">📈 US100 (Nasdaq)</span>
            <span className={`asset-card__relevance ${RELEVANCE_COLOR[r.us100Relevance]}`}>
              {r.us100Relevance} relevance
            </span>
          </div>
          <SentimentBadge sentiment={r.us100Bias} size="md" />
        </div>
      </div>
    </div>
  );
}
