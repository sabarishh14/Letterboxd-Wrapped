"""The API's two jobs, with Letterboxd and TMDB stood in for.

    cd backend && python -m unittest discover -s tests   (needs fastapi and httpx: Gradio brings both)
"""
import os
import sqlite3
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["TMDB_API_KEY"] = "0123456789abcdef0123456789abcdef"
os.environ["CACHE_PATH"] = os.path.join(tempfile.mkdtemp(), "cache.db")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from wrapped import api, config, fixes, letterboxd, poll, storage, tmdb, usage  # noqa: E402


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
    <guid isPermaLink="false">letterboxd-review-1001</guid>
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
    <guid isPermaLink="false">letterboxd-watch-1000</guid>
    <pubDate>Fri, 5 Dec 2026 10:00:00 +1300</pubDate>
    <letterboxd:watchedDate>2026-12-04</letterboxd:watchedDate>
    <letterboxd:rewatch>Yes</letterboxd:rewatch>
    <letterboxd:filmTitle>Heat</letterboxd:filmTitle>
    <letterboxd:filmYear>1995</letterboxd:filmYear>
    <tmdb:movieId>949</tmdb:movieId>
    <description><![CDATA[<p><img src="x.jpg"/></p> <p>Watched on Thursday December 4, 2026.</p>]]></description>
  </item>
  <item>
    <title>Adolescence, 2025</title>
    <link>https://letterboxd.com/someone/film/adolescence-2025/</link>
    <pubDate>Thu, 4 Dec 2026 10:00:00 +1300</pubDate>
    <letterboxd:watchedDate>2026-12-03</letterboxd:watchedDate>
    <letterboxd:filmTitle>Adolescence</letterboxd:filmTitle>
    <letterboxd:filmYear>2025</letterboxd:filmYear>
    <tmdb:tvId>249042</tmdb:tvId>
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
        self.assertEqual([e["title"] for e in entries], ["Perfect Days", "Heat", "Adolescence"])
        first, second, series = entries
        self.assertEqual((first["tmdb_tv"], series["tmdb_id"], series["tmdb_tv"]), (None, None, 249042))
        self.assertEqual((first["date"], first["rating"], first["liked"], first["rewatch"], first["tmdb_id"]),
                         ("2026-12-05", 4.5, True, False, 976893))
        self.assertEqual(first["review"], "It's about the light.\nAnd trees.")
        self.assertEqual((second["rating"], second["rewatch"], second["review"]), (None, True, None))
        # Each log's own id and when it was logged (in UTC), to see one deleted or changed later.
        self.assertEqual([(e["log"], e["logged"]) for e in entries],
                         [("1001", "2026-12-05T21:00:00Z"), ("1000", "2026-12-04T21:00:00Z"), (None, "2026-12-03T21:00:00Z")])

    def setUp(self):
        letterboxd._recent.clear()

    def test_a_feed_read_moments_ago_is_not_asked_for_again(self):
        class Resp:
            status_code, content = 200, FEED
        with mock.patch("wrapped.letterboxd.requests.get", return_value=Resp()) as get:
            first = letterboxd.fetch_feed("someone")
            self.assertEqual(letterboxd.fetch_feed("Someone"), first)
            self.assertEqual(get.call_count, 1)
            with mock.patch.object(letterboxd.time, "time", return_value=letterboxd.time.time() + letterboxd.FRESH_SECONDS + 1):
                letterboxd.fetch_feed("someone")
            self.assertEqual(get.call_count, 2)

    def test_a_feed_letterboxd_could_not_give_is_asked_for_again(self):
        class Resp:
            status_code, content = 500, b""
        with mock.patch("wrapped.letterboxd.requests.get", return_value=Resp()) as get:
            for _ in range(2):
                with self.assertRaises(letterboxd.Unavailable):
                    letterboxd.fetch_feed("someone")
            self.assertEqual(get.call_count, 2)

    def test_a_bad_username_never_reaches_letterboxd(self):
        with mock.patch("requests.get") as get:
            with self.assertRaises(letterboxd.NotFound):
                letterboxd.fetch_feed("../etc/passwd")
            get.assert_not_called()


