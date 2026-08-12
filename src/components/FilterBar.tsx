import { useCalendarStore } from '../store/calendarStore';
import type { ImpactFilter } from '../types/calendar';
import { RefreshCw, Clock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'CNY'];
const IMPACTS: ImpactFilter[] = ['All', 'High', 'Medium', 'Low'];
const WEEKS = [
  { value: 'lastweek', label: 'Last Week' },
  { value: 'thisweek', label: 'This Week' },
  { value: 'nextweek', label: 'Next Week' },
] as const;

export function FilterBar() {
  const { filters, toggleCurrency, setFilter, fetchCalendar, isLoading, lastFetched } =
    useCalendarStore();

  return (
    <div className="filter-bar">
      {/* Week selector */}
      <div className="filter-group">
        <span className="filter-label">Week</span>
        <div className="filter-pills">
          {WEEKS.map((w) => (
            <button
              key={w.value}
              className={`pill ${filters.week === w.value ? 'pill--active' : ''}`}
              onClick={() => {
                setFilter('week', w.value);
                fetchCalendar(w.value);
              }}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {/* Currency filter */}
      <div className="filter-group">
        <span className="filter-label">Currency</span>
        <div className="filter-pills">
          {CURRENCIES.map((c) => (
            <button
              key={c}
              className={`pill ${filters.currencies.includes(c) ? 'pill--active' : ''}`}
              onClick={() => toggleCurrency(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Impact filter */}
      <div className="filter-group">
        <span className="filter-label">Impact</span>
        <div className="filter-pills">
          {IMPACTS.map((imp) => (
            <button
              key={imp}
              className={`pill pill--impact-${imp.toLowerCase()} ${filters.impact === imp ? 'pill--active' : ''}`}
              onClick={() => setFilter('impact', imp)}
            >
              {imp}
            </button>
          ))}
        </div>
      </div>

      {/* Refresh */}
      <div className="filter-group filter-group--right">
        {lastFetched && (
          <span className="last-fetched">
            <Clock size={12} />
            {formatDistanceToNow(lastFetched, { addSuffix: true })}
          </span>
        )}
        <button
          className={`btn-refresh ${isLoading ? 'btn-refresh--spinning' : ''}`}
          onClick={() => fetchCalendar()}
          disabled={isLoading}
          title="Refresh calendar data"
        >
          <RefreshCw size={15} className={isLoading ? 'spin' : ''} />
          Refresh
        </button>
      </div>
    </div>
  );
}
