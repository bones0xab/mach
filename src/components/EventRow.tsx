import type { CalendarEvent } from '../types/calendar';
import { formatEventTime, isGoldRelevant } from '../utils/calendarUtils';
import { SentimentBadge } from './SentimentBadge';
import { ImpactBadge } from './ImpactBadge';
import { AIPanel } from './AIPanel';
import { useState } from 'react';
import { fetchSentiment } from '../services/sentimentApi';
import { useCalendarStore } from '../store/calendarStore';
import { Sparkles, ChevronDown, ChevronUp } from 'lucide-react';

interface Props {
  event: CalendarEvent;
}

export function EventRow({ event }: Props) {
  const [expanded, setExpanded] = useState(false);
  const { setSentiment, setLoadingAI, setAIError } = useCalendarStore();

  const hasActual = event.actual && event.actual.trim() !== '';
  const goldFlag = isGoldRelevant(event.title);

  const handleAnalyze = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (event.isLoadingAI) return;
    setLoadingAI(event.id, true);
    setExpanded(true);
    try {
      const result = await fetchSentiment(event);
      setSentiment(event.id, result);
    } catch (err) {
      setAIError(event.id, err instanceof Error ? err.message : 'Analysis failed');
    }
  };

  return (
    <div className="event-row-wrapper">
      {/* Main row */}
      <div
        className={`event-row ${expanded ? 'event-row--expanded' : ''}`}
        onClick={() => setExpanded((v) => !v)}
      >
        {/* Time */}
        <div className="event-cell event-cell--time">
          <span className="event-time">{formatEventTime(event.date)}</span>
        </div>

        {/* Currency */}
        <div className="event-cell event-cell--currency">
          <span className="currency-tag">{event.country}</span>
        </div>

        {/* Impact */}
        <div className="event-cell">
          <ImpactBadge impact={event.impact} />
        </div>

        {/* Event name */}
        <div className="event-cell event-cell--title">
          <span className="event-title">{event.title}</span>
          {goldFlag && (
            <span className="gold-flag" title="Gold-relevant event">
              ✦ XAUUSD
            </span>
          )}
        </div>

        {/* Forecast / Previous / Actual */}
        <div className="event-cell event-cell--values">
          <div className="data-trio">
            <div className="data-item">
              <span className="data-label">Forecast</span>
              <span className="data-value">{event.forecast || '–'}</span>
            </div>
            <div className="data-item">
              <span className="data-label">Previous</span>
              <span className="data-value">{event.previous || '–'}</span>
            </div>
            <div className="data-item">
              <span className="data-label">Actual</span>
              <span
                className={`data-value data-value--actual ${hasActual ? 'data-value--released' : 'data-value--pending'}`}
              >
                {event.actual || '–'}
              </span>
            </div>
          </div>
        </div>

        {/* Sentiment badge */}
        <div className="event-cell event-cell--sentiment">
          {event.sentimentResult ? (
            <SentimentBadge sentiment={event.sentimentResult.sentiment} />
          ) : (
            <span className="sentiment-empty">—</span>
          )}
        </div>

        {/* AI button */}
        <div className="event-cell event-cell--actions">
          <button
            className={`btn-analyze ${event.isLoadingAI ? 'btn-analyze--loading' : ''}`}
            onClick={handleAnalyze}
            title="Run AI sentiment analysis"
            disabled={event.isLoadingAI}
          >
            <Sparkles size={14} />
            <span>{event.isLoadingAI ? 'Analyzing…' : 'Analyze'}</span>
          </button>
          <button className="btn-chevron" onClick={(e) => { e.stopPropagation(); setExpanded(v => !v); }}>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* Expanded AI panel */}
      {expanded && (
        <div className="ai-panel-container">
          <AIPanel event={event} />
        </div>
      )}
    </div>
  );
}
