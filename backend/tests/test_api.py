"""The API's two jobs, with Letterboxd and TMDB stood in for.

    cd backend && python -m unittest discover -s tests   (needs fastapi and httpx: Gradio brings both)
"""
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["TMDB_API_KEY"] = "0123456789abcdef0123456789abcdef"
os.environ["CACHE_PATH"] = os.path.join(tempfile.mkdtemp(), "cache.db")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from wrapped import api, config, letterboxd, tmdb  # noqa: E402


def client():
    app = FastAPI()
    api.register(app)
    return TestClient(app)

FEED = b"""<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:letterboxd="https://letterboxd.com" xmlns:tmdb="https://themoviedb.org"
     xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
  <title>Letterboxd - someone</title>
  <item>
    <title>Perfect Days, 2023 - \xe2\x98\x85\xe2\x98\x85\xe2\x98\x85\xe2\x98\x85\xc2\xbd</title>
    <link>https://letterboxd.com/someone/film/perfect-days-2023/</link>
    <pubDate>Sat, 6 Dec 2026 10:00:00 +1300</pubDate>
    <letterboxd:watchedDate>2026-12-05</letterboxd:watchedDate>
    <letterboxd:rewatch>No</letterboxd:rewatch>
    <letterboxd:filmTitle>Perfect Days</letterboxd:filmTitle>
    <letterboxd:filmYear>2023</letterboxd:filmYear>
    <letterboxd:memberRating>4.5</letterboxd:memberRating>
    <letterboxd:memberLike>Yes</letterboxd:memberLike>
    <tmdb:movieId>976893</tmdb:movieId>
    <description><![CDATA[<p><img src="https://a.ltrbxd.com/poster.jpg"/></p> <p>It&#039;s about the light.</p><p>And trees.</p>]]></description>
  </item>
  <item>
    <title>Heat, 1995</title>
    <link>https://letterboxd.com/someone/film/heat-1995/1/</link>
    <pubDate>Fri, 5 Dec 2026 10:00:00 +1300</pubDate>
    <letterboxd:watchedDate>2026-12-04</letterboxd:watchedDate>
    <letterboxd:rewatch>Yes</letterboxd:rewatch>
    <letterboxd:filmTitle>Heat</letterboxd:filmTitle>
    <letterboxd:filmYear>1995</letterboxd:filmYear>
    <tmdb:movieId>949</tmdb:movieId>
    <description><![CDATA[<p><img src="x.jpg"/></p> <p>Watched on Thursday December 4, 2026.</p>]]></description>
  </item>
  <item>
    <title>Favourite films (a list)</title>
    <link>https://letterboxd.com/someone/list/faves/</link>
    <pubDate>Thu, 4 Dec 2026 10:00:00 +1300</pubDate>
    <description>A list</description>
  </item>
</channel>
</rss>"""


class FeedTest(unittest.TestCase):
    def test_diary_entries_are_read_and_lists_skipped(self):
        entries = letterboxd.parse_feed(FEED)
        self.assertEqual([e["title"] for e in entries], ["Perfect Days", "Heat"])
        first, second = entries
        self.assertEqual((first["date"], first["rating"], first["liked"], first["rewatch"], first["tmdb_id"]),
                         ("2026-12-05", 4.5, True, False, 976893))
        self.assertEqual(first["review"], "It's about the light.\nAnd trees.")
        self.assertEqual((second["rating"], second["rewatch"], second["review"]), (None, True, None))

    def test_a_bad_username_never_reaches_letterboxd(self):
        with mock.patch("requests.get") as get:
            with self.assertRaises(letterboxd.NotFound):
                letterboxd.fetch_feed("../etc/passwd")
            get.assert_not_called()


def fake_tmdb(path, **params):
    if path == "/search/movie":
        known = {"heat": 949, "perfect days": 976893}
        found = known.get(params["query"].lower())
        if found and params.get("primary_release_year") not in (None, "1995", "2023"):
            return {"results": []}
        return {"results": [{"id": found}] if found else []}
    if path.startswith("/movie/"):
        tmdb_id = int(path.split("/")[-1])
        return {
            949: {"id": 949, "title": "Heat", "poster_path": "/heat.jpg", "runtime": 170, "release_date": "1995-12-15",
                  "original_language": "en", "genres": [{"name": "Crime"}],
                  "credits": {"crew": [{"job": "Director", "name": "Michael Mann"}]}},
            976893: {"id": 976893, "title": "Perfect Days", "poster_path": "/pd.jpg", "runtime": 124,
                     "release_date": "2023-11-10", "original_language": "ja", "credits": {"crew": []}},
        }.get(tmdb_id)
    raise AssertionError(path)