SERIES = {249042: {"id": 249042, "name": "Adolescence", "poster_path": "/ad.jpg", "first_air_date": "2025-03-13",
                   "original_language": "en", "genres": [{"name": "Drama"}]},
          213375: {"id": 213375, "name": "VisionQuest", "first_air_date": "2026-10-01", "original_language": "en"}}


def fake_tmdb(path, **params):
    if path == "/search/tv":
        hits = [s for s in SERIES.values() if s["name"].lower() == params["query"].lower()
                and s["first_air_date"][:4] == params.get("first_air_date_year", s["first_air_date"][:4])]
        return {"results": [{"id": s["id"], "name": s["name"], "first_air_date": s["first_air_date"]} for s in hits]}
    if path.startswith("/tv/"):
        return SERIES.get(int(path.split("/")[-1]))
    if path == "/search/movie":
        known = {"heat": {"id": 949, "title": "Heat", "release_date": "1995-12-15", "vote_count": 7000},
                 "perfect days": {"id": 976893, "title": "Perfect Days", "release_date": "2023-11-10", "vote_count": 1200}}
        found = known.get(params["query"].lower())
        return {"results": [found] if found and params.get("year") in (None, found["release_date"][:4]) else []}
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

    def test_big_answers_come_gzipped(self):
        with mock.patch.object(tmdb, "_get", side_effect=fake_tmdb):
            resp = self.client.post("/v1/match", json={"films": [{"key": str(i), "title": "Heat", "year": "1995"} for i in range(20)]})
        self.assertEqual(resp.headers.get("content-encoding"), "gzip")
        self.assertEqual(len(resp.json()["films"]), 20)
        self.assertNotIn("content-encoding", self.client.get("/v1/health").headers)
        plain = self.client.post("/v1/match", json={"films": [{"key": "1", "title": "Heat", "year": "1995"}] * 20},
                                 headers={"accept-encoding": "identity"})
        self.assertNotIn("content-encoding", plain.headers)

    def test_a_missing_film_is_asked_about_again_when_told_to(self):
        ask = lambda **more: self.client.post("/v1/match", json={"films": [{"key": "n", "title": "New Film", "year": "2026"}], **more}).json()["films"][0]["film"]  # noqa: E731
        with mock.patch.object(tmdb, "identify", return_value=None):
            self.assertIsNone(ask())
        with mock.patch.object(tmdb, "identify", return_value=("movie", 949)), mock.patch.object(tmdb, "_get", side_effect=fake_tmdb):
            self.assertIsNone(ask())                                     # remembered as missing
            self.assertEqual(ask(fresh=True)["title"], "Heat")

    def test_home_is_sent_and_kept_apart_in_the_cache(self):
        seen = []
        def identify(title, year, home=None):
            seen.append(home)
            return ("movie", 949)
        with mock.patch.object(tmdb, "identify", side_effect=identify), mock.patch.object(tmdb, "_get", side_effect=fake_tmdb):
            for home in ("in", "IN", None, "ZZ"):
                self.client.post("/v1/match", json={"films": [{"key": "h", "title": "Heat", "year": "1995"}], "home": home})
        self.assertEqual(seen, ["IN", None])     # India once, then anywhere without a list of its own

    def test_an_id_tmdb_dropped_is_looked_up_by_title(self):
        with mock.patch.object(tmdb, "_get", side_effect=fake_tmdb):
            films = self.client.post("/v1/match", json={"films": [{"key": "h", "title": "Heat", "year": "1995", "tmdb_id": 5}]}).json()["films"]
        self.assertEqual(films[0]["film"]["tmdb_id"], 949)

    def test_health_says_how_titles_are_matched_and_what_is_kept(self):
        self.assertEqual(self.client.get("/v1/health").json(), {"ok": True, "match": tmdb.MATCHER, "facts": tmdb.FACTS})

    def test_who_made_a_film_and_when_it_came_out(self):
        def person(name, **more):
            return {"name": name, "profile_path": f"/{name}.jpg", **more}
        film = {"id": 1, "title": "Leo", "release_date": "2023-10-18", "origin_country": ["IN"],
                "credits": {
                    "crew": [person("A", job="Director"), person("B", job="Director"), person("A", job="Director"),
                             person("Singer", job="Songs"), person("Anirudh", job="Original Music Composer")],
                    "cast": [person("Second", order=1), person("Lead", order=0), person("Ghost", order=2, character="Self (archive footage)")]
                            + [person(f"Extra {i}", order=3 + i) for i in range(20)]},
                "release_dates": {"results": [
                    {"iso_3166_1": "IN", "release_dates": [{"type": 1, "release_date": "2023-10-01T00:00:00.000Z"},
                                                           {"type": 4, "release_date": "2023-11-24T00:00:00.000Z"},
                                                           {"type": 3, "release_date": "2023-10-19T00:00:00.000Z"},
                                                           {"type": 2, "release_date": "2023-10-18T00:00:00.000Z", "note": "Paid preview shows"}]},
                    {"iso_3166_1": "BR", "release_dates": [{"type": 4, "release_date": "2023-11-24T00:00:00.000Z"}]},
                    {"iso_3166_1": "FR", "release_dates": [{"type": 1, "release_date": "2023-10-01T00:00:00.000Z"}]}]}}
        with mock.patch.object(tmdb, "_get", return_value=film):
            facts = tmdb.details(1)
        self.assertEqual((facts["facts"], facts["director"], [p["name"] for p in facts["directors"]]), (tmdb.FACTS, "A", ["A", "B"]))
        self.assertEqual(facts["composers"], [{"name": "Anirudh", "photo": "/Anirudh.jpg"}])
        self.assertEqual([p["name"] for p in facts["cast"]][:3], ["Lead", "Second", "Extra 0"])
        self.assertEqual(len(facts["cast"]), tmdb.CAST)
        self.assertEqual((facts["countries"], facts["releases"]), (["IN"], {"IN": "2023-10-18", "BR": "2023-11-24"}))
        self.assertEqual(facts["theatrical"], {"IN": ["2023-10-19"]})
        self.assertEqual(facts["online"], {"IN": "2023-11-24", "BR": "2023-11-24"})
        self.assertEqual(facts["premieres"], {"IN": ["2023-10-01"], "FR": ["2023-10-01"]})

    def test_series_by_id_or_by_a_name_no_film_has(self):
        with mock.patch.object(tmdb, "_get", side_effect=fake_tmdb):
            resp = self.client.post("/v1/match", json={"films": [
                {"key": "ad", "title": "Adolescence", "tmdb_id": 249042, "media": "tv"},
                {"key": "vq", "title": "VisionQuest", "year": "2026"},
                {"key": "heat", "title": "Heat", "tmdb_id": 949, "media": "film"},
            ]})
        films = {f["key"]: f["film"] for f in resp.json()["films"]}
        self.assertEqual((films["ad"]["media"], films["ad"]["title"], films["ad"]["release_year"], films["ad"]["runtime"]),
                         ("tv", "Adolescence", 2025, None))
        self.assertEqual((films["vq"]["media"], films["vq"]["tmdb_id"]), ("tv", 213375))
        self.assertNotIn("media", films["heat"])                  # a film stays a film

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


