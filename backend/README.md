---
title: TLDW for Letterboxd
emoji: 🎬
colorFrom: indigo
colorTo: green
sdk: gradio
sdk_version: 4.44.0
app_file: app.py
pinned: false
header: mini
short_description: Too long. Did watch. Your Letterboxd diary in stats
---

# TLDW for Letterboxd: backend

The website (`frontend/`, on Vercel) does everything a browser can: it reads your Letterboxd export, keeps your diary in your own browser and works out every stat. This Space does what a browser can't: read Letterboxd's feed and ask TMDB.

- **`GET /v1/rss/<username>`**: a member's latest diary entries from their public Letterboxd feed (about the last 50; tags aren't in the feed)
- **`POST /v1/match`**: films (`{title, year}` or `{tmdb_id}`) to TMDB's poster, runtime, release date, language and director, cached so each film is looked up once
- **`GET /v1/search?q=&year=`**: films TMDB finds for a name, so a wrong match (two films called *Leo*) can be fixed by hand
- **`POST /v1/fix`**: a film someone picked by hand for a title (or left out). Once 3 people agree, the next person with that title gets it: only for titles TMDB didn't know, or, for one it matched, only to a film of that very name, picked by people in the same country. Kept with a scrambled code for the address it came from, so one person counts once
- **`GET /v1/usage?key=`**: how much the site is used, day by day (site opens, feed syncs, films looked up, searches, and requests refused or failed). Only with the Space's `USAGE_KEY` secret; without one set, it's off

Nothing about who asked is kept: only TMDB's film facts are cached, and the usage counts are totals by day.

With many people on at once, TMDB is asked at most 30 times a second from this server (more and TMDB turns it away), so a busy moment queues for a few seconds rather than failing; the website tries a busy batch again a few times. A feed read in the last two minutes is answered from memory, so Letterboxd isn't asked again for it.

## Run locally

Use Python 3.10, the same version Hugging Face Spaces runs.

```bash
pip install gradio==4.44.0 -r requirements.txt python-dotenv
cp .env.example .env    # and fill in TMDB_API_KEY
python app.py
```

The API runs on `http://localhost:7860/v1`. Run the website too (`frontend/`: `npm run dev`).

## Deploy

Every push to `main` that changes `backend/` syncs it to the Space ([.github/workflows/hf-sync.yml](../.github/workflows/hf-sync.yml)). Add a repository secret `HF_TOKEN` (a Hugging Face token with write access), and on the Space add `TMDB_API_KEY` as a secret and `WEBSITE_URL` as a variable. Persistent storage is optional: attach a Storage Bucket to the Space at the mount path `/data`. The databases (TMDB's cache, and `keep.db`: usage counts and shared fixes) stay on the Space's own disk, and [wrapped/storage.py](wrapped/storage.py) copies them to `/data` (`keep.db` every 5 minutes, the cache hourly, both as the Space stops) and back when it starts. For a public launch it's worth having: every film someone looks up stays quick for everyone after them, and shared fixes and usage counts survive restarts.

To see how much the site is used, add a secret `USAGE_KEY` on the Space (any long random text) and open `https://sabarishhh14-tldw4lb.hf.space/v1/usage?key=<USAGE_KEY>`.

## Tests

```bash
python -m unittest discover -s tests
```
