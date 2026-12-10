"""TMDB: each film a diary names, found once and described (poster, runtime,
release dates, language, countries, who made it), then kept in a small SQLite cache so the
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
from difflib import SequenceMatcher

import requests

from . import config, fixes

API = "https://api.themoviedb.org/3"
FOUND_DAYS = 30          # a film's facts are refreshed after this long
MISSING_DAYS = 3         # a title TMDB didn't know is asked about again after this
WORKERS = 10             # films of one request looked up at a time
OBSCURE = 50             # a film with fewer TMDB votes might share its name with a better-known series
# How titles are matched. Raise it when that changes: the cache starts over, and the website
# (store.jsx, MATCH_VERSION) checks the films it already has once this server says so.
MATCHER = 5
# The languages of a country's own films. Of two well-known films with the same name and year, the
# one in these is the one someone there means: Leo (2023) in India is Vijay's, not the lizard.
HOME_LANGUAGES = {
    "IN": ("hi", "ta", "te", "ml", "kn", "bn", "mr", "pa", "gu", "or", "as"),
    "LK": ("si", "ta"), "BD": ("bn",), "PK": ("ur", "pa"), "NP": ("ne",),
    "KR": ("ko",), "JP": ("ja",), "CN": ("zh",), "HK": ("cn", "zh"), "TW": ("zh",),
    "TH": ("th",), "ID": ("id",), "PH": ("tl",), "VN": ("vi",), "MY": ("ms",),
    "TR": ("tr",), "IR": ("fa",), "EG": ("ar",), "SA": ("ar",), "AE": ("ar",),
    "FR": ("fr",), "DE": ("de",), "AT": ("de",), "IT": ("it",), "ES": ("es",), "PT": ("pt",), "BR": ("pt",),
    "MX": ("es",), "AR": ("es",), "CL": ("es",), "CO": ("es",), "RU": ("ru",), "UA": ("uk",), "PL": ("pl",),
    "NL": ("nl",), "SE": ("sv",), "NO": ("no",), "DK": ("da",), "FI": ("fi",), "GR": ("el",), "HU": ("hu",),
    "CZ": ("cs",), "RO": ("ro",), "IL": ("he",),
}
# What's kept about a film. Raise it when details() gains something: the cache starts over, and the
# website (store.jsx, FACTS) asks again about the films it has from before, by their ids.
FACTS = 4
CAST = 10                # the billing that counts as being in a film: not the cameos
# Who a film's music is by: the first of these jobs anyone is credited with.
MUSIC_JOBS = ("Original Music Composer", "Music Director", "Music", "Composer", "Songs")

# This one server asks TMDB for everyone, from one address, and TMDB turns away more than about 50
# requests a second, or 20 at a time. So every request waits its turn here: at most RATE a second,
# AT_ONCE at a time. A busy moment queues for a few seconds instead of failing.
RATE = 40
AT_ONCE = 16
# A name this short ("3", "96", "Ko") is buried in a search under every longer name that has it in it
# (Men in Black 3, Raaz 3): for one, up to this many pages of results are looked through.
SHORT = 4
DEEP = 10

_lock = threading.Lock()
_local = threading.local()
_slots = threading.BoundedSemaphore(AT_ONCE)
_pace_lock = threading.Lock()
_next_turn = [0.0]


def _wait_turn():
    """Holds a request back until it's its turn, RATE a second across every thread."""
    with _pace_lock:
        now = time.monotonic()
        turn = max(now, _next_turn[0])
        _next_turn[0] = turn + 1 / RATE
    if turn > now:
        time.sleep(turn - now)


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
            with _slots:
                _wait_turn()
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


def _people(credits, most):
    """[{name, photo}] for some credits, each person once."""
    found = {}
    for c in credits:
        if c.get("name"):
            found.setdefault(c["name"], {"name": c["name"], "photo": c.get("profile_path")})
    return list(found.values())[:most]


def _cast(cast):
    """The film's leading actors, in billing order."""
    billed = sorted(cast, key=lambda c: c.get("order", 999))
    return _people([c for c in billed if not any(w in (c.get("character") or "").lower()
                                                 for w in ("uncredited", "archive footage"))], CAST)