def film(tmdb_id, title, day, votes=0, **more):
    return {"id": tmdb_id, "title": title, "release_date": day, "vote_count": votes, **more}


def show(tmdb_id, name, day, votes=0, kind="Miniseries", seasons=1, **more):
    return {"id": tmdb_id, "name": name, "first_air_date": day, "vote_count": votes, "type": kind, "number_of_seasons": seasons, **more}


class IdentifyTest(unittest.TestCase):
    """What a title and a year in someone's export are on TMDB."""
    def setUp(self):
        tmdb._db().execute("DELETE FROM films")
        tmdb._db().commit()

    def found(self, title, year, films=(), shows=(), released=None, home=None):
        """identify(), with TMDB holding these. `released`: {film id: other years it came out in}."""
        def fake(path, **params):
            kind = "movie" if "movie" in path else "tv"
            held, date = (films, "release_date") if kind == "movie" else (shows, "first_air_date")
            if not path.startswith("/search/"):
                return next((x for x in held if x["id"] == int(path.split("/")[-1])), None)
            want = params.get("year" if kind == "movie" else "first_air_date_year")
            return {"results": [x for x in held if not want or x[date][:4] == want or want in (released or {}).get(x["id"], ())]}
        with mock.patch.object(tmdb, "_get", side_effect=fake):
            return tmdb.identify(title, year, home)

    def test_of_two_with_one_name_the_one_from_home(self):
        films = [film(1075794, "Leo", "2023-11-17", 900, original_language="en"), film(949229, "Leo", "2023-10-19", 400, original_language="ta"),
                 film(3, "Leo", "2023-05-01", 4, original_language="hi")]
        self.assertEqual(self.found("Leo", "2023", films, home="IN"), ("movie", 949229))
        self.assertEqual(self.found("Leo", "2023", films, home="US"), ("movie", 1075794))
        self.assertEqual(self.found("Leo", "2023", films), ("movie", 1075794))
        # Not a short hardly anyone's logged, though: the well-known one still.
        self.assertEqual(self.found("Leo", "2023", [films[0], films[2]], home="IN"), ("movie", 1075794))

    def test_the_feature_not_the_short_of_the_same_name(self):
        films = [film(1436161, "Obsession", "2025-03-28", 1), film(1724944, "The Obsession", "2025-01-03"), film(1339713, "Obsession", "2026-05-13", 6894)]
        self.assertEqual(self.found("Obsession", "2025", films, released={1339713: ["2025"]}), ("movie", 1339713))

    def test_a_year_off_but_no_more(self):
        films = [film(7, "Long Day", "2019-01-01", 900), film(8, "Long Day", "2025-02-01", 60)]
        self.assertEqual(self.found("Long Day", "2024", films), ("movie", 8))

    def test_a_remake_not_the_original_re_released_that_year(self):
        films = [film(1, "Suspiria", "1977-02-01", 3000), film(2, "Suspiria", "2018-10-11", 2500)]
        self.assertEqual(self.found("Suspiria", "2018", films, released={1: ["2018"]}), ("movie", 2))

    def test_a_film_first_out_long_before_its_release(self):
        self.assertEqual(self.found("Shelved", "2015", [film(3, "Shelved", "2019-01-01", 80)], released={3: ["2015"]}), ("movie", 3))

    def test_a_series_not_a_film_with_its_name_in_the_title(self):
        films = [film(608558, "Mother of Chernobyl", "2019-06-14", 2), film(5, "The Real Chernobyl", "2019-07-01", 9)]
        self.assertEqual(self.found("Chernobyl", "2019", films, [show(87108, "Chernobyl", "2019-05-06", 7000)]), ("tv", 87108))

    def test_a_name_a_film_and_a_series_share(self):
        short = film(1, "Ripley", "2024-03-01", 2)
        self.assertEqual(self.found("Ripley", "2024", [short], [show(9, "Ripley", "2024-04-04", 800)]), ("tv", 9))
        # A film people know, a series few do, one that runs for years, or one from another year: the film.
        self.assertEqual(self.found("Ripley", "2024", [film(1, "Ripley", "2024-03-01", 60)], [show(9, "Ripley", "2024-04-04", 9000)]), ("movie", 1))
        self.assertEqual(self.found("Ripley", "2024", [short], [show(10, "Ripley", "2024-04-04", 50)]), ("movie", 1))
        self.assertEqual(self.found("Monster", "2022", [film(2, "Monster", "2022-10-21", 20)], [show(11, "Monster", "2022-09-21", 3000, "Scripted", 4)]), ("movie", 2))
        self.assertEqual(self.found("Ripley", "2024", [short], [show(12, "Ripley", "2023-04-04", 800)]), ("movie", 1))

    def test_a_special_tmdb_has_as_a_film_is_one(self):
        special = film(569547, "Black Mirror: Bandersnatch", "2018-12-28", 4000)
        self.assertEqual(self.found("Black Mirror: Bandersnatch", "2018", [special], [show(42009, "Black Mirror", "2011-12-04", 5000, "Scripted", 7)]), ("movie", 569547))

    def test_known_by_another_name(self):
        renamed = film(4, "Dead Reckoning", "2023-07-08", 4000, alternative_titles={"titles": [{"title": "Dead Reckoning Part One"}]})
        self.assertEqual(self.found("Dead Reckoning – Part One", "2023", [renamed]), ("movie", 4))
        dahmer = show(5, "Monster", "2022-09-21", 3000, translations={"translations": [{"data": {"name": "Dahmer – Monster"}}]})
        self.assertEqual(self.found("Dahmer - Monster", "2022", [], [dahmer]), ("tv", 5))

    def test_nearly_the_name_but_never_a_guess(self):
        self.assertEqual(self.found("The Grand Budapest Hotell", "2014", [film(1, "The Grand Budapest Hotel", "2014-02-26", 9000)]), ("movie", 1))
        self.assertIsNone(self.found("Toy Story 5", "2011", [film(1, "Toy Story 3", "2010-06-16", 9000)]))
        self.assertIsNone(self.found("Nymphomaniac Part One", "2013", [film(1, "Nymphomaniac Part Two", "2013-12-25", 900)]))
        self.assertIsNone(self.found("Beef", "2023", [film(1, "Super Beef", "2023-09-02", 5)]))

    def test_no_year(self):
        self.assertEqual(self.found("Heat", "", [film(1, "Heat", "1986-01-01", 60), film(949, "Heat", "1995-12-15", 7000)]), ("movie", 949))
        self.assertIsNone(self.found("Nothing Like It", "", [film(1, "Heat", "1986-01-01", 60)]))

    def test_other_scripts_accents_and_punctuation(self):
        results = [film(1, "Leo", "2023-10-19", 300, original_title="லியோ"), film(2, "Mission: Impossible – Dead Reckoning", "2023-07-08", 4000),
                   film(3, "Amélie & Co", "2001-04-25", 10)]
        for title, tmdb_id in (("லியோ", 1), ("Mission Impossible - Dead Reckoning", 2), ("Amelie and Co.", 3)):
            self.assertEqual(tmdb._likeliest("movie", results, title)["id"], tmdb_id)
        self.assertIsNone(tmdb._likeliest("movie", results, ""))

    def test_a_short_name_buried_under_longer_ones(self):
        longer = [film(i, f"Sequel {i} 3", "2012-05-01", 900) for i in range(20)]
        three = film(128190, "3", "2012-03-30", 120, original_language="ta")
        pages = {1: longer, 2: longer[:5] + [three]}
        asked = []

        def fake(path, **params):
            if path == "/search/movie":
                asked.append(params.get("page", 1))
                return {"results": pages.get(params.get("page", 1), []), "total_pages": 40}
            return {"results": [], "total_pages": 1}
        with mock.patch.object(tmdb, "_get", side_effect=fake):
            self.assertEqual(tmdb.identify("3", "2012", "IN"), ("movie", 128190))
        self.assertEqual(asked, [1, 2])                              # and no further than it had to
        # A longer name isn't looked for past the first page: a miss there is a miss.
        pages[2] = [film(5, "Long Lost Film", "2012-03-30", 120)]
        asked.clear()
        with mock.patch.object(tmdb, "_get", side_effect=fake):
            self.assertIsNone(tmdb._search("movie", "Long Lost Film", "2012")[0])
        self.assertNotIn(2, asked)

    def test_a_name_spelled_just_so_over_the_same_name_without_its_symbols(self):
        results = [film(669666, "Home", "2021-03-01", 300, original_language="en"), film(859987, "#Home", "2021-08-19", 20, original_language="ml")]
        self.assertEqual(tmdb._likeliest("movie", results, "#Home", "2021")["id"], 859987)
        self.assertEqual(tmdb._likeliest("movie", results, "Home", "2021")["id"], 669666)
        self.assertEqual(tmdb._likeliest("movie", results, "home", "2021")["id"], 669666)


