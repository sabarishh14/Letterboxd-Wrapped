/** The looks to pick from (styles/theme.css has their colours). The first is the default. */
export const THEMES = [
  { id: 'lb', label: 'Letterboxd', bg: '#14181c', dots: ['#ff8000', '#00e054', '#40bcf4'] },
  { id: 'midnight', label: 'Midnight', bg: '#080b12', dots: ['#6366f1', '#06b6d4', '#8b5cf6'] },
  { id: 'matinee', label: 'Matinee', bg: '#eef2f6', dots: ['#6366f1', '#06b6d4', '#8b5cf6'] },
];

/** A saved theme, or the default when it isn't one of these (the old "dt" is saved in some browsers). */
export const themeOf = (id) => (THEMES.some(t => t.id === id) ? id : THEMES[0].id);
