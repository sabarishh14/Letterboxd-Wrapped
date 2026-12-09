// Labels shared by the stats, the charts, the story and the Films filters
// (from DailyTrack's statsFormat.js, so the two read the same).

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Monday first, like the "By Day" chart.
export const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const TMDB_IMG = 'https://image.tmdb.org/t/p';
export const poster = (path, size = 'w342') => (path ? `${TMDB_IMG}/${size}${path}` : null);

/** "2024-03-05" as a local date (no time-zone shift). */
export function parseDay(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isoDay(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** ISO week number of a date (1–53). */
export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));   // the Thursday of its week decides the year
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

/**
 * The chart's week for a date: ISO weeks, with early-January days of last
 * year's final week folded into week 1 and late-December days of next year's
 * week 1 into week 52.
 */
export function chartWeek(date) {
  let wk = isoWeek(date);
  if (date.getMonth() === 0 && wk >= 52) wk = 1;
  else if (date.getMonth() === 11 && wk === 1) wk = 53;
  return Math.min(wk, 52);
}

/** The dates "week N" covers in a year, as the chart counts weeks; null across all years. */
export function weekDates(year, week) {
  const y = Number(year);
  const w = Number(week);
  if (!Number.isInteger(y) || !Number.isInteger(w) || w < 1 || w > 52) return null;
  const firstMonday = 4 - ((new Date(y, 0, 4).getDay() + 6) % 7);
  const monday = firstMonday + (w - 1) * 7;
  const start = w === 1 ? new Date(y, 0, 1) : new Date(y, 0, monday);
  const end = w === 52 ? new Date(y, 11, 31) : new Date(y, 0, monday + 6);
  return { start, end };
}

/** "16–22 Mar", or "28 Apr – 4 May" across a month; null when there's no single range. */
export function weekRangeLabel(year, week) {
  const range = weekDates(year, week);
  if (!range) return null;
  const { start, end } = range;
  if (start.getMonth() === end.getMonth()) return `${start.getDate()}–${end.getDate()} ${MONTHS_SHORT[end.getMonth()]}`;
  return `${start.getDate()} ${MONTHS_SHORT[start.getMonth()]} – ${end.getDate()} ${MONTHS_SHORT[end.getMonth()]}`;
}

/** "Week 12 · 16–22 Mar" for a year, "Week 12" across all years. */
export function weekLabel(year, week) {
  const range = weekRangeLabel(year, week);
  return range ? `Week ${week} · ${range}` : `Week ${week}`;
}

/** "★★★★½" for 4.5. */
export function starsLabel(rating) {
  const halves = Math.round(Number(rating) * 2);
  return '★'.repeat(Math.floor(halves / 2)) + (halves % 2 ? '½' : '');
}

export const plural = (n, one, many) => `${Number(n).toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/** Index of the largest positive value, or -1 when everything is zero. */
export function peakIndex(values) {
  let best = -1;
  values.forEach((v, i) => { if (v > 0 && (best < 0 || v > values[best])) best = i; });
  return best;
}

/** "14 Mar 2026" for a full date, the year otherwise. */
export function releaseLabel(film) {
  if (!film) return null;
  const raw = film.release_date || '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return parseDay(raw).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  return film.release_year || null;
}

/** "5 Mar 2024" for a diary date. */
export const dayLabel = (iso) => parseDay(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

// ISO 639-1 → name, for the languages films are usually in. Others show as their code.
const LANGUAGE_NAMES = {
  en: 'English', hi: 'Hindi', ta: 'Tamil', te: 'Telugu', ml: 'Malayalam', kn: 'Kannada', bn: 'Bengali',
  mr: 'Marathi', pa: 'Punjabi', gu: 'Gujarati', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', cn: 'Chinese',
  fr: 'French', es: 'Spanish', de: 'German', it: 'Italian', pt: 'Portuguese', ru: 'Russian', ar: 'Arabic',
  th: 'Thai', id: 'Indonesian', tr: 'Turkish', nl: 'Dutch', sv: 'Swedish', da: 'Danish', no: 'Norwegian',
  fi: 'Finnish', pl: 'Polish', he: 'Hebrew', vi: 'Vietnamese', fa: 'Persian', ur: 'Urdu', tl: 'Tagalog',
  si: 'Sinhala', lv: 'Latvian', ro: 'Romanian', cs: 'Czech', el: 'Greek', hu: 'Hungarian', uk: 'Ukrainian',
  ms: 'Malay', ne: 'Nepali', as: 'Assamese', or: 'Odia', sr: 'Serbian', sk: 'Slovak', bg: 'Bulgarian',
  hr: 'Croatian', lt: 'Lithuanian', et: 'Estonian', is: 'Icelandic', ga: 'Irish', ca: 'Catalan', xx: 'No language',
};

export const languageLabel = (code) => (!code || code === 'unknown' ? 'Unknown' : LANGUAGE_NAMES[code.toLowerCase()] || code.toUpperCase());

/** A language's name in that language: "தமிழ்" for ta. */
export function nativeLanguage(code) {
  const real = { cn: 'zh', sh: 'sr' }[code] || code;                       // TMDB's own codes
  try {
    const name = new Intl.DisplayNames([real], { type: 'language' }).of(real);
    return name && name !== real ? name[0].toLocaleUpperCase(real) + name.slice(1) : languageLabel(code);
  } catch {
    return languageLabel(code);
  }
}

/** 90 → "1h 30m". */
export function runtimeLabel(minutes) {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}
