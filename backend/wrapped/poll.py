"""Doomsday or Dune: the poll for Dunesday (both open on 18 December 2026), shown while films load and
on the stats page.

One vote a browser: the first time, it makes up a random code and keeps it, and sends it with its pick.
Here that code is scrambled before it's kept, so a vote can be changed but never counted twice, and
nothing about who voted is kept. How often one network can vote is limited (config.LIMITS["poll"]).

Kept in the database of what's kept for good (config.KEEP_PATH).
"""
import hashlib
import re
import sqlite3
import threading
import time

from . import config

POLL = "dunesday"
SIDES = ("doomsday", "dune")
CODE = re.compile(r"[A-Za-z0-9-]{16,64}")

_local = threading.local()
_lock = threading.Lock()


def _db():
    if not hasattr(_local, "db"):
        conn = sqlite3.connect(config.KEEP_PATH, timeout=5, check_same_thread=False)
        conn.execute("CREATE TABLE IF NOT EXISTS votes (poll TEXT, voter TEXT, side TEXT, at REAL, PRIMARY KEY (poll, voter))")
        conn.commit()
        _local.db = conn
    return _local.db


def tally():
    """How many picked each side: {"doomsday": n, "dune": n}."""
    counts = dict.fromkeys(SIDES, 0)
    for side, n in _db().execute("SELECT side, COUNT(*) FROM votes WHERE poll = ? GROUP BY side", (POLL,)):
        if side in counts:
            counts[side] = n
    return counts


def vote(code, side):
    """A browser's pick (one of SIDES), or None to take it back. Then the new tally."""
    voter = hashlib.sha256(f"{POLL}:{code}".encode()).hexdigest()[:24]
    db = _db()
    with _lock:
        if side is None:
            db.execute("DELETE FROM votes WHERE poll = ? AND voter = ?", (POLL, voter))
        else:
            db.execute("INSERT OR REPLACE INTO votes (poll, voter, side, at) VALUES (?, ?, ?, ?)", (POLL, voter, side, time.time()))
        db.commit()
    return tally()
