import { useState } from 'react';
import { MONTHS_LONG, MONTHS_SHORT, dayLabel, isoDay, plural, poster } from '../lib/format.js';

// The stats page's own sections, on top of DailyTrack's. Whatever shows a count opens Films on it.

/** "12 films ahead of this time last year", and the same few numbers side by side. */
export function Compare({ compare: c }) {
  const gap = c.now.films - c.then.films;
  const many = plural(Math.abs(gap), 'film', 'films');
  const then = c.soFar ? 'this time last year' : String(c.before);
  const headline = !gap ? `Level with ${then}` : c.soFar ? `${many} ${gap > 0 ? 'ahead of' : 'behind'} ${then}` : `${plural(Math.abs(gap), gap > 0 ? 'more film' : 'fewer film', gap > 0 ? 'more films' : 'fewer films')} than ${then}`;
  const rows = [['Films', 'films'], ['Hours', 'hours'], ['Theatre visits', 'visits'], ['Average rating', 'rating']]
    .filter(([, key]) => c.now[key] && c.then[key]);
  return (
    <>
      <div className="stats-section-header">
        <span className="stats-section-title">🆚 Compared with {c.before}</span>
      </div>
      <div className="compare">
        <div className="compare-headline">{headline}{c.soFar && <small>You finished {c.before} on {plural(c.whole, 'film', 'films')}.</small>}</div>
        <div className="compare-rows">
          {rows.map(([label, key]) => {
            const change = Math.round((c.now[key] - c.then[key]) * 10) / 10;
            const show = (n) => (key === 'rating' ? n.toFixed(1) : n.toLocaleString('en-IN'));
            return (
              <div key={key}>
                <span>{label}</span>
                <b>{show(c.now[key])}</b>
                <small>{change ? `${change > 0 ? '▲' : '▼'} ${show(Math.abs(change))}` : 'Same'} · {show(c.then[key])} {c.soFar ? `by ${dayLabel(c.until)}` : `in ${c.before}`}</small>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

export function Face({ person, size = 'w185' }) {
  const src = poster(person.photo, size);
  return src ? <img className="face" src={src} alt="" loading="lazy" /> : <span className="face" aria-hidden="true">{person.name.split(' ').map(w => w[0]).slice(0, 2).join('')}</span>;
}

/** Who you watched, and heard, the most, rewatches included. Once isn't a pattern, so it takes two. */
const TABS = { leads: 'Actors', directors: 'Directors', composers: 'Composers' };

export function People({ people, onOpen }) {
  const groups = [['leads', 'Most watched actors'], ['directors', 'Most watched directors'], ['composers', 'Most heard composers']]
    .map(([job, title]) => [job, title, people[job].filter(p => p.count > 1).slice(0, 5)]).filter(([, , list]) => list.length);
  // A phone shows one list at a time, picked by tabs; a wider screen all three side by side.
  const [tab, setTab] = useState(null);
  if (!groups.length) return null;
  const on = groups.some(([job]) => job === tab) ? tab : groups[0][0];
  return (
    <>
      <div className="stats-section-header">
        <span className="stats-section-title">🎬 Your People</span><span className="stats-section-hint">Actors in lead roles</span>
        {groups.length > 1 && (
          <div className="stats-section-toggles people-tabs">
            {groups.map(([job]) => <button key={job} className={`stats-toggle-btn ${job === on ? 'active' : ''}`} aria-pressed={job === on} onClick={() => setTab(job)}>{TABS[job]}</button>)}
          </div>
        )}
      </div>
      <div className="people">
        {groups.map(([job, title, list]) => (
          <div key={job} className={`people-group${job === on ? ' on' : ''}`}>
            <h3>{title}</h3>
            {list.map(p => (
              <button key={p.name} onClick={() => onOpen({ job, name: p.name })} title={`See the films with ${p.name}`}>
                <Face person={p} /><span>{p.name}</span><b>{p.count} watches{p.films !== p.count && <small>{plural(p.films, 'film', 'films')}</small>}</b>
              </button>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

const firstOf = (year, month) => (new Date(year, month, 1).getDay() + 6) % 7;      // Monday first
const daysIn = (year, month) => new Date(year, month + 1, 0).getDate();

/** How many days had one film, two, three…, and how many a theatre trip, each a button. */
function DayKinds({ byDate, trips, active, onPick }) {
  const perDay = {};
  for (const titles of Object.values(byDate)) perDay[titles.length] = (perDay[titles.length] || 0) + 1;
  const kinds = Object.entries(perDay).map(([n, count]) => [Number(n), count, `${n}-film ${count === 1 ? 'day' : 'days'}`]);
  if (trips.size) kinds.push(['theatre', trips.size, `theatre ${trips.size === 1 ? 'day' : 'days'}`]);
  return (
    <div className="calendar-key">
      {kinds.map(([kind, count, label]) => (
        <button key={kind} className={active === kind ? 'active' : ''} aria-pressed={active === undefined ? undefined : active === kind} onClick={() => onPick(kind)}>
          <i className={kind === 'theatre' ? 'theatre' : `films-${Math.min(3, kind)}`} /><b>{count.toLocaleString('en-IN')}</b> {label}
        </button>
      ))}
    </div>
  );
}

const DaysTotal = ({ films, watches }) => watches > films && (
  <p className="calendar-note">The days add up to {watches.toLocaleString('en-IN')}: {plural(films, 'film', 'films')}, plus {plural(watches - films, 'repeat watch', 'repeat watches')}.</p>
);

/** All time has too many days for a calendar: just how many of each kind. Each opens Films on those days. */
export function FilmDays({ films, watches, byDate, theatreDays, onFilter }) {
  return (
    <>
      <div className="stats-section-header">
        <span className="stats-section-title">🗓️ Film Days</span>
        <span className="stats-section-hint keep">{plural(films, 'film', 'films')} · {plural(Object.keys(byDate).length, 'day', 'days')}</span>
      </div>
      <div className="calendar film-days">
        <DayKinds byDate={byDate} trips={new Set(theatreDays)} onPick={kind => onFilter(kind === 'theatre' ? { theatre: true } : { perDay: kind })} />
        <DaysTotal films={films} watches={watches} />
      </div>
    </>
  );
}

/** Every day of a year, a month at a time: the more films, the stronger the colour. Popcorn for a theatre trip.
 *  Under it, how many days had one film, two, three…: tapping one shows which days they were. */
export function Calendar({ year, films, watches, byDate, theatreDays, today, onOpenDay }) {
  const [over, setOver] = useState(null);
  const y = Number(year);
  const [only, setOnly] = useState(null);      // a number of films, or 'theatre'
  const days = Object.keys(byDate).length;
  const trips = new Set(theatreDays);
  const visits = (iso) => theatreDays.filter(day => day === iso).length;
  const picked = (iso) => only == null || (only === 'theatre' ? trips.has(iso) : byDate[iso].length === only);
  const says = (iso) => `${visits(iso) ? `${'🍿'.repeat(visits(iso))} ` : ''}${dayLabel(iso)} · ${byDate[iso].length > 2 ? `${byDate[iso].slice(0, 2).join(', ')} and ${byDate[iso].length - 2} more` : byDate[iso].join(', ')}`;
  return (
    <>
      <div className="stats-section-header">
        <span className="stats-section-title">🗓️ Calendar</span>
        <span className={`stats-section-hint keep ${over ? 'is-live' : ''}`}>{over ? says(over) : `${plural(films, 'film', 'films')} · ${plural(days, 'day', 'days')}`}</span>
      </div>
      <div className="calendar" onMouseLeave={() => setOver(null)}>
        <div className="calendar-months">
          {MONTHS_SHORT.map((name, m) => (
            <div key={name} role="group" aria-label={MONTHS_LONG[m]}>
              <span>{name}</span>
              <div className="calendar-days">
                {Array.from({ length: daysIn(y, m) }, (_, i) => {
                  const iso = isoDay(new Date(y, m, i + 1));
                  const place = i === 0 ? { gridColumnStart: firstOf(y, m) + 1 } : undefined;
                  if (!byDate[iso]) return <i key={iso} style={place} className={iso > today ? 'later' : ''} />;
                  return <button key={iso} style={place} data-visits={visits(iso)} className={`films-${Math.min(3, byDate[iso].length)} ${trips.has(iso) ? 'theatre' : ''} ${visits(iso) > 1 ? 'twice' : ''} ${picked(iso) ? '' : 'faded'}`} aria-label={`${says(iso)}${visits(iso) ? `, ${visits(iso) > 1 ? `${visits(iso)} ` : ''}in a theatre` : ''}`}
                    onMouseEnter={() => setOver(iso)} onFocus={() => setOver(iso)} onBlur={() => setOver(null)} onClick={() => onOpenDay(iso)} />;
                })}
              </div>
            </div>
          ))}
        </div>
        <DayKinds byDate={byDate} trips={trips} active={only} onPick={kind => setOnly(only === kind ? null : kind)} />
        <DaysTotal films={films} watches={watches} />
      </div>
    </>
  );
}

const nth = (n) => `${n.toLocaleString('en-IN')}${{ one: 'st', two: 'nd', few: 'rd', other: 'th' }[new Intl.PluralRules('en', { type: 'ordinal' }).select(n)]}`;

/** Your 100th film, and how far off the next mark is. */
export function Milestones({ list, next, year, onOpen }) {
  return (
    <>
      <div className="stats-section-header">
        <span className="stats-section-title">🏁 Milestones</span>
        {next && <span className="stats-section-hint keep">{plural(next.left, 'film', 'films')} to your {nth(next.n)}</span>}
      </div>
      <div className="milestones">
        {list.map(m => (
          <button key={m.n} onClick={() => onOpen(m.movie_id)}>
            {m.poster_path ? <img src={poster(m.poster_path, 'w92')} alt="" loading="lazy" /> : <i />}
            <span><small>{m.n === 1 ? 'First' : nth(m.n)} film{year === 'all' ? '' : ` of ${year}`}</small><b>{m.name}</b><small>{dayLabel(m.date)}</small></span>
          </button>
        ))}
      </div>
    </>
  );
}