class SearchTest(unittest.TestCase):
    def setUp(self):
        self.client = client()
        api._used.clear()

    def test_films_for_a_name_to_pick_from(self):
        def fake(path, **params):
            if path == "/search/tv":
                return {"results": [{"id": 9, "name": "Leo", "first_air_date": "2023-01-01"}]}
            assert path == "/search/movie"
            if params.get("primary_release_year") == "2023":
                return {"results": [{"id": 1, "title": "Leo", "release_date": "2023-11-21", "original_language": "en"}]}
            return {"results": [{"id": 1, "title": "Leo", "release_date": "2023-11-21"},
                                {"id": 2, "title": "Leo", "release_date": "2023-10-19", "original_language": "ta", "poster_path": "/l.jpg"}]}
        with mock.patch.object(tmdb, "_get", side_effect=fake):
            resp = self.client.get("/v1/search", params={"q": "Leo", "year": "2023"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual([(r["tmdb_id"], r["media"], r["year"], r["language"]) for r in resp.json()["results"]],
                         [(1, "movie", 2023, "en"), (2, "movie", 2023, "ta"), (9, "tv", 2023, None)])

    def test_a_name_is_needed(self):
        self.assertEqual(self.client.get("/v1/search", params={"q": "  "}).status_code, 400)


class RssRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = client()
        api._used.clear()
        letterboxd._recent.clear()

    def test_the_feed_comes_back_as_entries(self):
        class Resp:
            status_code, content = 200, FEED
        with mock.patch("wrapped.letterboxd.requests.get", return_value=Resp()):
            resp = self.client.get("/v1/rss/someone")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.json()["entries"]), 3)

    def test_an_unknown_member_is_a_404(self):
        class Resp:
            status_code, content = 404, b""
        with mock.patch("wrapped.letterboxd.requests.get", return_value=Resp()):
            self.assertEqual(self.client.get("/v1/rss/nobody-here").status_code, 404)


