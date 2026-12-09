/**
 * Settings as stored. The profile's four favourites (topFour) were kept for a while under `favourites`,
 * which is the film of each year chosen in the story ({year: [film keys]}): an array, or numbered keys
 * among the years once a film was chosen after. Apart again.
 */
export function untangle(s) {
  const mixed = s.favourites;
  if (!mixed || typeof mixed !== 'object') return s;
  const numbered = ([key]) => /^\d$/.test(key);
  const four = Object.entries(mixed).filter(numbered).map(([, f]) => f).filter(f => f?.title);
  if (!Array.isArray(mixed) && !Object.keys(mixed).some(key => numbered([key]))) return s;
  const picks = Array.isArray(mixed) ? {} : Object.fromEntries(Object.entries(mixed).filter(entry => !numbered(entry)));
  return { ...s, favourites: picks, topFour: s.topFour || four };
}