def _released(results):
    """{country: day} a film first came out in each country: in theatres, or else online, or else
    on television. Premieres and festivals don't count."""
    days = {}
    for country in results:
        dates = [(d.get("type"), (d.get("release_date") or "")[:10]) for d in country.get("release_dates") or []]
        for types in ((2, 3), (4,), (6,)):
            found = [day for kind, day in dates if kind in types and day]
            if found:
                days[country.get("iso_3166_1")] = min(found)
                break
    return days


def _days(results, kind):
    """{country: [days]}, earliest first, for one kind of release: 1 is a premiere, 4 is online."""
    days = {c.get("iso_3166_1"): sorted({(d.get("release_date") or "")[:10] for d in c.get("release_dates") or []
                                         if d.get("type") == kind and d.get("release_date")}) for c in results}
    return {country: found for country, found in days.items() if found}


def details(tmdb_id):
    """A film's facts by TMDB id, or None when TMDB has no such film."""
    d = _get(f"/movie/{int(tmdb_id)}", append_to_response="credits,release_dates", language="en-US")
    if not d:
        return None
    release_date = d.get("release_date") or None
    year = int(release_date[:4]) if release_date and release_date[:4].isdigit() else None
    credits = d.get("credits") or {}
    by_job = {}
    for c in credits.get("crew") or []:
        by_job.setdefault(c.get("job"), []).append(c)
    directors = _people(by_job.get("Director", []), 6)
    released = (d.get("release_dates") or {}).get("results") or []
    return {
        "facts": FACTS,
        "tmdb_id": d["id"],
        "title": d.get("title") or d.get("original_title"),
        "poster_path": d.get("poster_path"),
        "backdrop_path": d.get("backdrop_path"),
        "runtime": d.get("runtime") or None,
        "release_date": release_date,
        "release_year": year,
        "language": d.get("original_language") or None,
        "director": directors[0]["name"] if directors else None,
        "directors": directors,
        "cast": _cast(credits.get("cast") or []),
        "composers": _people(next((by_job[j] for j in MUSIC_JOBS if j in by_job), []), 4),
        "countries": d.get("origin_country") or [c["iso_3166_1"] for c in d.get("production_countries") or [] if c.get("iso_3166_1")],
        "releases": _released(released),
        "online": {country: days[0] for country, days in _days(released, 4).items()},
        "premieres": _days(released, 1),
        # Its main release, when paid previews (or a few cinemas) had it first: those are the
        # earliest day in `releases`, and a watch on this one's opening day is a first day too.
        "theatrical": _days(released, 3),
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
        "limited": d.get("type") == "Miniseries" or (d.get("number_of_seasons") or 9) <= 2,
        "genres": [g["name"] for g in d.get("genres") or [] if g.get("name")],
    }


# How TMDB names things for each kind: the name, its first date, and the search's year filter
# ("year" is any release that year, not only the main one).
FIELDS = {"movie": ("title", "release_date", "year"), "tv": ("name", "first_air_date", "first_air_date_year")}
NUMBERS = set("one two three four five six seven eight nine ten i ii iii iv v vi vii viii ix x".split())


def _norm(text):
    """A title to compare: case, accents, punctuation and spacing aside, & as and (any script kept)."""
    text = unicodedata.normalize("NFKD", (text or "").casefold().replace("&", " and "))
    text = unicodedata.normalize("NFC", "".join(c for c in text if not "\u0300" <= c <= "\u036f"))
    return " ".join("".join(" " if unicodedata.category(c)[0] in "PS" else c for c in text).split())


def _found(kind, title, page=1, **extra):
    """One page of a search: (results, how many pages there are)."""
    answer = _get(f"/search/{kind}", query=title, include_adult="false", **({"page": page} if page > 1 else {}), **extra) or {}
    return answer.get("results") or [], answer.get("total_pages") or 1


def _find(kind, title, **extra):
    return _found(kind, title, **extra)[0]


def _deeper(kind, title, year, home, pages, search=None):
    """For a short name not on a search's first page: the one of exactly that name further on, or None."""
    if len(_norm(title)) > SHORT:
        return None
    for page in range(2, min(pages, DEEP) + 1):
        results, _ = _found(kind, title, page=page, **(search or {}))
        hit = _likeliest(kind, results, title, year, home)
        if hit or not results:
            return hit
    return None


