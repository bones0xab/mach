import { useCalendarStore } from '../store/calendarStore';
import { EventRow } from './EventRow';
import { groupByDay, formatEventDay } from '../utils/calendarUtils';
import { fetchBatchSentiment } from '../services/sentimentApi';
import { Loader2, AlertCircle, CalendarX, BrainCircuit } from 'lucide-react';

export function EventTable() {
  const { filteredEvents, isLoading, error, setSentiment, setLoadingAI, setAIError } =
    useCalendarStore();
  const events = filteredEvents();

  if (isLoading) {
    return (
      <div className="state-screen">
        <Loader2 size={36} className="spin text-violet-400" />
        <p>Fetching economic calendar…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="state-screen state-screen--error">
        <AlertCircle size={36} />
        <p>{error}</p>
        <p className="state-screen__hint">
          Note: The free ForexFactory JSON mirror (`faireconomy.media`) only provides real-time data for the current week.
        </p>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="state-screen">
        <CalendarX size={36} className="text-slate-500" />
        <p>No events match your filters.</p>
      </div>
    );
  }

  const byDay = groupByDay(events);
  const days = Object.keys(byDay).sort();

  const handleAnalyzeAll = async (dayEvents: typeof events) => {
    const unanalyzed = dayEvents.filter((e) => !e.sentimentResult && !e.isLoadingAI);
    if (unanalyzed.length === 0) return;

    unanalyzed.forEach((e) => setLoadingAI(e.id, true));

    try {
      const results = await fetchBatchSentiment(unanalyzed);
      for (const [id, result] of Object.entries(results)) {
        if ('error' in result) {
          setAIError(id, (result as { error: string }).error);
        } else {
          setSentiment(id, result as Parameters<typeof setSentiment>[1]);
        }
      }
    } catch (err) {
      unanalyzed.forEach((e) =>
        setAIError(e.id, err instanceof Error ? err.message : 'Batch analysis failed')
      );
    }
  };

  return (
    <div className="event-table">
      {/* Column headers */}
      <div className="event-table__headers">
        <div className="th th--time">Time</div>
        <div className="th th--currency">CCY</div>
        <div className="th th--impact">Impact</div>
        <div className="th th--title">Event</div>
        <div className="th th--values">Forecast / Prev / Actual</div>
        <div className="th th--sentiment">Sentiment</div>
        <div className="th th--actions">AI</div>
      </div>

      {/* Events grouped by day */}
      {days.map((day) => {
        const dayEvents = byDay[day];
        const unanalyzedCount = dayEvents.filter(
          (e) => !e.sentimentResult && !e.isLoadingAI
        ).length;

        return (
          <div key={day} className="day-group">
            <div className="day-header">
              <span className="day-header__label">{formatEventDay(dayEvents[0].date)}</span>
              <span className="day-header__count">{dayEvents.length} events</span>
              {unanalyzedCount > 0 && (
                <button
                  className="btn-analyze-all"
                  onClick={() => handleAnalyzeAll(dayEvents)}
                  title={`Analyze all ${unanalyzedCount} unanalyzed events for this day`}
                >
                  <BrainCircuit size={13} />
                  Analyze all ({unanalyzedCount})
                </button>
              )}
            </div>
            {dayEvents.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
          </div>
        );
      })}
    </div>
  );
}
