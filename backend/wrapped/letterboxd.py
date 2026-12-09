"""A Letterboxd member's public RSS feed: their latest diary entries (Letterboxd
keeps about the last 50 in it). Each entry gives the film, the day it was
watched, the rating, like, rewatch, review and the film's TMDB id. Tags are not
in the feed: they come only with the account's data export."""
import re
import xml.etree.ElementTree as ET
from datetime import datetime
from html import unescape

import requests

USERNAME = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
NS = {"letterboxd": "https://letterboxd.com", "tmdb": "https://themoviedb.org"}
# A watch logged without a review still has this line as its description.
_WATCHED_ON = re.compile(r"Watched on \w+,? \w+ \d{1,2},? \d{4}\.?", re.IGNORECASE)
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; TLDWforLetterboxd/1.0; +https://github.com/sabarishh14/Letterboxd-Wrapped)"}


class NotFound(Exception):
    """No Letterboxd member by that name."""


class Unavailable(Exception):
    """Letterboxd didn't answer properly; try again later."""


def review_from_rss(description_html):
    """A feed entry's review as plain text: HTML gone (paragraphs and line breaks
    kept as new lines), codes decoded so It&#039;s is It's, and the poster and
    the "Watched on ..." line a review-less watch carries dropped."""
    if not description_html:
        return ""
    text = re.sub(r"(?is)<p>\s*<img[^>]*>\s*</p>", "", description_html)
    text = re.sub(r"(?i)<br\s*/?>|</p>\s*<p[^>]*>", "\n", text)
    text = unescape(re.sub(r"<[^>]+>", "", text))
    text = re.sub(r"[ \t]*\n[ \t]*", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return "" if _WATCHED_ON.fullmatch(text) else text


def _text(item, path):
    node = item.find(path, NS)
    return node.text.strip() if node is not None and node.text else ""


def parse_feed(xml_bytes):
    """The diary entries in a feed, newest first: [{title, year, date, rating,
    rewatch, liked, review, tmdb_id, link}]. Lists and other items are skipped."""
    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError as e:
        raise Unavailable("Letterboxd sent something that isn't a feed") from e
    entries = []
    for item in root.iter("item"):
        title = _text(item, "letterboxd:filmTitle")
        if not title:
            continue                                   # a list, not a diary entry
        day = _text(item, "letterboxd:watchedDate")
        if not day:
            pub = _text(item, "pubDate")
            try:
                day = datetime.strptime(pub[5:16], "%d %b %Y").strftime("%Y-%m-%d")
            except ValueError:
                continue
        rating = _text(item, "letterboxd:memberRating")
        tmdb_id = _text(item, "tmdb:movieId")
        tmdb_tv = _text(item, "tmdb:tvId")             # Letterboxd lists some miniseries too
        entries.append({
            "title": title,
            "year": _text(item, "letterboxd:filmYear"),
            "date": day,
            "rating": float(rating) if rating else None,
            "rewatch": _text(item, "letterboxd:rewatch") == "Yes",
            "liked": _text(item, "letterboxd:memberLike") == "Yes",
            "review": review_from_rss(_text(item, "description")) or None,
            "tmdb_id": int(tmdb_id) if tmdb_id.isdigit() else None,
            "tmdb_tv": int(tmdb_tv) if tmdb_tv.isdigit() else None,
            "link": _text(item, "link") or None,
        })
    return entries


def fetch_feed(username, timeout=10):
    """The member's diary entries (see parse_feed). Raises NotFound or Unavailable."""
    if not USERNAME.fullmatch(username or ""):
        raise NotFound("That isn't a Letterboxd username")
    try:
        r = requests.get(f"https://letterboxd.com/{username}/rss/", headers=HEADERS, timeout=timeout)
    except requests.RequestException as e:
        raise Unavailable("Couldn't reach Letterboxd") from e
    if r.status_code == 404:
        raise NotFound(f"No Letterboxd member called {username}")
    if r.status_code != 200:
        raise Unavailable(f"Letterboxd answered {r.status_code}")
    return parse_feed(r.content)