def _near(kind, result, year, spread=1):
    day = result.get(FIELDS[kind][1]) or ""
    return not year or (day[:4].isdigit() and abs(int(day[:4]) - int(year)) <= spread)


def _spelled(a, b):
    """The very same name, symbols and all: only case and spacing aside."""
    return " ".join((a or "").casefold().split()) == " ".join((b or "").casefold().split())


def _likeliest(kind, results, title, year=None, home=None):
    """Of those found, the one meant: exactly this name (or its original name), within a year of
    `year` when given, and of those the one most people have logged (a feature over a short or a
    student film of the same name). But one spelled just so, symbols and all, is the one meant
    over one that's only the same name with them aside (#Home is the Malayalam film, not Home); and
    a well-known one in the languages of `home` (the country the visitor's in) comes first: Leo
    (2023) in India."""
    want, name = _norm(title), FIELDS[kind][0]
    same = [r for r in results if want and want in (_norm(r.get(name)), _norm(r.get(f"original_{name}"))) and _near(kind, r, year)]
    same = [r for r in same if _spelled(title, r.get(name)) or _spelled(title, r.get(f"original_{name}"))] or same
    langs = HOME_LANGUAGES.get(home or "", ())
    local = [r for r in same if r.get("original_language") in langs and (r.get("vote_count") or 0) >= OBSCURE]
    return max(local or same, key=lambda r: (math.log1p(r.get("vote_count") or 0), r.get("popularity") or 0), default=None)


def _search(kind, title, year, home=None):
    """(the one of exactly this name and about that year, or None; that year's results; the rest).

    Letterboxd dates a film by its first showing (often a festival), TMDB by its main release:
    Obsession is 2025 on Letterboxd and 2026 on TMDB. So a year either way is the same film, but
    an older film re-released that year isn't (Suspiria, 1977, for 2018's)."""
    if not year:
        results, pages = _found(kind, title)
        return _likeliest(kind, results, title, home=home) or _deeper(kind, title, None, home, pages), [], results
    by_year = {FIELDS[kind][2]: year}
    results, pages = _found(kind, title, **by_year)
    exact = _likeliest(kind, results, title, year, home) or _deeper(kind, title, year, home, pages, by_year)
    if exact:
        return exact, results, []
    rest = _find(kind, title)
    return _likeliest(kind, rest, title, year, home), results, rest


def _also_called(kind, results, title, year):
    """The first of a few results that goes by this name elsewhere (a translation, an older or
    alternative title), or None."""
    want, seen = _norm(title), []
    for r in results:
        if r["id"] not in seen and _near(kind, r, year):
            seen.append(r["id"])
    for tmdb_id in seen[:4]:
        d = _get(f"/{kind}/{tmdb_id}", append_to_response="alternative_titles,translations") or {}
        other = d.get("alternative_titles") or {}
        names = [n.get("title") for n in other.get("titles") or other.get("results") or []]
        names += [(n.get("data") or {}).get(FIELDS[kind][0]) for n in (d.get("translations") or {}).get("translations") or []]
        if want and want in map(_norm, names):
            return tmdb_id
    return None


def _nearly(results, title, year):
    """The film whose name is all but this one (a typo, a missing word), with the same numbers in
    it, or None: Part 1 is never Part 2, and Chernobyl never Mother of Chernobyl."""
    def numbers(words):
        return sorted(w for w in words.split() if w.isdigit() or w in NUMBERS)
    want = _norm(title)
    close = [(SequenceMatcher(None, want, _norm(r.get("title"))).ratio(), r["id"]) for r in results
             if _near("movie", r, year) and numbers(want) == numbers(_norm(r.get("title")))]
    score, tmdb_id = max(close, default=(0, None))
    return tmdb_id if score >= 0.85 else None


def _is_the_series(film, series, year):
    """Whether a name both a film and a series have means the series: only when hardly anyone knows
    the film, and the series is a big one that began that very year, of the sort Letterboxd lists
    (a miniseries, or a short run)."""
    film_votes, votes = film.get("vote_count") or 0, series.get("vote_count") or 0
    if film_votes >= OBSCURE or votes < max(100, 20 * film_votes) or not _near("tv", series, year, spread=0):
        return False
    return bool((_facts("tv", series["id"]) or {}).get("limited"))


