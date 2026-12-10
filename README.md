# TLDW for Letterboxd

Too long. Did watch. Your Letterboxd diary, turned into stats and a year-in-film story you can play and share.

- **Import your history.** [Download your export](https://letterboxd.com/data/export/) from Letterboxd and drop the ZIP in. Every watch, rating and tag comes in.
- **Stay up to date.** Your username goes in with the export, and the newest diary entries (about the last 50) come in from Letterboxd's feed each time you open the site.
- **Theatre trips.** A watch with the tag "theatre", "cinema" or the like counts as a theatre trip. The feed has no tags, so watches from it can be marked by hand.
- **More than a count.** The actors, directors and composers you keep coming back to, films seen the day they came out (by your country's release dates), last year alongside, milestones, a calendar, countries and decades.
- **Your year, TLDW.** A full-screen story for any year, ending in a card you can save as an image.
- **Three looks.** Letterboxd's own colours, Midnight (dark) and Matinee (light).

No sign-up. Your diary stays in your browser (IndexedDB). Only usernames and film titles reach the server, to read the feed and look films up on TMDB.

## How it's built

| Part | Where | What it does |
| --- | --- | --- |
| [frontend/](frontend/) | Vercel | React + Vite. Reads the export, keeps the diary, works out every stat, plays your year back as a story. |
| [backend/](backend/) | Hugging Face Space (Gradio, ZeroGPU) | `/v1/rss`, `/v1/match` and `/v1/search`: the Letterboxd feed and TMDB lookups, with a cache. |

## Run locally

```bash
# backend (Python 3.10)
cd backend
pip install gradio==4.44.0 -r requirements.txt python-dotenv
cp .env.example .env        # fill in TMDB_API_KEY
python app.py               # http://localhost:7860

# website
cd frontend
npm install
cp .env.example .env.local  # VITE_API_URL=http://localhost:7860
npm run dev                 # http://localhost:5173
```

## Deploy

1. **Space.** Create the Hugging Face Space `sabarishhh14/Letterboxd-Wrapped` (Gradio SDK, ZeroGPU hardware). On the Space add the secret `TMDB_API_KEY` and the variable `WEBSITE_URL` (the Vercel address). Optional: the secret `USAGE_KEY`, to read day-by-day usage at `/v1/usage?key=…` ([backend/README.md](backend/README.md)).
2. **Sync.** Add the GitHub repository secret `HF_TOKEN`, a Hugging Face token with write access. Every push to `main` that changes `backend/` copies it to the Space.
3. **Website.** Import this repository on Vercel with the root directory `frontend/` and the environment variable `VITE_API_URL=https://sabarishhh14-letterboxd-wrapped.hf.space`.

## Tests

```bash
cd backend && python -m unittest discover -s tests
cd frontend && npm test
```

Film data and posters from [TMDB](https://www.themoviedb.org/). This product uses the TMDB API but is not endorsed or certified by TMDB. Not affiliated with Letterboxd. Popcorn picture from [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft (MIT). Flags from [Flagpedia](https://flagpedia.net/) (public domain).
