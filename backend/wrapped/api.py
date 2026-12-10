"""The JSON API the website calls (frontend/: React + Vite, on Vercel), under /v1: the two things a
browser can't do by itself.

  GET  /v1/health              is it up, and which way it matches titles (tmdb.MATCHER)
  GET  /v1/rss/<username>      a member's latest diary entries, from their public Letterboxd feed
  POST /v1/match               films ({title, year} or {tmdb_id}) to TMDB's facts about them; home,
                               the visitor's country code, picks between films of one name
  GET  /v1/search?q=&year=     films TMDB finds for a name, to pick the right one by hand
  POST /v1/fix                 someone's pick for a title, shared once enough people agree (fixes.py)
  GET  /v1/poll                Doomsday or Dune: how many picked each (poll.py)
  POST /v1/poll                a browser's pick, {me, side}: its own random code and "doomsday", "dune" or null
  GET  /v1/usage?key=          how much the site's used, day by day (usage.py): only with USAGE_KEY

Everything else (reading the export, the diary, every stat, the story) happens in the visitor's
browser. Nothing here keeps anything about who asked: TMDB's film facts are cached, and a fix is
kept with only a scrambled code for the address it came from, so one person counts once.

Calls come straight from people's browsers, so their own internet address is what the limits see.
Cross-site checks (CORS) are answered by Gradio's own layer before any route runs: on the Space it
lets any site's page call; on a laptop, pages on localhost. Gradio already answers /api/{name} on
this server, hence /v1.
"""
import asyncio
import functools
import gzip
import secrets
import threading
import time
import traceback
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Body, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.routing import APIRoute
from starlette.exceptions import HTTPException

from . import config, fixes, letterboxd, poll, tmdb, usage


def squeezed(request, response):
    """A big answer gzipped, for a browser that takes it: a diary's films are 3 KB each, mostly the
    same words, so on a phone they come in several times quicker."""
    body = getattr(response, "body", b"")
    if len(body) < 1024 or "gzip" not in request.headers.get("accept-encoding", "") or "content-encoding" in response.headers:
        return response
    small = Response(gzip.compress(body, 6), status_code=response.status_code, media_type=response.media_type)
    small.headers["content-encoding"] = "gzip"
    small.headers["vary"] = "Accept-Encoding"
    return small


class Route(APIRoute):
    """Every answer is JSON, errors included, and an error never shows a traceback."""

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def route(request):
            try:
                return squeezed(request, await handler(request))
            except (RequestValidationError, HTTPException) as e:   # a body that isn't JSON, say
                status = getattr(e, "status_code", 400)
                return fail(status if 400 <= status < 500 else 400, "That request wasn't understood.")
            except Exception:
                traceback.print_exc()
                usage.count("errors")
                return fail(500, "Something went wrong on our side. Try again in a moment.")
        return route


router = APIRouter(prefix="/v1", route_class=Route)
_used = defaultdict(deque)
_used_lock = threading.Lock()
_swept = [0.0]
# Each kind of work on its own threads: a lookup can take a while when TMDB is busy (tmdb.RATE), and
# a quick feed sync or search shouldn't wait behind a crowd of them.
_lookups = ThreadPoolExecutor(max_workers=24, thread_name_prefix="lookup")
_quick = ThreadPoolExecutor(max_workers=16, thread_name_prefix="quick")


async def run(pool, work, *args, **kwargs):
    return await asyncio.get_running_loop().run_in_executor(pool, functools.partial(work, *args, **kwargs))


def fail(status, message):
    if status == 429:
        usage.count("limited")
    return JSONResponse({"error": message}, status_code=status)


def network(request):
    """The caller's internet address (the first one a proxy passed on)."""
    forwarded = request.headers.get("x-forwarded-for", "")
    return forwarded.split(",")[0].strip() or (request.client.host if request.client else "?")


def within_limit(request, kind, cost=1):
    """A sliding window per network, so one visitor can't use up the TMDB key."""
    key, now = (kind, network(request)), time.time()
    with _used_lock:
        q = _used[key]
        while q and q[0][0] < now - config.LIMIT_WINDOW:
            q.popleft()
        if now - _swept[0] > 60:                      # addresses not seen for a while are forgotten
            _swept[0] = now
            for old in [k for k, v in _used.items() if not v or v[-1][0] < now - config.LIMIT_WINDOW]:
                del _used[old]
            q = _used[key]
        if sum(c for _, c in q) + cost > config.LIMITS[kind]:
            return False
        q.append((now, cost))
        return True


@router.get("/health")
def health():
    usage.count("opens")                               # the website says hello once as it loads
    return {"ok": True, "match": tmdb.MATCHER, "facts": tmdb.FACTS}


@router.get("/rss/{username}")
async def rss(username: str, request: Request):
    if not within_limit(request, "rss"):
        return fail(429, "Too many syncs. Try again in a few minutes.")
    try:
        entries = await run(_quick, letterboxd.fetch_feed, username.strip())
    except letterboxd.NotFound as e:
        return fail(404, str(e))
    except letterboxd.Unavailable as e:
        usage.count("feed_failed")
        return fail(502, str(e))
    usage.count("syncs")
    return {"username": username.strip(), "entries": entries}