class UsageTest(unittest.TestCase):
    """Counts by the day, read with the Space's key: nobody else sees them, nothing about who."""
    def setUp(self):
        self.client = client()
        api._used.clear()

    def test_counted_and_read_only_with_the_key(self):
        self.client.get("/v1/health")
        self.client.get("/v1/health")
        with mock.patch.object(config, "USAGE_KEY", ""):
            self.assertEqual(self.client.get("/v1/usage", params={"key": ""}).status_code, 404)
        with mock.patch.object(config, "USAGE_KEY", "letmein"):
            self.assertEqual(self.client.get("/v1/usage", params={"key": "guess"}).status_code, 404)
            resp = self.client.get("/v1/usage", params={"key": "letmein"})
        self.assertEqual(resp.status_code, 200)
        today = resp.json()["days"][0]
        self.assertGreaterEqual(today["opens"], 2)
        self.assertEqual(set(today) - {"day"} <= {"opens", "syncs", "lookups", "films", "searches", "fixes", "fixes_undone", "limited", "tmdb_down",
                                       "feed_failed", "errors", "votes"}, True)

    def test_addresses_not_seen_for_a_while_are_forgotten(self):
        class Req:
            headers, client = {"x-forwarded-for": "1.2.3.4"}, None
        api.within_limit(Req(), "rss")
        later = time.time() + config.LIMIT_WINDOW + 120
        Req.headers = {"x-forwarded-for": "5.6.7.8"}
        with mock.patch.object(api.time, "time", return_value=later):
            api.within_limit(Req(), "rss")
        self.assertEqual(list(api._used), [("rss", "5.6.7.8")])


