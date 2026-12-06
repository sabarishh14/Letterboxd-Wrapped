"""TMDB: each film a diary names, found once and described (poster, runtime,
release date, language, director), then kept in a small SQLite cache so the
next person with the same film gets it at once. Only film facts are stored:
nothing about who asked.

A film with a TMDB id (the RSS feed carries one) is looked up by it; one from
an export by its title and year, the way Letterboxd names it."""
import json
import os
import sqlite3
import threading
import time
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


def search(title, year):
    """The TMDB id of a film by its title and release year (Letterboxd's), or None."""
    tries = [{"primary_release_year": year}, {"year": year}, {}] if year else [{}]
    for extra in tries:
        found = _get("/search/movie", query=title, include_adult="false", **extra)
        results = (found or {}).get("results") or []
        if results:
            return results[0]["id"]
    return None


def search_list(query, year=""):
    """Up to 8 films TMDB finds for a name (that year's first, when there is one), for
    choosing the right one by hand: [{tmdb_id, title, year, poster_path, language}]."""
    found = []
    for extra in ([{"primary_release_year": year}, {}] if year else [{}]):
        results = (_get("/search/movie", query=query, include_adult="false", **extra) or {}).get("results") or []
        for r in results:
            if r.get("id") and all(f["tmdb_id"] != r["id"] for f in found):
                date = r.get("release_date") or ""
                found.append({"tmdb_id": r["id"], "title": r.get("title") or r.get("original_title"),
                              "year": int(date[:4]) if date[:4].isdigit() else None,
                              "poster_path": r.get("poster_path"), "language": r.get("original_language")})
        if len(found) >= 8:
            break
    return found[:8]


def match_one(film):
    """{key, film} for {title, year, tmdb_id?}: film is the facts, or None."""
    title = (film.get("title") or "").strip()
    year = str(film.get("year") or "").strip()
    tmdb_id = film.get("tmdb_id")
    key = f"id:{tmdb_id}" if tmdb_id else f"t:{title.lower()}|{year}"
    hit, value = _cached(key)
    if hit:
        return {"key": film.get("key"), "film": value}
    found_id = tmdb_id or search(title, year)
    value = None
    if found_id:
        id_hit, value = _cached(f"id:{found_id}")
        if not id_hit:
            value = details(found_id)
            _store(f"id:{found_id}", value)
    _store(key, value)
    return {"key": film.get("key"), "film": value}


def match(films):
    """match_one for each film, several at a time, in the order given."""
    _key()
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        return list(pool.map(match_one, films))
