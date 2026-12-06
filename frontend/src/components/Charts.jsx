import { useState } from 'react';
import { MONTHS_LONG, MONTHS_SHORT, WEEKDAYS_LONG, peakIndex, plural, starsLabel, weekLabel } from '../lib/format.js';

// Charts from DailyTrack's StatsCharts.jsx: every bar opens Films on exactly what it counted.

const RATING_KEYS = ['0.5', '1.0', '1.5', '2.0', '2.5', '3.0', '3.5', '4.0', '4.5', '5.0'];
const DAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const growStyle = (index, step) => ({ '--grow-delay': `${index * step}ms` });

/** All 52 weeks. Hovering a week names its dates; clicking opens Films on that week. */
export function WeekChart({ byWeek, year, onOpenWeek }) {
  const [hovered, setHovered] = useState(null);
  const weeks = (byWeek || []).slice(0, 52);
  const max = Math.max(...weeks, 1);
  const peak = peakIndex(weeks);
  const shownWeek = hovered ?? (peak >= 0 ? peak : null);
  return (
    <>
      <div className="stats-section-header">
        <span className="stats-section-title">📈 By Week</span>
        {shownWeek != null && (
          <span className={`stats-section-hint keep ${hovered != null ? 'is-live' : ''}`}>
            {hovered == null && 'Busiest: '}{weekLabel(year, shownWeek + 1)} · {plural(weeks[shownWeek], 'film', 'films')}
          </span>
        )}
      </div>
      <div className="stats-week-chart">
        <div className="stats-week-bars" onMouseLeave={() => setHovered(null)}>
          {weeks.map((count, i) => {
            const clickable = onOpenWeek && count > 0;
            return (
              <div
                key={i}
                className={`stats-week-bar stats-grow ${i === peak ? 'is-peak' : ''} ${clickable ? 'is-clickable' : ''}`}
                style={{ height: count > 0 ? `${Math.max(4, (count / max) * 100)}%` : '0', ...growStyle(i, 8) }}
                data-count={`${weekLabel(year, i + 1)} · ${plural(count, 'film', 'films')}`}
                onMouseEnter={() => setHovered(i)}
                onClick={() => clickable && onOpenWeek(i + 1)}
              />
            );
          })}
        </div>
        <div className="stats-week-labels"><span>Jan</span><span>Apr</span><span>Jul</span><span>Oct</span><span>Dec</span></div>
      </div>
    </>
  );
}

