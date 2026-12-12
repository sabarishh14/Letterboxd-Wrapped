/**
 * Tags, as on Letterboxd, added here to the watches its feed brings in without them (and any
 * others marked a theatre visit). Which to offer comes from the visitor's own habits, learnt, not
 * assumed: for every trait a watch can have (its language, a director, an actor, the composer, a
 * genre, where it's from, a first-day watch, a theatre visit, the year it was seen…), how often
 * each tag went with it before. Every trait of a new watch counts for a tag or against it (a
 * trait the tag mostly comes with, or one it never does), all together; a tag they make likely is
 * offered, with the trait that says it most ("28 of 30 Tamil films").
 */
import { isFirstDay, isTheatre, otherTags } from './diary.js';
import { languageLabel } from './format.js';
import { countryLabel } from './region.js';

export { unionTags } from './diary.js';

/** A tag as typed: trimmed, single spaces, lower case (Letterboxd keeps them so). */
export const cleanTag = (text) => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();

const CAST = 5;             // the top-billed, as traits: further down rarely makes a habit
const SMOOTH = 2;           // a trait seen on few watches is pulled towards how often the tag comes up at all
const MOST = 4;             // what one trait can say, for or against (in log-odds): correlated ones don't swamp the rest
const LIKELY = 0.5;         // from here, a tag is offered for a watch

/** The traits of a watch, each `kind:value`. */
function traitsOf(e, film, country) {
  const out = [`film:${e.filmKey}`, `watched:${String(e.date).slice(0, 4)}`];
  if (isTheatre(e)) out.push('theatre');
  if (e.rewatch) out.push('rewatch');
  if (!film) return out;
  if (film.language) out.push(`lang:${film.language}`);
  (film.genres || []).forEach(g => out.push(`genre:${g}`));
  (film.countries || []).forEach(c => out.push(`country:${c}`));
  (film.directors || []).forEach(p => p?.name && out.push(`director:${p.name}`));
  (film.cast || []).slice(0, CAST).forEach(p => p?.name && out.push(`cast:${p.name}`));
  (film.composers || []).forEach(p => p?.name && out.push(`music:${p.name}`));
  if (isFirstDay(e, film, country)) out.push('firstday');
  return [...new Set(out)];
}

/** What a trait is, in words, for "n of m …". */
function traitWords(trait) {
  const [kind, ...rest] = trait.split(':'), value = rest.join(':');
  switch (kind) {
    case 'film': return 'watches of this film';
    case 'watched': return `watches in ${value}`;
    case 'theatre': return 'theatre visits';
    case 'rewatch': return 'rewatches';
    case 'firstday': return 'first-day watches';
    case 'lang': return `${languageLabel(value)} films`;
    case 'genre': return `${value.toLowerCase()} films`;
    case 'country': return `films from ${countryLabel(value, true)}`;
    case 'director': return `films by ${value}`;
    case 'cast': return `films with ${value}`;
    case 'music': return `films scored by ${value}`;
    default: return value;
  }
}

/**
 * What the diary's tagged watches say: {size, tags: Map(key → {tag, count}), traits: Map(trait →
 * {n, tags: Map(key → n)}), seen: Map(watch id → its traits)}. Built once for a sheet.
 */
export function learnTags(diary, films, country) {
  const tags = new Map(), traits = new Map(), seen = new Map();
  let size = 0;
  for (const e of diary) {
    const own = [...new Set(otherTags(e).map(t => t.toLowerCase()))];
    if (!own.length) continue;
    size++;
    const its = traitsOf(e, films[e.filmKey], country);
    seen.set(e.id, { its, own });
    for (const tag of otherTags(e)) {
      const key = tag.toLowerCase(), was = tags.get(key) || { tag, count: 0, spellings: new Map() };
      was.spellings.set(tag, (was.spellings.get(tag) || 0) + 1);
      tags.set(key, was);
    }
    own.forEach(key => { tags.get(key).count++; });
    for (const trait of its) {
      const t = traits.get(trait) || { n: 0, tags: new Map() };
      t.n++;
      own.forEach(key => t.tags.set(key, (t.tags.get(key) || 0) + 1));
      traits.set(trait, t);
    }
  }
  for (const t of tags.values()) t.tag = [...t.spellings].sort((a, b) => b[1] - a[1])[0][0];
  return { size, tags, traits, seen, films, country };
}

const logit = (p) => Math.log(p / (1 - p));

/** For one watch: {key → {score, why}}, `score` how likely the tag (0 to 1), `why` the trait that
 *  says so most, in words. A watch already in what was learnt is left out of it. */
function patternsFor(e, model) {
  const { size, tags, traits, seen, films, country } = model;
  const self = seen.get(e.id);
  const total = size - (self ? 1 : 0), out = new Map();
  if (total <= 0) return out;
  const known = traitsOf(e, films[e.filmKey], country).map(trait => {
    const t = traits.get(trait), mine = self?.its.includes(trait);
    return t && { trait, t, mine, n: t.n - (mine ? 1 : 0) };
  }).filter(x => x && x.n >= 2);
  for (const [key, { count }] of tags) {
    const base = Math.min(0.97, Math.max(0.01, (count - (self?.own.includes(key) ? 1 : 0)) / total));
    let odds = logit(base), best = null;
    for (const { trait, t, mine, n } of known) {
      const k = (t.tags.get(key) || 0) - (mine && self.own.includes(key) ? 1 : 0);
      const p = (k + SMOOTH * base) / (n + SMOOTH);
      const says = Math.max(-MOST, Math.min(MOST, logit(p) - logit(base)));
      odds += says;
      if (k >= 2 && k / n >= 0.5 && says > 0 && (!best || says > best.says)) best = { says, why: `${k} of ${n} ${traitWords(trait)}` };
    }
    const score = 1 / (1 + Math.exp(-odds));
    if (best && score >= LIKELY) out.set(key, { score, why: best.why });
  }
  return out;
}

/**
 * The tags to offer for `targets` (watches): [{tag, key, count, score, why, fit}], every tag in
 * the diary. `fit` is the ids of the targets their traits make it likely for, `why` the trait that
 * says so most, in words, `score` how likely (0 to 1). Those first, the most targets and the
 * likeliest first; then the rest, the most used first.
 */
export function suggestTags(targets, model) {
  const per = targets.map(e => [e.id, patternsFor(e, model)]);
  return [...model.tags.entries()].map(([key, { tag, count }]) => {
    let top = null;
    const fit = [];
    per.forEach(([id, found]) => {
      const p = found.get(key);
      if (!p) return;
      fit.push(id);
      if (!top || p.score > top.score) top = p;
    });
    return { tag, key, count, score: top?.score || 0, why: top?.why || null, fit };
  }).sort((a, b) => b.fit.length - a.fit.length || b.score - a.score || b.count - a.count || a.key.localeCompare(b.key));
}
