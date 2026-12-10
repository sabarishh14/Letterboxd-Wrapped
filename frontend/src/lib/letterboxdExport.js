/**
 * Reading a Letterboxd data export (letterboxd.com/data/export/), in the
 * browser: the ZIP, or its diary.csv on its own. Its diary is every logged
 * watch; reviews.csv adds the review written for a watch, likes/films.csv the
 * ♥, and watched.csv the films marked watched without a diary entry. From
 * profile.csv, the username and the four favourite films.
 *
 * The export also has deleted/ and orphaned/ copies of the diary and reviews:
 * those are gone from the account and are left out. Nothing leaves the browser.
 */
import { parseCsv } from './csv.js';

export const MAX_BYTES = 40 * 1024 * 1024;
const WANTED = ['diary.csv', 'reviews.csv', 'likes/films.csv', 'watched.csv', 'profile.csv'];

// Tags people give theatre watches on Letterboxd. A watch with one counts as a
// theatre trip (so do the overall-theatres / theatres-<year> tags DailyTrack uses).
export const THEATRE_WORDS = new Set(['theatre', 'theater', 'theatres', 'theaters', 'cinema', 'cinemas', 'big screen',
  'in theatre', 'in theater', 'in theatres', 'in theaters', 'in cinema', 'in cinemas',
  'at the theatre', 'at the theater', 'at the cinema', 'at the cinemas', 'overall theatres']);

export class ExportError extends Error {}

// Quotes go too: told to add the tag "theatre", some people type them.
const said = (tag) => tag.toLowerCase().replace(/[-_"“”'‘’]/g, ' ').split(/\s+/).filter(Boolean).join(' ');

/** Whether one of a watch's tags marks it a theatre trip. */
export function isTheatreTag(tag) {
  const t = said(tag);
  return THEATRE_WORDS.has(t) || /^theatres \d{4}$/.test(t);
}

/** A Letterboxd username, from however it was typed: @name, name, or a link to the profile. */
export const usernameOf = (text) => String(text || '').trim().replace(/^@/, '')
  .replace(/^(https?:\/\/)?(www\.)?letterboxd\.com\//i, '').split('/')[0];

/** Whose export it is: profile.csv says, and so does the ZIP's name (letterboxd-name-2026-12-07-…). */
function exportUsername(profile, fileName) {
  const name = String(parseCsv(profile)[0]?.Username || '').trim() || /^letterboxd-(\w+)-\d{4}-\d{2}-\d{2}/i.exec(fileName)?.[1] || '';
  return /^\w{1,40}$/.test(name) ? name : null;
}

const day = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '').trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

const rating = (value) => {
  const r = parseFloat(value);
  return r > 0 && r <= 5 ? r : null;
};

const film = (row) => [String(row.Name || '').trim(), String(row.Year || '').trim()];
const filmId = (title, year) => `${title}\u0000${year}`;

/** The four films on the profile. profile.csv has only their links: watched.csv and the likes name them. */
function favouritesOf(files) {
  const links = String(parseCsv(files['profile.csv'])[0]?.['Favorite Films'] || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!links.length) return [];
  const named = new Map();
  for (const row of [...parseCsv(files['watched.csv']), ...parseCsv(files['likes/films.csv'])]) {
    const [title, year] = film(row);
    if (title) named.set(String(row['Letterboxd URI'] || '').trim(), { title, year });
  }
  return links.map(link => named.get(link)).filter(Boolean);
}

async function zipFiles(data) {
  // The ZIP reader comes only when there's a ZIP to read: most visits never need it.
  const { default: JSZip } = await import('jszip');
  let zip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new ExportError('That ZIP can\'t be opened');
  }
  const names = Object.keys(zip.files).filter(n => !zip.files[n].dir);
  // A ZIP that wraps it all in one folder counts from inside it.
  const roots = new Set(names.map(n => n.split('/')[0]));
  const strip = roots.size === 1 && names.every(n => n.includes('/'));
  const files = {};
  for (const name of names) {
    const path = (strip ? name.split('/').slice(1).join('/') : name).toLowerCase();
    if (WANTED.includes(path)) files[path] = await zip.files[name].async('string');
  }
  return files;
}

/**
 * {watches: [{title, year, date, rating, rewatch, liked, review, tags, link}] oldest first,
 *  watched: [{title, year}] marked watched with no diary entry,
 *  favourites: [{title, year}] the four on the profile,
 *  username: whose it is, or null when it doesn't say}.
 * `data` is an ArrayBuffer or Uint8Array; `name` the file's name.
 */
export async function readExport(data, name = '') {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length > MAX_BYTES) throw new ExportError('That file is too big for a Letterboxd export');
  let files;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    files = await zipFiles(bytes);
  } else {
    const text = new TextDecoder('utf-8').decode(bytes);
    const header = text.replace(/^﻿/, '').split('\n', 1)[0];
    if (!header.includes('Name') || !header.includes('Year')) {
      throw new ExportError('That isn\'t a Letterboxd export: pick its ZIP or diary.csv');
    }
    const kind = header.includes('Review') ? 'reviews.csv' : header.includes('Watched Date') ? 'diary.csv' : 'watched.csv';
    files = { [kind]: text };
  }
  if (!['diary.csv', 'reviews.csv', 'watched.csv'].some(f => files[f])) {
    throw new ExportError('That isn\'t a Letterboxd export: pick its ZIP or diary.csv');
  }

  const reviews = new Map();
  for (const row of parseCsv(files['reviews.csv'])) {
    const d = day(row['Watched Date']) || day(row.Date);
    const text = String(row.Review || '').trim();
    if (text && d) reviews.set(`${filmId(...film(row))}\u0000${d}`, text);
  }
  const liked = new Set(parseCsv(files['likes/films.csv']).map(r => filmId(...film(r))));

  // The diary has every logged watch; a lone reviews.csv is its own.
  const watches = [];
  for (const row of parseCsv(files['diary.csv'] || files['reviews.csv'])) {
    const [title, year] = film(row);
    const d = day(row['Watched Date']) || day(row.Date);
    if (!title || !d) continue;
    const tags = String(row.Tags || '').split(',').map(t => t.trim()).filter(Boolean);
    watches.push({
      title, year, date: d,
      rating: rating(row.Rating),
      rewatch: String(row.Rewatch || '').trim().toLowerCase() === 'yes',
      liked: false,
      review: String(row.Review || '').trim() || reviews.get(`${filmId(title, year)}\u0000${d}`) || null,
      tags,
      link: String(row['Letterboxd URI'] || '').trim() || null,
    });
  }
  watches.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // A like is for the film, not a watch: it goes on its latest one.
  const latest = new Map();
  for (const w of watches) latest.set(filmId(w.title, w.year), w);
  for (const [id, w] of latest) w.liked = liked.has(id);

  // Marked watched but never logged: Letterboxd has no date for those.
  const watched = [];
  const seen = new Set(latest.keys());
  for (const row of parseCsv(files['watched.csv'])) {
    const [title, year] = film(row);
    const id = filmId(title, year);
    if (title && !seen.has(id)) { seen.add(id); watched.push({ title, year }); }
  }
  if (!watches.length && !watched.length) throw new ExportError('No films in that export');
  return { watches, watched, favourites: favouritesOf(files), username: exportUsername(files['profile.csv'], name) };
}