/** Vertical bars with a label under each: months, years, languages. */
export function BarChart({ items, onOpen, scroll = false, growStep = 30, minWidth }) {
  const max = Math.max(...items.map(i => i.count), 1);
  const peak = peakIndex(items.map(i => i.count));
  return (
    <div className="stats-month-chart">
      <div className="stats-month-bars" style={scroll ? { overflowX: 'auto', paddingBottom: '8px' } : undefined}>
        {items.map((item, i) => {
          const clickable = onOpen && item.count > 0 && item.clickable !== false;
          return (
            <div
              key={item.key}
              className={`stats-month-bar-wrap ${clickable ? 'is-clickable' : ''}`}
              style={minWidth ? { minWidth, flex: items.length > 12 ? '0 0 auto' : '1', opacity: item.clickable === false ? 0.6 : 1 } : undefined}
              onClick={() => clickable && onOpen(item)}
              title={item.title}
            >
              <div className="stats-month-count">{item.count > 0 ? item.count : ''}</div>
              <div
                className={`stats-month-bar stats-grow ${i === peak ? 'is-peak' : ''}`}
                style={{ height: item.count > 0 ? `${Math.max(6, (item.count / max) * 100)}%` : '4px', ...growStyle(i, growStep) }}
                data-count={`${item.label}: ${plural(item.count, 'film', 'films')}`}
              />
              <span className="stats-month-label">{item.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const monthItems = (byMonth) => (byMonth || []).map((count, i) => ({
  key: i, label: MONTHS_SHORT[i], count, month: i + 1, title: count ? `See films watched in ${MONTHS_LONG[i]}` : undefined,
}));

/** Monday to Sunday. */
export function DayChart({ byDay, onOpenDay }) {
  const days = byDay || [];
  const max = Math.max(...days, 1);
  const peak = peakIndex(days);
  return (
    <div>
      <div className="stats-section-header">
        <span className="stats-section-title">📅 By Day</span>
        {peak >= 0 && <span className="stats-section-hint">Busiest: {WEEKDAYS_LONG[peak]}</span>}
      </div>
      <div className="stats-day-chart">
        {days.map((count, i) => {
          const clickable = onOpenDay && count > 0;
          return (
            <div key={i} className={`stats-day-bar-wrap ${clickable ? 'is-clickable' : ''}`} onClick={() => clickable && onOpenDay(i)}
                 title={clickable ? `See what you watched on ${WEEKDAYS_LONG[i]}s` : undefined}>
              <div className={`stats-day-bar stats-grow ${i >= 5 ? 'weekend' : ''} ${i === peak ? 'is-peak' : ''}`}
                   style={{ height: count > 0 ? `${Math.max(4, (count / max) * 80)}px` : '4px', ...growStyle(i, 40) }}
                   data-count={`${WEEKDAYS_LONG[i]}: ${plural(count, 'film', 'films')}`} />
              <span className="stats-day-label">{DAY_INITIALS[i]}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The half-star histogram. */
export function RatingChart({ distribution, onOpenRating }) {
  const values = RATING_KEYS.map(k => distribution?.[k] || 0);
  const max = Math.max(...values, 1);
  const total = values.reduce((a, b) => a + b, 0);
  const average = total > 0 ? values.reduce((sum, n, i) => sum + n * (i + 1) * 0.5, 0) / total : null;
  return (
    <div>
      <div className="stats-section-header">
        <span className="stats-section-title">⭐ Ratings</span>
        {average != null && <span className="stats-section-hint">★ {average.toFixed(1)} avg · {plural(total, 'rating', 'ratings')}</span>}
      </div>
      <div className="stats-rating-chart">
        {RATING_KEYS.map((k, i) => {
          const clickable = onOpenRating && values[i] > 0;
          return (
            <div key={k} className={`stats-rating-bar-wrap ${clickable ? 'is-clickable' : ''}`} onClick={() => clickable && onOpenRating(Number(k))}
                 title={clickable ? `See what you rated ${starsLabel(k)}` : undefined}>
              <div className="stats-rating-bar stats-grow" style={{ height: values[i] > 0 ? `${Math.max(4, (values[i] / max) * 80)}px` : '4px', ...growStyle(i, 30) }}
                   data-count={`${starsLabel(k)} · ${values[i]}`} />
              <span className="stats-rating-label">{k.replace('.0', '').replace('.5', '½')}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** All time: theatre trips each year, as popcorn buckets filled to the count. From DailyTrack. */
export function TheatreYears({ visits }) {
  const byYear = {};
  (visits || []).forEach(v => { if (v.year) byYear[v.year] = (byYear[v.year] || 0) + 1; });
  const years = Object.keys(byYear).map(Number);
  if (years.length < 2) return null;
  const first = Math.min(...years), last = Math.max(...years);
  const rows = Array.from({ length: last - first + 1 }, (_, i) => ({ year: first + i, count: byYear[first + i] || 0 }));
  const max = Math.max(...rows.map(r => r.count));
  const best = rows.find(r => r.count === max);
  return (
    <>
      <div className="stats-section-header">
        <span className="stats-section-title">🎟️ Theatre Trips by Year</span>
        <span className="stats-section-hint">Best: {best.year} · {best.count} trips</span>
      </div>
      <div className="popcorn-chart">
        {rows.map((r, i) => (
          <div key={r.year} className="popcorn-col" title={`${r.year}: ${r.count} theatre ${r.count === 1 ? 'trip' : 'trips'}`}>
            <div className="popcorn-slot">
              {r.count > 0 && (
                <div className="popcorn-bucket-wrap" style={{ height: `${Math.max(14, (r.count / max) * 100)}%`, '--grow-delay': `${i * 60}ms` }}>
                  <span className="popcorn-bucket" />
                  <span className="popcorn-top" />
                  <span className="popcorn-count">{r.count === max ? `🍿 ${r.count}` : r.count}</span>
                </div>
              )}
            </div>
            <div className="popcorn-year">{r.year}</div>
          </div>
        ))}
      </div>
    </>
  );
}
