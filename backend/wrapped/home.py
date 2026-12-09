"""The Space's own address: one small page that sends people to the website (config.WEBSITE_URL).

TLDW for Letterboxd's pages all live on the website (frontend/, on Vercel); this Space is only its
backend. Its address still opens something: this page, which moves the visitor on at once. Inside
huggingface.co's frame the button opens a new tab instead. It's served in front of the app
(register), so it comes straight away, without Gradio's page.
"""
import html
import json
import re

from .config import APP_NAME, WEBSITE_URL

SCRIPT = """(function () {
  var site = %s;
  if (!site) return;
  var framed = true;
  try { framed = window.top !== window.self; } catch (e) {}
  document.addEventListener("DOMContentLoaded", function () {
    var a = document.getElementById("go");
    if (a && framed) a.target = "_blank";
  });
  if (!framed) { try { location.replace(site + "/"); } catch (e) {} }
})();"""

STYLE = """
*{box-sizing:border-box}html,body{margin:0;min-height:100%}
body{display:grid;place-items:center;min-height:100vh;padding:16px;background:#080b12;
  background-image:radial-gradient(60% 50% at 20% 0%,rgba(99,102,241,.28),transparent 70%),
  radial-gradient(50% 50% at 100% 100%,rgba(6,182,212,.18),transparent 70%);
  color:#e2e8f0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.box{width:100%;max-width:440px;padding:32px 28px;border-radius:24px;text-align:center;
  background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);box-shadow:0 20px 60px rgba(0,0,0,.35)}
.logo{font-size:44px;line-height:1}
h1{margin:14px 0 8px;font-size:1.5rem;line-height:1.25}
p{margin:0 0 22px;color:#94a3b8}
.go{display:block;padding:14px 18px;border-radius:14px;background:linear-gradient(135deg,#6366f1,#06b6d4);color:#fff;
  font-weight:700;text-decoration:none}
"""


def page(website=WEBSITE_URL):
    e = lambda text: html.escape(str(text), quote=True)  # noqa: E731
    website = website if re.fullmatch(r"https://[A-Za-z0-9.-]+(:\d+)?(/[A-Za-z0-9._~/-]*)?", website or "") else ""
    if website:
        body = (f"<h1>{e(APP_NAME)}</h1><p>Your year in film lives on the website.</p>"
                f'<a class="go" id="go" href="{e(website)}/">Open {e(APP_NAME)}</a>')
    else:
        body = f"<h1>{e(APP_NAME)}'s backend</h1><p>It reads Letterboxd feeds and matches films on TMDB for the website.</p>"
    script = SCRIPT % json.dumps(website).replace("</", "<\\/")
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<title>{e(APP_NAME)}</title><script>{script}</script><style>{STYLE}</style></head>"
        f'<body><main class="box"><div class="logo">🎬</div>{body}</main></body></html>'
    ).encode("utf-8")


class Home:
    """In front of the app: a GET of "/" gets this page."""

    def __init__(self, inner, body):
        self.inner, self.body = inner, body

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http" and scope.get("method") in ("GET", "HEAD") and scope.get("path") in ("/", ""):
            await send({"type": "http.response.start", "status": 200, "headers": [
                (b"content-type", b"text/html; charset=utf-8"), (b"content-length", str(len(self.body)).encode()),
                (b"cache-control", b"no-cache")]})
            await send({"type": "http.response.body", "body": b"" if scope["method"] == "HEAD" else self.body})
            return
        await self.inner(scope, receive, send)


def register(app):
    """Serve the page at "/" (call once the app is up)."""
    if app.middleware_stack is None:
        app.middleware_stack = app.build_middleware_stack()
    app.middleware_stack = Home(app.middleware_stack, page())