OTHER_HEAT = {"id": 5000, "title": "Heat", "release_date": "1995-03-01", "vote_count": 40, "credits": {"crew": []}}


def fake_with_another_heat(path, **params):
    return OTHER_HEAT if path == "/movie/5000" else fake_tmdb(path, **params)


class FixTest(unittest.TestCase):
    """A fix made by hand is shared once enough people agree, and only where it can't be wrong."""
    def setUp(self):
        self.client = client()
        api._used.clear()
        for table, db in (("films", tmdb._db()), ("fixes", fixes._db())):
            db.execute(f"DELETE FROM {table}")
            db.commit()
        patch = mock.patch.object(tmdb, "_get", side_effect=fake_with_another_heat)
        patch.start()
        self.addCleanup(patch.stop)

    def fix(self, who, title, year, choice, home=None):
        return self.client.post("/v1/fix", json={"title": title, "year": year, "choice": choice, "home": home},
                                headers={"x-forwarded-for": who})

    def film(self, title, year, home=None, **more):
        body = {"films": [{"key": "k", "title": title, "year": year, **more}], "home": home}
        return self.client.post("/v1/match", json=body).json()["films"][0]["film"]

    def test_a_film_tmdb_did_not_know_once_three_people_pick_it(self):
        heat = {"tmdb_id": 949, "media": "movie"}
        self.assertEqual(self.fix("1.1.1.1", "No Such Film", "1990", heat).status_code, 200)
        self.fix("1.1.1.1", "no such  film", "1990", heat)                 # the same person again
        self.fix("2.2.2.2", "No Such Film", "1990", heat)
        self.assertIsNone(self.film("No Such Film", "1990"))
        self.fix("3.3.3.3", "No Such Film", "1990", heat)
        found = self.film("No Such Film", "1990")
        self.assertEqual((found["title"], found["shared"]), ("Heat", True))
        self.assertIsNone(self.film("No Such Film", "1990", own=True))     # put back by this visitor
        self.assertIsNone(self.film("No Such Film", "1991"))               # another year, another film

    def test_left_out_and_put_back(self):
        for who in ("1.1.1.1", "2.2.2.2", "3.3.3.3"):
            self.fix(who, "Pilot", "2019", "out")
        self.assertEqual(self.film("Pilot", "2019"), {"media": "tv", "title": "Pilot", "shared": True})
        self.fix("3.3.3.3", "Pilot", "2019", None)
        self.assertIsNone(self.film("Pilot", "2019"))

    def test_only_when_most_of_those_who_fixed_it_agree(self):
        for who in ("1", "2", "3"):
            self.fix(who, "Pilot", "2019", "out")
        for who in ("4", "5", "6"):
            self.fix(who, "Pilot", "2019", {"tmdb_id": 949})
        self.assertIsNone(self.film("Pilot", "2019"))

    def test_a_match_changes_only_to_a_film_of_that_name_and_only_where_they_are(self):
        for who in ("1", "2", "3"):
            self.fix(who, "Heat", "1995", {"tmdb_id": 5000}, home="IN")
        self.assertEqual(self.film("Heat", "1995", home="IN")["tmdb_id"], 5000)
        self.assertEqual(self.film("Heat", "1995", home="KR")["tmdb_id"], 949)
        self.assertNotIn("shared", self.film("Heat", "1995", home="KR"))
        for who in ("4", "5", "6", "7", "8", "9", "10"):
            self.fix(who, "Heat", "1995", {"tmdb_id": 976893}, home="KR")       # Perfect Days isn't Heat
        self.assertEqual(self.film("Heat", "1995", home="KR")["tmdb_id"], 949)

    def test_bad_fixes_are_refused(self):
        self.assertEqual(self.fix("1", "", "1990", "out").status_code, 400)
        self.assertEqual(self.fix("1", "Heat", "1995", "banana").status_code, 400)
        self.assertEqual(self.fix("1", "Heat", "1995", {"tmdb_id": "x"}).status_code, 400)
        self.assertEqual(self.fix("1", "Heat", "1995", {"tmdb_id": 123456}).status_code, 404)
        with mock.patch.dict(config.LIMITS, {"fix": 2}):
            codes = [self.fix("9", "Pilot", "2019", "out").status_code for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])

    def test_nothing_about_who_is_kept(self):
        self.fix("8.8.8.8", "Pilot", "2019", "out")
        row = fixes._db().execute("SELECT * FROM fixes").fetchone()
        self.assertFalse(any("8.8.8.8" in str(v) for v in row))


