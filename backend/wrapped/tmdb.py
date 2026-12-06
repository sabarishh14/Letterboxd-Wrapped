"""TMDB: each film a diary names, found once and described (poster, runtime,
release date, language, director), then kept in a small SQLite cache so the
next person with the same film gets it at once. Only film facts are stored:
nothing about who asked.

A film with a TMDB id (the RSS feed carries one) is looked up by it; one from
an export by its title and year, the way Letterboxd names it."""
import json
import math
import os
import sqlite3
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor

import requests

from . import config

API = "https://api.themoviedb.org/3"
FOUND_DAYS = 30          # a film's facts are refreshed after this long
MISSING_DAYS = 3         # a title TMDB didn't know is asked about again after this
WORKERS = 6

_lock = threading.Lock()
_local = threading.local()


class Unavailable(Exception):
    """TMDB can't be asked right now (no key, or it isn't answering)."""


def _key():
    key = config.TMDB_API_KEY or os.environ.get("TMDB_API_KEY", "").strip()
    if not key:
        raise Unavailable("TMDB isn't set up on the server")
    return key


def _session():
    if not hasattr(_local, "session"):
        key = _key()
        s = requests.Session()
        s.headers["accept"] = "application/json"
        # A v4 read token (long, dotted) goes in a header; a v3 key as a parameter.
        if "." in key or len(key) > 40:
            s.headers["Authorization"] = f"Bearer {key}"
        else:
            s.params = {"api_key": key}
        _local.session = s
    return _local.session


def _db():
    if not hasattr(_local, "db"):
        path = os.environ.get("CACHE_PATH") or config.CACHE_PATH
        conn = sqlite3.connect(path, timeout=3, check_same_thread=False)
        conn.execute("CREATE TABLE IF NOT EXISTS films (key TEXT PRIMARY KEY, value TEXT, at REAL)")
        _local.db = conn
    return _local.db


def _cached(key):
    try:
        row = _db().execute("SELECT value, at FROM films WHERE key = ?", (key,)).fetchone()
    except sqlite3.Error:
        return False, None              # the cache only saves time; never a reason to fail
    if row is None:
        return False, None
    value = json.loads(row[0])
    age_days = (time.time() - row[1]) / 86400
    if age_days > (FOUND_DAYS if value else MISSING_DAYS):
        return False, None
    return True, value


def _store(key, value):
    try:
        with _lock:
            db = _db()
            db.execute("INSERT OR REPLACE INTO films (key, value, at) VALUES (?, ?, ?)", (key, json.dumps(value), time.time()))
            db.commit()
    except sqlite3.Error:
        pass


def _get(path, **params):
    for attempt in range(3):
        try:
            r = _session().get(f"{API}{path}", params=params, timeout=10)
        except requests.RequestException:
            if attempt == 2:
                raise Unavailable("TMDB isn't answering")
            time.sleep(0.5 * (attempt + 1))
            continue
        if r.status_code == 429:                      # slowed down: wait as asked
            time.sleep(float(r.headers.get("Retry-After", 1)))
            continue
        if r.status_code == 404:
            return None
        if r.status_code in (401, 403):
            raise Unavailable("TMDB refused the server's key")
        if r.status_code != 200:
            raise Unavailable(f"TMDB answered {r.status_code}")
        return r.json()
    raise Unavailable("TMDB is busy")


def details(tmdb_id):
    """A film's facts by TMDB id, or None when TMDB has no such film."""
    d = _get(f"/movie/{int(tmdb_id)}", append_to_response="credits", language="en-US")
    if not d:
        return None
    release_date = d.get("release_date") or None
    year = int(release_date[:4]) if release_date and release_date[:4].isdigit() else None
    crew = (d.get("credits") or {}).get("crew") or []
    return {
        "tmdb_id": d["id"],
        "title": d.get("title") or d.get("original_title"),
        "poster_path": d.get("poster_path"),
        "backdrop_path": d.get("backdrop_path"),
        "runtime": d.get("runtime") or None,
        "release_date": release_date,
        "release_year": year,
        "language": d.get("original_language") or None,
        "director": next((c.get("name") for c in crew if c.get("job") == "Director"), None),
        "genres": [g["name"] for g in d.get("genres") or [] if g.get("name")],
    }


def tv_details(tmdb_id):
    """A series' facts by TMDB id, or None. Letterboxd lists some miniseries alongside films;
    `media: "tv"` tells the website to leave them out of the stats."""
    d = _get(f"/tv/{int(tmdb_id)}", language="en-US")
    if not d:
        return None
    first = d.get("first_air_date") or None
    return {
        "tmdb_id": d["id"],
        "media": "tv",
        "title": d.get("name") or d.get("original_name"),
        "poster_path": d.get("poster_path"),
        "backdrop_path": d.get("backdrop_path"),
        "runtime": None,
        "release_date": first,
        "release_year": int(first[:4]) if first and first[:4].isdigit() else None,
        "language": d.get("original_language") or None,
        "director": None,
        "genres": [g["name"] for g in d.get("genres") or [] if g.get("name")],
    }


def _same(a, b):
    return " ".join((a or "").lower().split()) == " ".join((b or "").lower().split())


