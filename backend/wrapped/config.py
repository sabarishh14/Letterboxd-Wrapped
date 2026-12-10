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
# Where TMDB's answers are cached. /data is a Space's persistent storage, when it has some.
CACHE_PATH = os.environ.get("CACHE_PATH") or ("/data/tmdb_cache.db" if os.path.isdir("/data") else "tmdb_cache.db")

MAX_FILMS_PER_CALL = 60
LIMIT_WINDOW = 600                                # seconds
LIMITS = {"rss": 40, "match": 4000}               # per network per window (films, for match)
# Opens /v1/usage, the day-by-day counts (usage.py). Secret; with none set, that page is off.
USAGE_KEY = os.environ.get("USAGE_KEY", "").strip()
