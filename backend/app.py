"""TLDW for Letterboxd's backend: the two things the website can't do in a browser.

  wrapped/api.py         the JSON API the website calls, under /v1
  wrapped/letterboxd.py  reads a member's public Letterboxd feed (their latest diary entries)
  wrapped/tmdb.py        matches films to TMDB, with a small cache of film facts
  wrapped/fixes.py       fixes people make by hand, shared once enough of them agree
  wrapped/usage.py       how much the site's used, day by day
  wrapped/storage.py     keeps the databases through restarts, in the Space's persistent storage
  wrapped/home.py        the Space's address: a page that sends people to the website

The website (frontend/, on Vercel) reads the Letterboxd export, keeps the diary and works out
every stat in the visitor's own browser.
"""
import gradio as gr

from wrapped import storage
from wrapped.api import register as register_api
from wrapped.config import APP_NAME
from wrapped.home import register as register_home

storage.restore()          # before anything opens a database

# ---------------------------------------------------------------------------
# ZeroGPU compatibility
# ---------------------------------------------------------------------------
# This app never needs a GPU. A ZeroGPU Space refuses to start unless at least one
# function is decorated with @spaces.GPU, so we decorate a no-op that nothing calls.
try:
    import spaces

    @spaces.GPU
    def _zerogpu_placeholder():
        pass
except ImportError:
    pass

# A ZeroGPU Space only starts an app launched with Gradio, so there's a Gradio app. Nobody sees it:
# its address serves home.py's page instead.
with gr.Blocks(title=APP_NAME, analytics_enabled=False) as demo:
    gr.HTML(f"{APP_NAME}'s backend.")

demo.launch(server_name="0.0.0.0", server_port=7860, prevent_thread_lock=True, show_api=False)
register_api(demo.app)
register_home(demo.app)
storage.start()
demo.block_thread()
