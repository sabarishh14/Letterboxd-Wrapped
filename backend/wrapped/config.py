"""Settings, limits and secrets, from the Space's Variables and secrets (or a local .env)."""
import os

try:
    from dotenv import load_dotenv   # locally only; the Space sets its variables itself
    load_dotenv()
except ImportError:
    pass

APP_NAME = "TLDW for Letterboxd"
# The website (frontend/, on Vercel). The Space's own address sends people there.
WEBSITE_URL = os.environ.get("WEBSITE_URL", "").rstrip("/")
# TMDB API key (v3) or read access token (v4). Secret: never in the code.
TMDB_API_KEY = os.environ.get("TMDB_API_KEY", "").strip()
# The databases: TMDB's answers (a cache), and what's kept for good (usage counts, shared fixes). They
# live on the Space's own disk, which is quick but starts empty after a restart, so storage.py copies
# them to BACKUP_DIR (the Space's persistent storage, a Storage Bucket mounted at /data) and back.
CACHE_PATH = os.environ.get("CACHE_PATH") or "tmdb_cache.db"
KEEP_PATH = os.environ.get("KEEP_PATH") or os.path.join(os.path.dirname(CACHE_PATH), "keep.db")
BACKUP_DIR = os.environ.get("BACKUP_DIR", "/data" if os.path.isdir("/data") else "").rstrip("/")

MAX_FILMS_PER_CALL = 60
LIMIT_WINDOW = 600                                # seconds
LIMITS = {"rss": 40, "match": 4000, "fix": 60, "poll": 30}   # per network per window (films, for match)
# Opens /v1/usage, the day-by-day counts (usage.py). Secret; with none set, that page is off.
USAGE_KEY = os.environ.get("USAGE_KEY", "").strip()