@router.post("/match")
async def match(request: Request, body: dict = Body(...)):
    films = body.get("films")
    if not isinstance(films, list) or not films:
        return fail(400, "Send the films to match.")
    if len(films) > config.MAX_FILMS_PER_CALL:
        return fail(400, f"At most {config.MAX_FILMS_PER_CALL} films at a time.")
    clean = []
    for f in films:
        if not isinstance(f, dict):
            return fail(400, "Each film is {title, year} or {tmdb_id}.")
        title = str(f.get("title") or "")[:300]
        tmdb_id = f.get("tmdb_id")
        tmdb_id = int(tmdb_id) if tmdb_id is not None and str(tmdb_id).isdigit() else None
        if not title and not tmdb_id:
            return fail(400, "Each film needs a title or a TMDB id.")
        clean.append({"key": str(f.get("key") or "")[:400], "title": title,
                      "year": str(f.get("year") or "")[:4], "tmdb_id": tmdb_id,
                      "media": "tv" if f.get("media") == "tv" and tmdb_id else "movie", "own": f.get("own") is True})
    if not within_limit(request, "match", len(clean)):
        return fail(429, "That's a lot at once. Try again in a few minutes.")
    usage.count("lookups")
    usage.count("films", len(clean))
    try:
        home = str(body.get("home") or "")[:2].upper() or None
        return {"films": await run(_lookups, tmdb.match, clean, fresh=body.get("fresh") is True, home=home)}
    except tmdb.Unavailable as e:
        usage.count("tmdb_down")
        return fail(503, str(e))


@router.get("/search")
async def search(request: Request, q: str = "", year: str = ""):
    q = q.strip()[:200]
    if not q:
        return fail(400, "Type a film's name.")
    if not within_limit(request, "match", 4):
        return fail(429, "That's a lot at once. Try again in a few minutes.")
    year = year.strip()[:4] if year.strip()[:4].isdigit() else ""
    usage.count("searches")
    try:
        return {"results": await run(_quick, tmdb.search_list, q, year)}
    except tmdb.Unavailable as e:
        usage.count("tmdb_down")
        return fail(503, str(e))


def _home(body):
    home = str(body.get("home") or "")[:2].upper()
    return home if home in tmdb.HOME_LANGUAGES else None


@router.post("/fix")
async def fix(request: Request, body: dict = Body(...)):
    """{title, year, home?, choice}: the film someone picked for a title ({tmdb_id, media}), "out"
    when they left it out, or null when they put it back."""
    title = str(body.get("title") or "").strip()[:300]
    year = str(body.get("year") or "").strip()[:4]
    choice = body.get("choice")
    if not title or (year and not year.isdigit()):
        return fail(400, "Send the title and year.")
    if isinstance(choice, dict):
        tmdb_id, media = choice.get("tmdb_id"), "tv" if choice.get("media") == "tv" else "movie"
        if not str(tmdb_id).isdigit():
            return fail(400, "Send the film picked.")
        choice = f"{media}:{int(tmdb_id)}"
    elif choice not in ("out", None):
        return fail(400, "Send the film picked.")
    if not within_limit(request, "fix"):
        return fail(429, "Too many at once. Try again in a few minutes.")
    named = False
    if choice and choice != "out":
        try:
            named = await run(_quick, tmdb.named, title, year, *choice.split(":"))
        except tmdb.Unavailable as e:
            usage.count("tmdb_down")
            return fail(503, str(e))
        if named is None:
            return fail(404, "TMDB doesn't have that film.")
    await run(_quick, fixes.pick, title, year, _home(body), choice, named, network(request))
    usage.count("fixes" if choice else "fixes_undone")
    return {"ok": True}


@router.get("/poll")
async def poll_counts():
    return {"counts": await run(_quick, poll.tally)}


@router.post("/poll")
async def poll_vote(request: Request, body: dict = Body(...)):
    me, side = str(body.get("me") or ""), body.get("side")
    if not poll.CODE.fullmatch(me) or side not in (*poll.SIDES, None):
        return fail(400, "Send your pick.")
    if not within_limit(request, "poll"):
        return fail(429, "Too many votes at once. Try again in a few minutes.")
    counts = await run(_quick, poll.vote, me, side)
    usage.count("votes")
    return {"counts": counts}


@router.get("/usage")
def usage_report(key: str = ""):
    """The day-by-day counts, for whoever has the Space's USAGE_KEY. Anyone else: nothing here."""
    if not config.USAGE_KEY or not secrets.compare_digest(key.encode(), config.USAGE_KEY.encode()):
        return fail(404, "Not found.")
    return usage.report()


def register(app):
    """Serve the API from the app Gradio runs."""
    app.include_router(router)
    usage.start()
