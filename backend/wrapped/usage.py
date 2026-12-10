"""How much the site is used, counted by the day: site opens (the website says hello once as it
loads), feed syncs, films looked up, searches, and the answers that were refused or went wrong.
Only counts, by day and by name: nothing about who.

Counted in memory and written every minute to the database of what's kept for good
(config.KEEP_PATH), which storage.py copies to the Space's persistent storage, so they last through
restarts when it has some.
Read them at /v1/usage?key=..., with the Space's USAGE_KEY secret (api.py).
"""
import sqlite3
import threading
import time
from collections import defaultdict
from datetime import datetime, timezone

from . import config

EVERY = 60               # seconds between writes

_counts = defaultdict(int)          # (day, name) -> not yet written
_lock = threading.Lock()
_started = time.time()


def _today():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def count(name, n=1):
    with _lock:
        _counts[(_today(), name)] += n


def _db():
    conn = sqlite3.connect(config.KEEP_PATH, timeout=5)
    conn.execute("CREATE TABLE IF NOT EXISTS usage (day TEXT, name TEXT, n INTEGER, PRIMARY KEY (day, name))")
    return conn


def flush():
    """Writes what's been counted since last time. A failed write is kept for the next one."""
    with _lock:
        pending = dict(_counts)
        _counts.clear()
    if not pending:
        return
    try:
        conn = _db()
        with conn:
            conn.executemany("INSERT INTO usage (day, name, n) VALUES (?, ?, ?) "
                             "ON CONFLICT (day, name) DO UPDATE SET n = n + excluded.n",
                             [(day, name, n) for (day, name), n in pending.items()])
        conn.close()
    except sqlite3.Error:
        with _lock:
            for key, n in pending.items():
                _counts[key] += n


def report(days=60):
    """{since, days: [{day, <name>: n, ...}]}, the latest day first."""
    flush()
    try:
        conn = _db()
        rows = conn.execute("SELECT day, name, n FROM usage WHERE day >= date('now', ?) ORDER BY day DESC",
                            (f"-{int(days)} days",)).fetchall()
        conn.close()
    except sqlite3.Error:
        rows = []
    by_day = {}
    for day, name, n in rows:
        by_day.setdefault(day, {"day": day})[name] = n
    return {"running_since": datetime.fromtimestamp(_started, timezone.utc).isoformat(timespec="minutes"),
            "days": list(by_day.values())}


def _keep_writing():
    while True:
        time.sleep(EVERY)
        flush()


_writing = [False]


def start():
    with _lock:
        if _writing[0]:
            return
        _writing[0] = True
    threading.Thread(target=_keep_writing, name="usage", daemon=True).start()