class MatchTest(unittest.TestCase):
    def setUp(self):
        self.client = client()
        api._used.clear()
        tmdb._db().execute("DELETE FROM films")
        tmdb._db().commit()

    def test_films_are_matched_by_title_and_year_or_by_id_and_cached(self):
        with mock.patch.object(tmdb, "_get", side_effect=fake_tmdb) as get:
            resp = self.client.post("/v1/match", json={"films": [
                {"key": "heat|1995", "title": "Heat", "year": "1995"},
                {"key": "pd", "title": "Perfect Days", "tmdb_id": 976893},
                {"key": "nope", "title": "No Such Film", "year": "1990"},
            ]})
            self.assertEqual(resp.status_code, 200, resp.json())
            films = {f["key"]: f["film"] for f in resp.json()["films"]}
            self.assertEqual((films["heat|1995"]["runtime"], films["heat|1995"]["director"], films["heat|1995"]["release_year"]),
                             (170, "Michael Mann", 1995))
            self.assertEqual(films["pd"]["language"], "ja")
            self.assertIsNone(films["nope"])
            asked = get.call_count
            self.client.post("/v1/match", json={"films": [{"key": "again", "title": "Heat", "year": "1995"}]})
            self.assertEqual(get.call_count, asked)          # from the cache

    def test_bad_requests_are_refused(self):
        self.assertEqual(self.client.post("/v1/match", json={}).status_code, 400)
        self.assertEqual(self.client.post("/v1/match", content=b"not json").status_code, 400)
        broken = self.client.post("/v1/match", content=b'{"films":[{"title":"Mission \x96 Impossible"}]}', headers={"content-type": "application/json"})
        self.assertEqual((broken.status_code, broken.json()), (400, {"error": "That request wasn't understood."}))
        self.assertEqual(self.client.post("/v1/match", json={"films": [{}]}).status_code, 400)
        many = [{"title": f"F{i}"} for i in range(config.MAX_FILMS_PER_CALL + 1)]
        self.assertEqual(self.client.post("/v1/match", json={"films": many}).status_code, 400)

    def test_one_address_cant_use_up_the_key(self):
        with mock.patch.object(tmdb, "_get", side_effect=fake_tmdb), mock.patch.dict(config.LIMITS, {"match": 3}):
            ok = self.client.post("/v1/match", json={"films": [{"title": "Heat", "year": "1995"}] * 3})
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(self.client.post("/v1/match", json={"films": [{"title": "Heat"}]}).status_code, 429)


class SearchTest(unittest.TestCase):
    def setUp(self):
        self.client = client()
        api._used.clear()

    def test_films_for_a_name_to_pick_from(self):
        def fake(path, **params):
            assert path == "/search/movie"
            if params.get("primary_release_year") == "2023":
                return {"results": [{"id": 1, "title": "Leo", "release_date": "2023-11-21", "original_language": "en"}]}
            return {"results": [{"id": 1, "title": "Leo", "release_date": "2023-11-21"},
                                {"id": 2, "title": "Leo", "release_date": "2023-10-19", "original_language": "ta", "poster_path": "/l.jpg"}]}
        with mock.patch.object(tmdb, "_get", side_effect=fake):
            resp = self.client.get("/v1/search", params={"q": "Leo", "year": "2023"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual([(r["tmdb_id"], r["year"], r["language"]) for r in resp.json()["results"]], [(1, 2023, "en"), (2, 2023, "ta")])

    def test_a_name_is_needed(self):
        self.assertEqual(self.client.get("/v1/search", params={"q": "  "}).status_code, 400)


class RssRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = client()
        api._used.clear()

    def test_the_feed_comes_back_as_entries(self):
        class Resp:
            status_code, content = 200, FEED
        with mock.patch("wrapped.letterboxd.requests.get", return_value=Resp()):
            resp = self.client.get("/v1/rss/someone")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.json()["entries"]), 2)

    def test_an_unknown_member_is_a_404(self):
        class Resp:
            status_code, content = 404, b""
        with mock.patch("wrapped.letterboxd.requests.get", return_value=Resp()):
            self.assertEqual(self.client.get("/v1/rss/nobody-here").status_code, 404)


if __name__ == "__main__":
    unittest.main()