def search_tv(title, year):
    """The TMDB id of a series with exactly this name, first aired that year, or None: only
    asked when no film matches, so a film is never mistaken for a series."""
    if not year:
        return None
    results = (_get("/search/tv", query=title, include_adult="false", first_air_date_year=year) or {}).get("results") or []
    for r in results:
        if _same(r.get("name"), title) or _same(r.get("original_name"), title):
            return r["id"]
    return None


def _norm(text):
    """A title to compare: case, punctuation and spacing aside (any script kept)."""
    kept = "".join(" " if unicodedata.category(c)[0] in "PS" else c for c in (text or "").casefold())
    return " ".join(kept.split())


def _year_of(result):
    day = result.get("release_date") or ""
    return int(day[:4]) if day[:4].isdigit() else None


def _likeliest(results, title, year=None, spread=None):
    """Of the films found, the one meant: exactly this name (or its original name), within
    `spread` years when given, and of those the one most people have logged (a feature
    over a short or a student film of the same name)."""
    want = _norm(title)
    same = [r for r in results if want and want in (_norm(r.get("title")), _norm(r.get("original_title")))]
    if spread is not None:
        same = [r for r in same if _year_of(r) and abs(_year_of(r) - int(year)) <= spread]
    if not same:
        return None
    return max(same, key=lambda r: (math.log1p(r.get("vote_count") or 0), r.get("popularity") or 0))["id"]


def _search_film(title, year):
    """(the film of exactly this name, the first film found) as TMDB ids, either None.

    Letterboxd dates a film by its first showing (often a festival), TMDB by its main release:
    Obsession is 2025 on Letterboxd and 2026 on TMDB. So "that year" means any release that
    year (TMDB's `year`), and a film of exactly that name is picked over the first result,
    which can be an unknown short that happens to share it."""
    def find(**extra):
        return (_get("/search/movie", query=title, include_adult="false", **extra) or {}).get("results") or []
    if not (year and str(year).isdigit()):
        results = find()
        return _likeliest(results, title), (results[0]["id"] if results else None)
    results = find(year=year)
    exact = _likeliest(results, title) or _likeliest(find(), title, year, spread=1)    # or TMDB has it a year off
    return exact, (results[0]["id"] if results else None)


def search(title, year):
    """The TMDB id of a film by its title and Letterboxd's year, or None."""
    exact, first = _search_film(title, year)
    return exact or first


def _picks(kind, query, year, limit):
    """Up to `limit` of one kind ("movie" or "tv") for a name, that year's first."""
    name, date, year_param = ("title", "release_date", "primary_release_year") if kind == "movie" \
        else ("name", "first_air_date", "first_air_date_year")
    found = []
    for extra in ([{year_param: year}, {}] if year else [{}]):
        results = (_get(f"/search/{kind}", query=query, include_adult="false", **extra) or {}).get("results") or []
        for r in results:
            if r.get("id") and all(f["tmdb_id"] != r["id"] for f in found):
                day = r.get(date) or ""
                found.append({"tmdb_id": r["id"], "media": kind, "title": r.get(name) or r.get(f"original_{name}"),
                              "year": int(day[:4]) if day[:4].isdigit() else None,
                              "poster_path": r.get("poster_path"), "language": r.get("original_language")})
        if len(found) >= limit:
            break
    return found[:limit]


def search_list(query, year=""):
    """Films, then series, TMDB finds for a name, to pick the right one by hand (10 at most):
    [{tmdb_id, media, title, year, poster_path, language}]. Series are there because Letterboxd
    lists some miniseries, which a title search for films gets wrong."""
    series = _picks("tv", query, year, 4)
    return _picks("movie", query, year, 10 - len(series)) + series


def _facts(kind, tmdb_id):
    """details or tv_details, through the cache."""
    key = f"{'tv' if kind == 'tv' else 'id'}:{tmdb_id}"
    hit, value = _cached(key)
    if not hit:
        value = tv_details(tmdb_id) if kind == "tv" else details(tmdb_id)
        _store(key, value)
    return value


def match_one(film):
    """{key, film} for {title, year, tmdb_id?, media?}: film is the facts, or None. A series
    (media "tv") is looked up by its id. By title: a film of exactly that name, else a series
    of exactly that name (Letterboxd lists some miniseries), else the closest film."""
    title = (film.get("title") or "").strip()
    year = str(film.get("year") or "").strip()
    tmdb_id = film.get("tmdb_id")
    if tmdb_id:
        return {"key": film.get("key"), "film": _facts(film.get("media") or "movie", tmdb_id)}
    key = f"t2:{title.lower()}|{year}"                  # t2: matched as below, not by the first result
    hit, value = _cached(key)
    if hit:
        return {"key": film.get("key"), "film": value}
    exact, first = _search_film(title, year)
    tv_id = None if exact else search_tv(title, year)
    if exact or not tv_id:
        value = _facts("movie", exact or first) if (exact or first) else None
    else:
        value = _facts("tv", tv_id)                     # no film has the name: a series does
    _store(key, value)
    return {"key": film.get("key"), "film": value}


def match(films):
    """match_one for each film, several at a time, in the order given."""
    _key()
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        return list(pool.map(match_one, films))