class PollTest(unittest.TestCase):
    """Doomsday or Dune: one vote a browser, changed or taken back, never doubled."""
    def setUp(self):
        self.client = client()
        api._used.clear()
        poll._db().execute("DELETE FROM votes")
        poll._db().commit()

    def vote(self, me, side, who="1.1.1.1"):
        return self.client.post("/v1/poll", json={"me": me, "side": side}, headers={"x-forwarded-for": who})

    def test_counted_once_a_browser(self):
        a, b = "a" * 20, "b-" * 10
        self.assertEqual(self.client.get("/v1/poll").json(), {"counts": {"doomsday": 0, "dune": 0}})
        self.assertEqual(self.vote(a, "dune").json()["counts"], {"doomsday": 0, "dune": 1})
        self.vote(a, "dune")                                               # the same browser again
        self.vote(b, "dune")
        self.assertEqual(self.vote(a, "doomsday").json()["counts"], {"doomsday": 1, "dune": 1})   # changed
        self.assertEqual(self.vote(b, None).json()["counts"], {"doomsday": 1, "dune": 0})          # taken back
        self.assertEqual(self.client.get("/v1/poll").json()["counts"], {"doomsday": 1, "dune": 0})

    def test_bad_votes_are_refused(self):
        self.assertEqual(self.vote("short", "dune").status_code, 400)
        self.assertEqual(self.vote("a" * 20, "barbie").status_code, 400)
        self.assertEqual(self.vote("a b" * 10, "dune").status_code, 400)
        with mock.patch.dict(config.LIMITS, {"poll": 2}):
            codes = [self.vote(f"{n}" * 20, "dune", who="9.9.9.9").status_code for n in range(3)]
        self.assertEqual(codes, [200, 200, 429])

    def test_nothing_about_who_is_kept(self):
        self.vote("secretsecretsecret", "dune", who="8.8.8.8")
        row = poll._db().execute("SELECT * FROM votes").fetchone()
        self.assertFalse(any("8.8.8.8" in str(v) or "secretsecret" in str(v) for v in row))


