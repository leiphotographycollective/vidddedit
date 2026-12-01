"""
Simple local web page for the transcriber.

    python app.py

Then open http://localhost:8765 in your browser. Paste links, hit Transcribe.
Everything runs on your own computer.
"""

from __future__ import annotations

import json
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

import transcribe as t

PORT = 8765
_lock = threading.Lock()  # one transcription at a time keeps memory use sane

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Video Transcriber</title>
<style>
  :root{--bg:#faf9f7;--card:#fff;--ink:#1d1d1f;--muted:#6e6e73;--line:#e5e3df;--accent:#1d1d1f;--err:#b3261e}
  @media (prefers-color-scheme: dark){:root{--bg:#151515;--card:#1f1f1f;--ink:#f2f2f2;--muted:#9a9a9a;--line:#333;--accent:#f2f2f2;--err:#ff8a80}}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
  main{max-width:760px;margin:0 auto;padding:40px 16px}
  h1{font-size:28px;margin:0 0 4px}
  p.sub{color:var(--muted);margin:0 0 24px}
  textarea{width:100%;min-height:110px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);font:inherit;resize:vertical}
  .row{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:12px 0 28px}
  select,button{font:inherit;padding:9px 14px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink)}
  button.primary{background:var(--accent);color:var(--bg);border-color:var(--accent);font-weight:600;cursor:pointer}
  button:disabled{opacity:.5;cursor:wait}
  label{color:var(--muted);font-size:14px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;margin-bottom:16px}
  .card h2{font-size:17px;margin:0 0 2px}
  .meta{color:var(--muted);font-size:13px;margin-bottom:12px;word-break:break-all}
  .text{white-space:pre-wrap}
  .actions{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}
  .actions a,.actions button{font-size:14px;padding:6px 12px;border:1px solid var(--line);border-radius:8px;color:var(--ink);text-decoration:none;background:transparent;cursor:pointer}
  .err{color:var(--err)}
  #status{color:var(--muted);font-size:14px}
</style></head><body><main>
<h1>Video Transcriber</h1>
<p class="sub">Paste TikTok or Instagram links, one per line. Runs on your computer — nothing is uploaded.</p>
<textarea id="links" placeholder="https://www.tiktok.com/@creator/video/...&#10;https://www.instagram.com/reel/..."></textarea>
<div class="row">
  <button class="primary" id="go">Transcribe</button>
  <label>Accuracy
    <select id="model">
      <option value="base">Fast</option>
      <option value="small" selected>Balanced</option>
      <option value="medium">Accurate (slower)</option>
    </select></label>
  <label>Instagram login from
    <select id="cookies">
      <option value="">None</option><option>chrome</option><option>safari</option>
      <option>firefox</option><option>edge</option><option>brave</option>
    </select></label>
  <span id="status"></span>
</div>
<div id="results"></div>
<script>
const $ = id => document.getElementById(id);
const esc = s => (s||"").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
$("go").onclick = async () => {
  const links = $("links").value.split("\\n").map(s => s.trim()).filter(Boolean);
  if (!links.length) return;
  $("go").disabled = true;
  for (let i = 0; i < links.length; i++) {
    $("status").textContent = `Working on ${i+1} of ${links.length}… (first run downloads the speech model — give it a minute)`;
    let card;
    try {
      const res = await fetch("/api/transcribe", {method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({link: links[i], model: $("model").value, cookies: $("cookies").value})});
      const r = await res.json();
      if (r.error) {
        card = `<div class="card"><h2 class="err">Couldn't transcribe</h2><div class="meta">${esc(links[i])}</div><div class="err">${esc(r.error)}</div></div>`;
      } else {
        card = `<div class="card"><h2>${esc(r.creator || r.title)}</h2>
          <div class="meta">${esc(r.source)} · ${esc(r.length)} · ${esc(r.language)}</div>
          <div class="text">${esc(r.text || "(No speech detected — may be music only.)")}</div>
          <div class="actions">
            <button onclick="navigator.clipboard.writeText(this.closest('.card').querySelector('.text').innerText);this.textContent='Copied'">Copy text</button>
            <a href="/files/${encodeURIComponent(r.txt)}" download>Download .txt</a>
            <a href="/files/${encodeURIComponent(r.srt)}" download>Download captions (.srt)</a>
          </div></div>`;
      }
    } catch (e) {
      card = `<div class="card err">Something went wrong: ${esc(String(e))}</div>`;
    }
    $("results").insertAdjacentHTML("afterbegin", card);
  }
  $("status").textContent = "Done. Files are also saved in the transcripts folder.";
  $("go").disabled = false;
};
</script></main></body></html>"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # keep the terminal quiet
        pass

    def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, data: dict, code: int = 200):
        self._send(code, json.dumps(data).encode(), "application/json")

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            return self._send(200, PAGE.encode(), "text/html; charset=utf-8")
        if self.path.startswith("/files/"):
            name = Path(unquote(self.path[len("/files/"):])).name  # strip any folder parts
            f = t.OUTPUT_DIR / name
            if f.suffix in (".txt", ".srt") and f.is_file():
                return self._send(200, f.read_bytes(), "text/plain; charset=utf-8",
                                  {"Content-Disposition": f'attachment; filename="{name}"'})
        self._send(404, b"Not found", "text/plain")

    def do_POST(self):
        if self.path != "/api/transcribe":
            return self._send(404, b"Not found", "text/plain")
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            link = (body.get("link") or "").strip()
            model = body.get("model") if body.get("model") in t.MODEL_CHOICES else t.DEFAULT_MODEL
            if not t.is_url(link):
                return self._json({"error": "Please paste a full link starting with https://"})
            with _lock:
                r = t.process(link, model, None, body.get("cookies") or None)
            self._json({
                "source": r.source, "title": r.title, "creator": r.creator,
                "length": t._ts(r.duration), "language": r.language, "text": r.text,
                "txt": r.txt_path.name, "srt": r.srt_path.name,
            })
        except Exception as e:
            self._json({"error": t.friendly_error(e)})


def main():
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = f"http://localhost:{PORT}"
    print(f"Transcriber running at {url}  (press Ctrl+C to stop)")
    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
