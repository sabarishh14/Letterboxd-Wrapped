import { forwardRef } from 'react';
import { CalendarDays, Clapperboard, Flame, Hourglass, Popcorn, Star, Ticket } from 'lucide-react';
import { Face } from './StatsMore.jsx';
import { Fit, Logo, Stars } from './ui.jsx';
import { MONTHS_LONG, MONTHS_SHORT, peakIndex, plural, poster } from '../lib/format.js';

// The year on one picture, to post. Drawn at the size it's shared at (1080 pixels wide), and shown
// smaller. A post (4:5) is the whole of it in a feed, on X or Instagram, with nothing to open: the top
// five and four numbers. A story (9:16) has room for more: the busiest month, the actor, the longest
// film and the oldest.

export const SIZES = { post: { width: 1080, height: 1350 }, story: { width: 1080, height: 1920 } };

/** "Aavesham, Manjummel Boys and 4 more": as many names as fit in about a line. */
function namesOf(films, room = 58) {
  let shown = 0, used = 0;
  while (shown < films.length && (shown === 0 || used + films[shown].name.length <= room)) used += films[shown++].name.length + 2;
  const names = films.slice(0, shown).map(m => m.name), rest = films.length - shown;
  if (rest) return `${names.join(', ')} and ${rest} more`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

/**
 * A top five as the face-off left it: its films first, the winner on top, then the rest by rating.
 * places: the face-off's films, winner first (none if it wasn't played). also: the films rated as the
 * fifth that don't fit.
 */
export function withPicks(list, places) {
  // Where a film is in both, it keeps its place from the face-off and its details from the list.
  const pool = [...new Map([...places, ...list.films, ...list.also].map(m => [m.film_key, m])).values()];
  const films = pool.slice(0, 5), fifth = films[films.length - 1]?.rating;
  return { films, also: films.length === 5 ? pool.slice(5).filter(m => m.rating && m.rating === fifth) : [] };
}

/** What the cards say. places: as for withPicks. */
export function factsOf(d, year, places, username) {
  const w = d.wrapped;
  const ofYear = w.top_released.films.length > 0;
  const { films: top, also } = withPicks(ofYear ? w.top_released : w.top_all, places);
  const fifth = top[top.length - 1]?.rating;
  const all = year === 'all';
  const trips = d.theatre_stats.total_visits, fdfs = d.first_day.length;
  const filmDays = Object.keys(d.by_date).length;
  // [the number, what it is, its icon, the icon's colour]
  const numbers = [
    [d.films_logged, d.films_logged === 1 ? 'film' : 'films', Clapperboard, 'green'],
    [Math.round(d.total_hours), Math.round(d.total_hours) === 1 ? 'hour' : 'hours', Hourglass, 'blue'],
    trips > 0 && [trips, trips === 1 ? 'theatre trip' : 'theatre trips', Popcorn, 'orange'],
    fdfs > 0 && [fdfs, 'FDFS', Ticket, 'orange'],
    w.average_rating && [w.average_rating.toFixed(1), 'avg rating', Star, 'gold'],
    d.longest_streak.length > 1 && [d.longest_streak.length, 'day streak', Flame, 'orange'],
    [filmDays, filmDays === 1 ? 'day with a film' : 'days with a film', CalendarDays, 'blue'],
  ].filter(Boolean).slice(0, 4);

  const extras = [];
  const peak = peakIndex(d.by_month);
  if (peak >= 0) extras.push({ id: 'month', kicker: 'Busiest month', value: MONTHS_LONG[peak], note: plural(d.month_films[peak], 'film', 'films'), month: peak });
  const actor = d.people.leads[0]?.count > 1 ? d.people.leads[0] : null;
  if (actor) extras.push({ id: 'actor', kicker: 'Most watched actor', value: actor.name, person: actor,
    note: actor.count === actor.films ? `in ${actor.films} films` : `${actor.count} watches of ${plural(actor.films, 'film', 'films')}` });
  const { longest, oldest } = d.extremes;
  if (longest) extras.push({ id: 'longest', kicker: 'Longest film', value: longest.name, film: longest, note: `${longest.runtime} min` });
  if (oldest) extras.push({ id: 'oldest', kicker: 'Oldest film', value: oldest.name, film: oldest, note: String(oldest.release_year || '') });
  const director = w.top_directors.find(x => x.count >= 2);
  if (extras.length < 4 && director) extras.push({ id: 'director', kicker: 'Top director', value: director.name, note: plural(director.films, 'film', 'films') });

  return {
    year, all, user: username, top, also, fifth, numbers, extras: extras.slice(0, 4),
    picked: places.length > 0,
    one: all ? 'My favourite' : places.length ? `Film of ${year}` : `My #1 of ${year}`,
    topTitle: ofYear && !all ? `My top ${top.length} of ${year}` : `My top ${top.length}`,
    reel: w.reel.filter(m => m.poster_path).slice(0, 15),
    host: location.host,
  };
}

/** A poster, or the film's name on a card when there's none. */
function Pic({ film, size = 'w185', className = '' }) {
  return film.poster_path
    ? <img className={`sc-pic ${className}`} src={poster(film.poster_path, size)} alt="" />
    : <span className={`sc-pic sc-none ${className}`}>{film.name}</span>;
}

function Head({ f }) {
  return (
    <div className="sc-head">
      <div className="sc-brand">
        <Logo size={100} />
        <div>
          <span className="wordmark" aria-hidden="true">{['T', 'L', 'D', 'W'].map((c, i) => <span key={c} style={{ '--i': i }}>{c}</span>)}</span>
          <span className="sc-for">for Letterboxd</span>
        </div>
      </div>
      <div className="sc-who">
        {f.user && <b>@{f.user}</b>}
        <span>{f.all ? 'My life in film' : `${f.year} in film`}</span>
      </div>
    </div>
  );
}

function Numbers({ f }) {
  return (
    <div className="sc-nums">
      {f.numbers.map(([value, label, Icon, tint]) => {
        const shown = typeof value === 'number' ? value.toLocaleString('en-IN') : String(value);
        // A long number a size down, so it never runs into the icon beside it.
        const size = shown.length >= 6 ? 'longer' : shown.length === 5 ? 'long' : '';
        return (
          <div key={label} className={tint}>
            <div className="sc-num">
              <b className={size}>{shown}</b>
              <Icon aria-hidden="true" fill={tint === 'gold' || Icon === Flame ? 'currentColor' : 'none'} />
            </div>
            <span>{label}</span>
          </div>
        );
      })}
    </div>
  );
}

function Also({ f, room }) {
  if (!f.also.length) return null;
  return <div className="sc-also">Also <Stars rating={f.fifth} className="sc-stars" />: {namesOf(f.also, room)}</div>;
}

const Foot = ({ f }) => <div className="sc-foot"><span>Too long? Did watch.</span><b>{f.host}</b></div>;

/** The first poster, big and blurred, behind it all. */
function Glow({ f }) {
  const film = f.top[0] || f.reel[0];
  return (
    <>
      {film?.poster_path && <img className="sc-glow" src={poster(film.poster_path, 'w185')} alt="" />}
      <div className="sc-shade" />
    </>
  );
}

/** Some of the year's films, when none was rated: two rows on a post, three on a story. */
function Wall({ f, rows }) {
  return (
    <>
      <div className="sc-kicker">What I watched</div>
      <div className="sc-wall">{f.reel.slice(0, rows * 5).map(m => <Pic key={m.film_key} film={m} />)}</div>
    </>
  );
}

export const PostCard = forwardRef(function PostCard({ f, className = '' }, ref) {
  const [one, ...rest] = f.top;
  return (
    <div ref={ref} className={`sc sc-post ${className}`}>
      <Glow f={f} />
      <Head f={f} />
      {one ? (
        <div className="sc-body">
          <div className="sc-kicker">{f.topTitle}</div>
          <div className="sc-top">
            <div className="sc-one">
              <Pic film={one} size="w500" />
              <span className={`sc-badge${f.picked ? ' gold' : ''}`}>{f.one}</span>
            </div>
            <div className="sc-rest">
              {rest.map((m, i) => (
                <div key={m.film_key} className="sc-row">
                  <span className="sc-n">{i + 2}</span>
                  <Pic film={m} />
                  <div><b>{m.name}</b><Stars rating={m.rating} className="sc-stars" /></div>
                </div>
              ))}
            </div>
          </div>
          <div className="sc-name"><Fit max={52}>{one.name}</Fit><Stars rating={one.rating} className="sc-stars" /></div>
          <Also f={f} />
        </div>
      ) : <div className="sc-body"><Wall f={f} rows={2} /></div>}
      <Numbers f={f} />
      <Foot f={f} />
    </div>
  );
});

function Extra({ x }) {
  return (
    <div className="sc-extra">
      {x.month !== undefined && <MonthBars x={x} />}
      {x.person && <Face person={x.person} />}
      {x.film && <Pic film={x.film} />}
      <div>
        <span>{x.kicker}</span>
        <Fit max={36} lines={2}>{x.value}</Fit>
        <small>{x.note}</small>
      </div>
    </div>
  );
}

/** The year by month, the busiest lit. */
function MonthBars({ x }) {
  return <div className="sc-bars" aria-hidden="true">{MONTHS_SHORT.map((m, i) => <i key={m} className={i === x.month ? 'on' : ''} style={{ height: `${x.heights[i]}%` }} />)}</div>;
}

export const StoryCard = forwardRef(function StoryCard({ f, byMonth, className = '' }, ref) {
  const [one, ...rest] = f.top;
  const max = Math.max(...byMonth, 1);
  const extras = f.extras.map(x => (x.id === 'month' ? { ...x, heights: byMonth.map(n => Math.max(6, (n / max) * 100)) } : x));
  return (
    <div ref={ref} className={`sc sc-story ${className}`}>
      <Glow f={f} />
      <Head f={f} />
      {one ? (
        <div className="sc-body">
          <div className="sc-hero">
            <Pic film={one} size="w500" />
            <div>
              <span className={`sc-badge${f.picked ? ' gold' : ''}`}>{f.one}</span>
              <Fit max={60} lines={3}>{one.name}</Fit>
              <Stars rating={one.rating} className="sc-stars" />
            </div>
          </div>
          {rest.length > 0 && (
            <>
              <div className="sc-kicker">{f.topTitle}</div>
              <div className="sc-four">
                {rest.map((m, i) => (
                  <div key={m.film_key}><Pic film={m} size="w342" /><span className="sc-rank">{i + 2}</span><b>{m.name}</b></div>
                ))}
              </div>
            </>
          )}
          <Also f={f} room={40} />
        </div>
      ) : <div className="sc-body"><Wall f={f} rows={3} /></div>}
      <Numbers f={f} />
      {extras.length > 0 && <div className="sc-extras">{extras.map(x => <Extra key={x.id} x={x} />)}</div>}
      <Foot f={f} />
    </div>
  );
});
