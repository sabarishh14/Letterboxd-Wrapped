import { useLayoutEffect, useRef, useState } from 'react';
import { Poster } from './ui.jsx';
import { MONTHS_LONG, MONTHS_SHORT, nativeLanguage, peakIndex, plural } from '../lib/format.js';
import { countryLabel } from '../lib/region.js';

// What a film is (its language, country and decade) and the months, as pictures instead of bars.
// Every one opens Films on exactly what it counted.

const Title = ({ children, hint }) => (
  <div className="stats-section-header"><span className="stats-section-title">{children}</span>{hint && <span className="stats-section-hint">{hint}</span>}</div>
);

/** Blocks as big as their counts, filling a box: halved by weight along the longer side, over and over. */
function Blocks({ items, width, height, children }) {
  if (items.length === 1) return children(items[0]);
  const total = items.reduce((s, x) => s + x.count, 0);
  let cut = 1, first = items[0].count;
  while (cut < items.length - 1 && first + items[cut].count / 2 < total / 2) first += items[cut++].count;
  const share = first / total, wide = width > height * 1.3;                  // names need width more than height
  return (
    <div className="blocks" style={{ flexDirection: wide ? 'row' : 'column' }}>
      {[[items.slice(0, cut), share], [items.slice(cut), 1 - share]].map(([part, size], i) => (
        <div key={i} style={{ flex: `${size} 1 0` }}><Blocks items={part} width={wide ? width * size : width} height={wide ? height : height * size}>{children}</Blocks></div>
      ))}
    </div>
  );
}

const ROOM = 12000;      // square pixels a block needs for its name; a smaller language goes underneath

export function Languages({ languages, onOpen }) {
  const box = useRef(null);
  const [width, setWidth] = useState(0);
  const height = width < 560 ? 330 : 270;
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const total = languages.reduce((s, l) => s + l.count, 0);
  const named = languages.filter(l => l.code !== 'unknown');
  const big = named.filter(l => (l.count / total) * width * height >= ROOM);
  const blocks = big.length ? big : named.slice(0, 1);
  const rest = languages.filter(l => !blocks.includes(l));
  return (
    <>
      <Title hint={plural(named.length, 'language', 'languages')}>🌐 Films by Language</Title>
      <div ref={box} className="lang-box" style={{ height: blocks.length > 1 ? height : 130 }}>
        {width > 0 && blocks.length > 0 && (
          <Blocks items={blocks} width={width} height={height}>
            {l => {
              const native = nativeLanguage(l.code);
              return (
                <button className="lang-block" style={{ '--shade': 0.14 + 0.34 * (l.count / blocks[0].count) }} onClick={() => onOpen(l.code)} title={`See ${l.language} films`}>
                  <b>{native}</b>
                  <span>{native !== l.language && <>{l.language} </>}<strong>{l.count.toLocaleString('en-IN')}</strong></span>
                </button>
              );
            }}
          </Blocks>
        )}
      </div>
      {rest.length > 0 && (
        <div className="lang-rest">
          {rest.map(l => <button key={l.code} onClick={() => onOpen(l.code)}>{l.language} <b>{l.count}</b></button>)}
        </div>
      )}
    </>
  );
}

const NOT_WIDE = ['CH', 'VA', 'NP'];        // flags that would lose a part if they filled the box

/** A country's flag, or its letters for one that's gone (the Soviet Union has films, but no flag here). */
function Flag({ code }) {
  const [missing, setMissing] = useState(false);
  return <span className="flag">{missing ? code : <img className={NOT_WIDE.includes(code) ? 'whole' : ''} src={`/flags/${code.toLowerCase()}.png`} alt="" loading="lazy" onError={() => setMissing(true)} />}</span>;
}

const FLAGS = 12;

export function Countries({ countries, onOpen }) {
  const [all, setAll] = useState(false);
  const shown = all ? countries : countries.slice(0, FLAGS);
  return (
    <>
      <Title hint={plural(countries.length, 'country', 'countries')}>🌍 Films by Country</Title>
      <div className="flags">
        {shown.map(c => (
          <button key={c.code} onClick={() => onOpen(c.code)} title={`See films from ${countryLabel(c.code)}`}>
            <Flag code={c.code} />
            <b>{c.count.toLocaleString('en-IN')}</b>
            <span>{countryLabel(c.code, true)}</span>
          </button>
        ))}
      </div>
      {countries.length > FLAGS && <button className="stats-show-more-btn" onClick={() => setAll(!all)}>{all ? '− Show Less' : `+ Show ${countries.length - FLAGS} More`}</button>}
    </>
  );
}

/** Each decade as a small pile of the films you rated highest from it, the latest first. */
export function Decades({ decades, onOpen }) {
  return (
    <>
      <Title hint="Your favourites on top">🕰️ Films by Decade</Title>
      <div className="decades">
        {decades.map(d => (
          <button key={d.decade} onClick={() => onOpen(d.decade)} title={`See films from the ${d.decade}s`}>
            <span className={`pile pile-${d.top.length}`}>{d.top.map(m => <i key={m.film_key}><Poster path={m.poster_path} name={m.name} /></i>)}</span>
            <b>{d.decade}s</b>
            <span>{plural(d.count, 'film', 'films')}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** The twelve months, each with the film you rated highest in it. */
export function Months({ counts, best, visits, onOpen }) {
  const peak = peakIndex(counts);
  return (
    <>
      <Title hint={peak >= 0 && `Busiest: ${MONTHS_LONG[peak]}`}>📊 By Month</Title>
      <p className="stats-section-note">Each month with the film you rated highest{visits.some(n => n > 0) && ', and 🍿 for your theatre visits'}.</p>
      <div className="months">
        {counts.map((count, i) => (
          <button key={i} disabled={!count} className={i === peak ? 'peak' : ''} onClick={() => onOpen(i + 1)}
                  title={count ? `${MONTHS_LONG[i]}: ${plural(count, 'watch', 'watches')}${visits[i] ? `, ${visits[i]} in a theatre` : ''}. Best: ${best[i].name}` : undefined}>
            <i>{count > 0 && <Poster path={best[i].poster_path} name={best[i].name} />}{visits[i] > 0 && <small>🍿 {visits[i]}</small>}</i>
            <b>{MONTHS_SHORT[i]}</b>
            <span>{count ? plural(count, 'watch', 'watches') : 'None'}</span>
          </button>
        ))}
      </div>
    </>
  );
}
