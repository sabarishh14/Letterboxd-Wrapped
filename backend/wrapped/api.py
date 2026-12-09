"""The JSON API the website calls (frontend/: React + Vite, on Vercel), under /v1: the two things a
browser can't do by itself.

  GET  /v1/health              is it up, and which way it matches titles (tmdb.MATCHER)
  GET  /v1/rss/<username>      a member's latest diary entries, from their public Letterboxd feed
  POST /v1/match               films ({title, year} or {tmdb_id}) to TMDB's facts about them; home,
                               the visitor's country code, picks between films of one name
  GET  /v1/search?q=&year=     films TMDB finds for a name, to pick the right one by hand

Everything else (reading the export, the diary, every stat, the story) happens in the visitor's
browser, and nothing here keeps anything about who asked: only TMDB's film facts are cached.

Calls come straight from people's browsers, so their own internet address is what the limits see.
Cross-site checks (CORS) are answered by Gradio's own layer before any route runs: on the Space it
lets any site's page call; on a laptop, pages on localhost. Gradio already answers /api/{name} on
this server, hence /v1.
"""
import threading
import time
import traceback
from collections import defaultdict, deque

from fastapi import APIRouter, Body, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from starlette.exceptions import HTTPException

from . import config, letterboxd, tmdb


class Route(APIRoute):
    """Every answer is JSON, errors included, and an error never shows a traceback."""

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def route(request):
            try:
                return await handler(request)
            except (RequestValidationError, HTTPException) as e:   # a body that isn't JSON, say
                status = getattr(e, "status_code", 400)
                return fail(status if 400 <= status < 500 else 400, "That request wasn't understood.")
            except Exception:
                traceback.print_exc()
                return fail(500, "Something went wrong on our side. Try again in a moment.")
        return route


router = APIRouter(prefix="/v1", route_class=Route)
_used = defaultdict(deque)
_used_lock = threading.Lock()


def fail(status, message):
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
        if sum(c for _, c in q) + cost > config.LIMITS[kind]:
            return False
        q.append((now, cost))
        return True


@router.get("/health")
def health():
    return {"ok": True, "match": tmdb.MATCHER, "facts": tmdb.FACTS}


@router.get("/rss/{username}")
def rss(username: str, request: Request):
    if not within_limit(request, "rss"):
        return fail(429, "Too many syncs. Try again in a few minutes.")
    try:
        entries = letterboxd.fetch_feed(username.strip())
    except letterboxd.NotFound as e:
        return fail(404, str(e))
    except letterboxd.Unavailable as e:
        return fail(502, str(e))
    return {"username": username.strip(), "entries": entries}


@router.post("/match")
def match(request: Request, body: dict = Body(...)):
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
                      "media": "tv" if f.get("media") == "tv" and tmdb_id else "movie"})
    if not within_limit(request, "match", len(clean)):
        return fail(429, "That's a lot at once. Try again in a few minutes.")
    try:
        home = str(body.get("home") or "")[:2].upper() or None
        return {"films": tmdb.match(clean, fresh=body.get("fresh") is True, home=home)}
    except tmdb.Unavailable as e:
        return fail(503, str(e))


@router.get("/search")
def search(request: Request, q: str = "", year: str = ""):
    q = q.strip()[:200]
    if not q:
        return fail(400, "Type a film's name.")
    if not within_limit(request, "match", 4):
        return fail(429, "That's a lot at once. Try again in a few minutes.")
    year = year.strip()[:4] if year.strip()[:4].isdigit() else ""
    try:
        return {"results": tmdb.search_list(q, year)}
    except tmdb.Unavailable as e:
        return fail(503, str(e))


def register(app):
    """Serve the API from the app Gradio runs."""
    app.include_router(router)
