"""Fixes people make by hand, shared, so the next person with the same film gets it right.

When someone picks the right film for a title (TMDB didn't know it, or matched it wrongly) or leaves
it out (an episode Letterboxd once listed), the website sends that pick: the title and year as their
diary has it, and the film picked (or "out"). Nothing about them goes with it but a scrambled code
made from their internet address, so one person counts once.

A pick is used for everyone only once AGREE people have made it, and more of the people who fixed
that title made it than not. Even then, it only fills a gap: a title TMDB didn't know. A title TMDB
did match is changed only to a film of that very name (from about that year), and only by picks from
people in the same country (two films called Leo are both right, each somewhere). Picking again
replaces someone's pick; putting a film back takes it away.

Kept in the database of what's kept for good (config.KEEP_PATH).
"""
import hashlib
import hmac
import secrets
import sqlite3
import threading
import time
from collections import Counter

from . import config

AGREE = 3

_local = threading.local()
_lock = threading.Lock()


def _db():
    if not hasattr(_local, "db"):
        conn = sqlite3.connect(config.KEEP_PATH, timeout=5, check_same_thread=False)
        conn.execute("CREATE TABLE IF NOT EXISTS fixes (title TEXT, year TEXT, voter TEXT, home TEXT, choice TEXT,"
                     " named INTEGER, at REAL, PRIMARY KEY (title, year, voter))")
        conn.execute("CREATE TABLE IF NOT EXISTS secrets (name TEXT PRIMARY KEY, value TEXT)")
        conn.commit()
        _local.db = conn
    return _local.db


def _name(title):
    return " ".join((title or "").casefold().split())


def _voter(address):
    """A scrambled code for an internet address, the same each time, that can't be turned back into it
    (the key it's scrambled with never leaves the server)."""
    db = _db()
    with _lock:
        row = db.execute("SELECT value FROM secrets WHERE name = 'voter'").fetchone()
        if not row:
            db.execute("INSERT OR IGNORE INTO secrets (name, value) VALUES ('voter', ?)", (secrets.token_hex(32),))
            db.commit()
            row = db.execute("SELECT value FROM secrets WHERE name = 'voter'").fetchone()
    return hmac.new(row[0].encode(), address.encode(), hashlib.sha256).hexdigest()[:20]


def pick(title, year, home, choice, named, address):
    """Someone's pick for a title: "movie:<id>", "tv:<id>" or "out"; None takes theirs away.
    `named`: whether the film picked goes by this very name, from about this year."""
    key, voter = (_name(title), str(year or "")), _voter(address)
    db = _db()
    with _lock:
        if choice is None:
            db.execute("DELETE FROM fixes WHERE title = ? AND year = ? AND voter = ?", (*key, voter))
        else:
            db.execute("INSERT OR REPLACE INTO fixes (title, year, voter, home, choice, named, at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                       (*key, voter, home or "", choice, int(bool(named)), time.time()))
        db.commit()


def agreed(title, year, home, found):
    """The pick enough people agree on for a title, or None. `found`: what TMDB matched it to
    ("movie:<id>" or "tv:<id>"), or None when it didn't know it."""
    try:
        rows = _db().execute("SELECT choice, named, home FROM fixes WHERE title = ? AND year = ?",
                             (_name(title), str(year or ""))).fetchall()
    except sqlite3.Error:
        return None                       # shared fixes only help; never a reason to fail
    if found:
        rows = [r for r in rows if r[2] == (home or "")]
    if not rows:
        return None
    choice, n = Counter(r[0] for r in rows).most_common(1)[0]
    if n < AGREE or 2 * n <= len(rows) or choice == found:
        return None
    if found and not all(r[1] for r in rows if r[0] == choice):
        return None
    return choice
