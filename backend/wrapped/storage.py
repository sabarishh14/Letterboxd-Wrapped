"""The databases, kept through restarts.

A Space's own disk is quick but starts empty every time it restarts. Its persistent storage (a
Storage Bucket, mounted at config.BACKUP_DIR) lasts, but it's a network drive: no place for a
database in use. So the databases live on the Space's disk, are copied to the bucket every so often
and as the Space stops, and are copied back when it starts. With no bucket, none of this happens.

A copy is a snapshot (SQLite's own backup), written beside the old one and then swapped in, so a
copy cut short leaves the last good one as it was.
"""
import os
import shutil
import signal
import sqlite3
import threading
import time
import traceback
from contextlib import closing

from . import config, usage

CHECK = 60               # seconds between looks at whether a copy is due


def _files():
    """(database, how often it's copied, in seconds): what's kept for good often, TMDB's cache (big,
    and only a cache) hourly."""
    return [(config.KEEP_PATH, 300), (config.CACHE_PATH, 3600)]


def _copy_of(path):
    """Where a database's copy goes, or None: no bucket, or the database is already on it."""
    if not config.BACKUP_DIR:
        return None
    here = os.path.dirname(os.path.abspath(path))
    if here == os.path.abspath(config.BACKUP_DIR):
        return None
    return os.path.join(config.BACKUP_DIR, os.path.basename(path))


def _changed(path):
    try:
        return os.stat(path).st_mtime_ns
    except OSError:
        return None


def _sound(path):
    """Whether a file is a whole, undamaged database."""
    try:
        with closing(sqlite3.connect(path)) as conn:
            return conn.execute("PRAGMA quick_check").fetchone()[0] == "ok"
    except sqlite3.Error:
        return False


def _remove(path):
    try:
        if os.path.exists(path):
            os.remove(path)
    except OSError:
        pass


_saved = {}              # database -> when it last changed, as of its last copy
_lock = threading.Lock()


def restore():
    """Brings each database back from the bucket, unless the Space's disk already has it. Run it
    before anything opens one."""
    for path, _ in _files():
        copy = _copy_of(path)
        if not copy or os.path.exists(path) or not os.path.isfile(copy):
            continue
        part = f"{path}.part"
        try:
            shutil.copyfile(copy, part)
            if _sound(part):
                os.replace(part, path)
                _saved[path] = _changed(path)
                print(f"Restored {os.path.basename(path)} from {config.BACKUP_DIR}")
            else:
                print(f"The copy of {os.path.basename(path)} is damaged: starting without it")
        except OSError:
            traceback.print_exc()
        finally:
            _remove(part)


def save(path):
    """Copies one database to the bucket, if it's changed since the last copy."""
    copy, changed = _copy_of(path), _changed(path)
    if not copy or changed is None or _saved.get(path) == changed:
        return
    snapshot, part = f"{path}.snapshot", f"{copy}.part"
    try:
        with closing(sqlite3.connect(path, timeout=10)) as src, closing(sqlite3.connect(snapshot)) as dst:
            src.backup(dst)
        shutil.copyfile(snapshot, part)
        try:
            os.replace(part, copy)
        except OSError:                      # a drive that can't rename: straight over the old one
            shutil.copyfile(snapshot, copy)
        _saved[path] = changed
    except (OSError, sqlite3.Error):
        traceback.print_exc()
    finally:
        _remove(snapshot)
        _remove(part)


def save_all():
    usage.flush()
    with _lock:
        for path, _ in _files():
            save(path)


def _keep_saving():
    last = {path: time.time() for path, _ in _files()}
    while True:
        time.sleep(CHECK)
        now = time.time()
        for path, every in _files():
            if now - last[path] >= every:
                last[path] = now
                if path == config.KEEP_PATH:
                    usage.flush()
                with _lock:
                    save(path)


_before = [signal.SIG_DFL]   # whatever was to happen on stopping before start()


def _stopping(signum, frame):
    """The Space is stopping (a restart, a new version, sleep): one last copy, then stop as asked."""
    save_all()
    if callable(_before[0]):
        _before[0](signum, frame)
    else:
        signal.signal(signum, signal.SIG_DFL)
        os.kill(os.getpid(), signum)


def start():
    """Copies every so often from now on, and once more as the Space stops. Call it from the main
    thread (signals are only caught there)."""
    if not any(_copy_of(path) for path, _ in _files()):
        return
    threading.Thread(target=_keep_saving, name="storage", daemon=True).start()
    _before[0] = signal.getsignal(signal.SIGTERM)
    signal.signal(signal.SIGTERM, _stopping)
