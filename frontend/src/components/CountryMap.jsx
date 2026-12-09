import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { plural } from '../lib/format.js';
import { countryLabel } from '../lib/region.js';

// lib/world.json is Natural Earth's map (public domain), with borders as India draws them, made small:
// {h: its height, c: {IN: [its outline, the x and y of its middle, its size]}}, in fifths of a thousandth of its width.
const WIDE = 5000;
const TINY = 4.5;        // px: a country smaller than this on the screen gets a dot
const NEAR = 26;         // px a finger can miss a country by
const FEW = 12;          // countries listed on a phone before "Show more"

// The map, read once and kept: a slide drawn again for a picture has it at once.
let world = null, coming = null;
export const loadWorld = () => (coming ||= import('../lib/world.json').then(m => { world = m.default; return world; }));

/** The world, small, for the story: the countries your films are from, the stronger the more films. */
export function MiniWorld({ countries }) {
  const [map, setMap] = useState(world);
  useEffect(() => { if (!map) loadWorld().then(setMap, () => {}); }, [map]);
  if (!map) return <div className="mini-world" style={{ aspectRatio: `${WIDE} / 2552` }} />;
  const shapes = map.c, seen = countries.filter(c => shapes[c.code]);
  const most = seen[0]?.count || 1, codes = new Set(seen.map(c => c.code));
  const shade = (count) => (most > 1 ? 0.45 + 0.55 * (Math.log(count) / Math.log(most)) : 1);
  const rest = Object.keys(shapes).filter(code => !codes.has(code)).map(code => shapes[code][0]).join('');
  return (
    <svg className="mini-world" viewBox={`0 0 ${WIDE} ${map.h}`} aria-hidden="true">
      <path className="unseen" d={rest} />
      {seen.map(c => <path key={c.code} d={shapes[c.code][0]} style={{ fillOpacity: shade(c.count) }} />)}
      {seen.filter(c => shapes[c.code][3] < 60).map(c => <circle key={c.code} cx={shapes[c.code][1]} cy={shapes[c.code][2]} r="38" style={{ fillOpacity: shade(c.count) }} />)}
    </svg>
  );
}

/** The world, with a country the stronger the more films you've seen from it, and all of them listed beside it.
 *  A mouse points and clicks. A finger first gets the country's name, and that opens it. */
export function Countries({ countries, onOpen }) {
  const [world, setWorld] = useState(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState(null);            // the country pointed at
  const [all, setAll] = useState(false);
  const box = useRef(null), finger = useRef(false);
  useEffect(() => { let here = true; import('../lib/world.json').then(m => { if (here) setWorld(m.default); }); return () => { here = false; }; }, []);
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const most = countries[0].count;
  const shade = (count) => (most > 1 ? 0.3 + 0.7 * (Math.log(count) / Math.log(most)) : 1);
  const shapes = world?.c || {}, scale = width / WIDE;
  const seen = countries.filter(c => shapes[c.code]);                        // a country that's gone is only listed
  const codes = new Set(seen.map(c => c.code));
  const rest = Object.keys(shapes).filter(code => !codes.has(code)).map(code => shapes[code][0]).join('');
  const now = seen.find(c => c.code === at);

  const point = (e) => { if (e.pointerType === 'mouse') setAt(e.target.dataset.code || null); };
  const click = (e) => {
    const code = e.target.dataset.code;
    if (!finger.current) { if (code) onOpen(code); return; }
    const { left, top } = box.current.getBoundingClientRect();
    const near = seen.map(c => {
      const [, x, y, size] = shapes[c.code];
      return [c.code, Math.hypot(x * scale - (e.clientX - left), y * scale - (e.clientY - top)) - (size * scale) / 2];
    }).sort((a, b) => a[1] - b[1])[0];
    setAt(code || (near?.[1] < NEAR ? near[0] : null));
  };

  return (
    <>
      <div className="stats-section-header"><span className="stats-section-title">🌍 Films by Country</span><span className="stats-section-hint">{plural(countries.length, 'country', 'countries')}</span></div>
      <div className="world">
        <div ref={box} className="world-map" style={{ aspectRatio: `${WIDE} / ${world?.h || 2552}` }} onPointerDown={e => { finger.current = e.pointerType !== 'mouse'; }} onPointerMove={point} onPointerLeave={point} onClick={click}>
          {world && (
            <svg viewBox={`0 0 ${WIDE} ${world.h}`} role="img" aria-label={`World map of the ${plural(seen.length, 'country', 'countries')} your films are from`}>
              <path className="unseen" d={rest} />
              {seen.map(c => <path key={c.code} data-code={c.code} className={c.code === at ? 'at' : ''} d={shapes[c.code][0]} style={{ fillOpacity: shade(c.count) }} />)}
            </svg>
          )}
          {seen.filter(c => shapes[c.code][3] * scale < TINY).map(c => (
            <i key={c.code} data-code={c.code} className={c.code === at ? 'at' : ''} style={{ left: shapes[c.code][1] * scale, top: shapes[c.code][2] * scale, '--shade': shade(c.count) }} />
          ))}
          {now && (
            <button className={`world-label ${shapes[at][2] * scale < 46 ? 'below' : ''}`} tabIndex={-1} style={{ left: `clamp(84px, ${shapes[at][1] * scale}px, 100% - 84px)`, top: shapes[at][2] * scale }}
                    onClick={e => { e.stopPropagation(); onOpen(at); }}>{countryLabel(at, true)}<b>{plural(now.count, 'film', 'films')}</b></button>
          )}
          {most > 1 && <div className="world-key" aria-hidden="true">1<span />{most.toLocaleString('en-IN')}</div>}
        </div>
        <div className={`world-list ${all ? 'all' : ''}`}>
          {countries.map(c => (
            <button key={c.code} className={c.code === at ? 'at' : ''} title={`See films from ${countryLabel(c.code)}`} onClick={() => onOpen(c.code)}
                    onPointerEnter={e => { if (e.pointerType === 'mouse') setAt(c.code); }} onPointerLeave={() => setAt(null)}>
              <i style={{ opacity: shade(c.count) }} /><span>{countryLabel(c.code, true)}</span><b>{c.count.toLocaleString('en-IN')}</b>
            </button>
          ))}
        </div>
      </div>
      {countries.length > FEW && <button className="stats-show-more-btn world-more" onClick={() => setAll(!all)}>{all ? '− Show Less' : `+ Show ${countries.length - FEW} More`}</button>}
    </>
  );
}
