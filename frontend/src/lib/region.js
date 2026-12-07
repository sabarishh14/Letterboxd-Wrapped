/**
 * The country the visitor is in, so "the day it came out" means the day it came
 * out there. From the browser's time zone (a browser set to US English in
 * Chennai is still in India), or else its language. Nothing is sent anywhere.
 */
const canonical = (timeZone) => new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;

function fromTimeZone(timeZone) {
  if (/^Asia\/(Kolkata|Calcutta)$/.test(timeZone)) return 'IN';          // for browsers that can't list a country's zones
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  for (const a of letters) for (const b of letters) {
    const place = new Intl.Locale(`und-${a}${b}`);
    const zones = place.getTimeZones?.() || place.timeZones || [];
    if (zones.includes(timeZone)) return place.region;
  }
  return null;
}

export function homeCountry(timeZone, language = globalThis.navigator?.language) {
  try {
    const found = fromTimeZone(canonical(timeZone));
    if (found) return found;
  } catch { /* an old browser: go by the language */ }
  try {
    return new Intl.Locale(language).region || null;
  } catch {
    return null;
  }
}

// Films keep the country they were made in; browsers name some of these after what came next.
const GONE = { SU: 'Soviet Union', YU: 'Yugoslavia', XC: 'Czechoslovakia', XG: 'East Germany', CS: 'Serbia and Montenegro' };

/** "India" for IN; `short` gives "US" and "UK" for the long ones. */
export function countryLabel(code, short = false) {
  if (GONE[code]) return GONE[code];
  try {
    return new Intl.DisplayNames(['en'], { type: 'region', style: short ? 'short' : 'long' }).of(code) || code;
  } catch {
    return code;
  }
}