def identify(title, year, home=None):
    """(kind, TMDB id) of what Letterboxd calls `title`, or None. Letterboxd takes its names from
    TMDB, so an exact name nearly always exists. Most are films, but it lists miniseries too, and
    the export doesn't say which is which. No guessing past that: a wrong film puts a wrong
    poster, runtime and director in someone's stats, where a missing one can be picked by hand.
    `home`: the country the visitor's in, for two films of one name (_likeliest)."""
    year = str(year or "").strip()
    year = year if year.isdigit() else ""
    film, films, more_films = _search("movie", title, year, home)
    if not film and year:
        film = _likeliest("movie", films, title, home=home)  # first out long before, but released that year too
    if film and (film.get("vote_count") or 0) >= OBSCURE:
        return "movie", film["id"]
    # A series only with a year to go by.
    series, shows, more_shows = _search("tv", title, year) if year else (None, [], [])
    if series and (not film or _is_the_series(film, series, year)):
        return "tv", series["id"]
    if film:
        return "movie", film["id"]
    films += more_films
    for kind, results in (("movie", films), ("tv", shows + more_shows)):
        tmdb_id = _also_called(kind, results, title, year)
        if tmdb_id:
            return kind, tmdb_id
    tmdb_id = _nearly(films, title, year)
    return ("movie", tmdb_id) if tmdb_id else None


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
    key = f"{'tv' if kind == 'tv' else f'id{FACTS}'}:{tmdb_id}"
    hit, value = _cached(key)
    if not hit:
        value = tv_details(tmdb_id) if kind == "tv" else details(tmdb_id)
        _store(key, value)
    return value


def named(title, year, kind, tmdb_id):
    """Whether a film (or series) someone picked for a title goes by that very name, from about that
    year; None when TMDB has no such thing."""
    facts = _facts(kind, tmdb_id)
    if not facts:
        return None
    year = str(year or "").strip()
    out = facts.get("release_year")
    return _norm(facts.get("title")) == _norm(title) and (not year.isdigit() or not out or abs(out - int(year)) <= 1)


def _shared(title, year, home, value):
    """A title's match, or the pick people agree on for it instead (fixes.py): the facts of the film
    they picked, or, when they left it out, a stand-in that's left out as a series is."""
    found = f"{value.get('media') or 'movie'}:{value['tmdb_id']}" if value and value.get("tmdb_id") else None
    choice = fixes.agreed(title, year, home, found)
    if choice == "out":
        return {"media": "tv", "title": title, "shared": True}
    if choice:
        kind, tmdb_id = choice.split(":")
        facts = _facts(kind, int(tmdb_id))
        if facts:
            return {**facts, "shared": True}
    return value


def match_one(film, fresh=False, home=None):
    """{key, film} for {title, year, tmdb_id?, media?, own?}: film is the facts, or None. By its id
    when there is one, else (or when TMDB has dropped that id) by its title and year, as meant in
    `home` (a country code), or as people agree it should be (_shared) unless `own` (the visitor put
    it back). `fresh` asks again about a title that wasn't found, rather than going by the cache."""
    title = (film.get("title") or "").strip()
    year = str(film.get("year") or "").strip()
    value = _facts(film.get("media") or "movie", film["tmdb_id"]) if film.get("tmdb_id") else None
    if value or not title:
        return {"key": film.get("key"), "film": value}
    home = home if home in HOME_LANGUAGES else None
    key = f"t{MATCHER}.{FACTS}{'.' + home if home else ''}:{title.lower()}|{year}"
    hit, value = _cached(key)
    if not hit or (fresh and not value):
        found = identify(title, year, home)
        value = _facts(*found) if found else None
        _store(key, value)
    if not film.get("own"):
        value = _shared(title, year, home, value)
    return {"key": film.get("key"), "film": value}


def match(films, fresh=False, home=None):
    """match_one for each film, several at a time, in the order given."""
    _key()
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        return list(pool.map(lambda f: match_one(f, fresh, home), films))