class StorageTest(unittest.TestCase):
    """The databases are copied to the Space's persistent storage, and back when it starts."""
    def setUp(self):
        here, bucket = tempfile.mkdtemp(), tempfile.mkdtemp()
        self.keep, self.bucket = os.path.join(here, "keep.db"), bucket
        for name, value in (("KEEP_PATH", self.keep), ("CACHE_PATH", os.path.join(here, "cache.db")), ("BACKUP_DIR", bucket)):
            patch = mock.patch.object(config, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        storage._saved.clear()

    def write(self, value):
        conn = sqlite3.connect(self.keep)
        conn.execute("CREATE TABLE IF NOT EXISTS t (v TEXT)")
        conn.execute("INSERT INTO t VALUES (?)", (value,))
        conn.commit()
        conn.close()

    def read(self, path):
        conn = sqlite3.connect(path)
        rows = [r[0] for r in conn.execute("SELECT v FROM t")]
        conn.close()
        return rows

    def test_copied_when_changed_and_brought_back(self):
        self.write("a")
        storage.save(self.keep)
        copy = os.path.join(self.bucket, "keep.db")
        self.assertEqual(self.read(copy), ["a"])
        before = os.stat(copy).st_mtime_ns
        storage.save(self.keep)                                   # nothing new: left alone
        self.assertEqual(os.stat(copy).st_mtime_ns, before)
        os.remove(self.keep)
        storage.restore()
        self.assertEqual(self.read(self.keep), ["a"])
        self.assertEqual(os.listdir(self.bucket), ["keep.db"])   # nothing left over

    def test_the_space_s_own_copy_is_never_replaced(self):
        self.write("a")
        storage.save(self.keep)
        self.write("b")
        storage.restore()
        self.assertEqual(self.read(self.keep), ["a", "b"])

    def test_a_damaged_copy_is_not_brought_back(self):
        with open(os.path.join(self.bucket, "keep.db"), "wb") as f:
            f.write(b"not a database" * 100)
        storage.restore()
        self.assertFalse(os.path.exists(self.keep))

    def test_no_bucket_no_copies(self):
        with mock.patch.object(config, "BACKUP_DIR", ""):
            self.write("a")
            storage.save(self.keep)
        self.assertEqual(os.listdir(self.bucket), [])


if __name__ == "__main__":
    unittest.main()
