"""
Transcribe TikTok / Instagram (or any yt-dlp supported) videos.

Usage:
    python transcribe.py <link-or-file> [<link-or-file> ...]
    python transcribe.py --file links.txt
    python transcribe.py <link> --model medium --cookies chrome

Each video produces two files in ./transcripts:
    <name>.txt  - clean transcript + timestamped version + video caption
    <name>.srt  - subtitle file you can drop into CapCut / Premiere / Resolve
"""

from __future__ import annotations

import argparse
import re
import sys
import tempfile
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

OUTPUT_DIR = Path(__file__).parent / "transcripts"
DEFAULT_MODEL = "small"
MODEL_CHOICES = ["tiny", "base", "small", "medium", "large-v3"]

_model_cache: dict[str, object] = {}


@dataclass
class Segment:
    start: float
    end: float
    text: str


@dataclass
class Result:
    source: str
    title: str = ""
    creator: str = ""
    caption: str = ""
    duration: float = 0.0
    language: str = ""
    segments: list[Segment] = field(default_factory=list)
    txt_path: Path | None = None
    srt_path: Path | None = None

    @property
    def text(self) -> str:
        return " ".join(s.text for s in self.segments).strip()


# --------------------------------------------------------------------------- #
# Step 1: get the audio
# --------------------------------------------------------------------------- #

def is_url(source: str) -> bool:
    return bool(re.match(r"^https?://", source.strip(), re.I))


def download_audio(url: str, workdir: Path, cookies_from_browser: str | None = None):
    """Download the video's audio with yt-dlp. Returns (file_path, metadata)."""
    import yt_dlp

    opts = {
        "format": "bestaudio/best",
        "outtmpl": str(workdir / "%(id)s.%(ext)s"),
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
    }
    if cookies_from_browser:
        # Lets yt-dlp use your logged-in browser session (needed for many Instagram links).
        opts["cookiesfrombrowser"] = (cookies_from_browser,)

    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=True)
        if info.get("_type") == "playlist" and info.get("entries"):
            info = info["entries"][0]
        path = Path(ydl.prepare_filename(info))

    if not path.exists():  # extension can differ after download
        matches = list(workdir.glob(f"{info.get('id', '*')}.*"))
        if not matches:
            raise RuntimeError("Download finished but no file was found.")
        path = matches[0]
    return path, info


# --------------------------------------------------------------------------- #
# Step 2: transcribe
# --------------------------------------------------------------------------- #

def load_model(size: str):
    if size not in _model_cache:
        from faster_whisper import WhisperModel

        print(f"Loading Whisper '{size}' model (first time downloads it, then it's cached)...",
              file=sys.stderr)
        _model_cache[size] = WhisperModel(size, device="auto", compute_type="int8")
    return _model_cache[size]


def transcribe_file(path: Path, model_size: str = DEFAULT_MODEL, language: str | None = None):
    model = load_model(model_size)
    segments, info = model.transcribe(
        str(path),
        language=language or None,
        vad_filter=True,  # skips silence / music-only gaps
        beam_size=5,
    )
    out = [Segment(s.start, s.end, s.text.strip()) for s in segments if s.text.strip()]
    return out, info.language


# --------------------------------------------------------------------------- #
# Step 3: save
# --------------------------------------------------------------------------- #

def _ts(seconds: float, srt: bool = False) -> str:
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    if srt:
        return f"{h:02}:{m:02}:{s:02},{ms:03}"
    return f"{h:02}:{m:02}:{s:02}" if h else f"{m:02}:{s:02}"


def to_srt(segments: list[Segment]) -> str:
    blocks = []
    for i, s in enumerate(segments, 1):
        blocks.append(f"{i}\n{_ts(s.start, True)} --> {_ts(s.end, True)}\n{s.text}\n")
    return "\n".join(blocks)


def to_txt(r: Result) -> str:
    lines = [
        f"Source:   {r.source}",
        f"Title:    {r.title}" if r.title else None,
        f"Creator:  {r.creator}" if r.creator else None,
        f"Length:   {_ts(r.duration)}" if r.duration else None,
        f"Language: {r.language}" if r.language else None,
        f"Created:  {datetime.now():%Y-%m-%d %H:%M}",
        "",
        "TRANSCRIPT",
        "----------",
        r.text or "(No speech detected — this video may be music-only.)",
        "",
        "WITH TIMESTAMPS",
        "---------------",
        *[f"[{_ts(s.start)}] {s.text}" for s in r.segments],
    ]
    if r.caption:
        lines += ["", "ORIGINAL POST CAPTION", "---------------------", r.caption]
    return "\n".join(l for l in lines if l is not None) + "\n"


def _slug(text: str, limit: int = 50) -> str:
    text = re.sub(r"[^\w\s-]", "", text, flags=re.UNICODE).strip().lower()
    return re.sub(r"[\s_-]+", "-", text)[:limit].strip("-") or "video"


def save(r: Result, out_dir: Path = OUTPUT_DIR, base_name: str | None = None) -> Result:
    out_dir.mkdir(parents=True, exist_ok=True)
    base = base_name or f"{datetime.now():%Y-%m-%d}_{_slug(r.creator or 'unknown', 25)}_{_slug(r.title, 40)}"
    txt, srt = out_dir / f"{base}.txt", out_dir / f"{base}.srt"
    n = 2
    while txt.exists() or srt.exists():  # never overwrite an earlier transcript
        txt, srt = out_dir / f"{base}-{n}.txt", out_dir / f"{base}-{n}.srt"
        n += 1
    txt.write_text(to_txt(r), encoding="utf-8")
    srt.write_text(to_srt(r.segments), encoding="utf-8")
    r.txt_path, r.srt_path = txt, srt
    return r


# --------------------------------------------------------------------------- #
# The whole pipeline
# --------------------------------------------------------------------------- #

def process(source: str, model_size: str = DEFAULT_MODEL, language: str | None = None,
            cookies_from_browser: str | None = None, out_dir: Path = OUTPUT_DIR) -> Result:
    source = source.strip()
    r = Result(source=source)

    with tempfile.TemporaryDirectory() as tmp:
        if is_url(source):
            print(f"Downloading {source} ...", file=sys.stderr)
            path, info = download_audio(source, Path(tmp), cookies_from_browser)
            r.title = (info.get("title") or "").strip()
            r.creator = (info.get("uploader") or info.get("channel") or info.get("uploader_id") or "").strip()
            r.caption = (info.get("description") or "").strip()
            r.duration = float(info.get("duration") or 0)
        else:
            path = Path(source).expanduser()
            if not path.exists():
                raise FileNotFoundError(f"Not a link and no such file: {source}")
            r.title = path.stem

        print("Transcribing ...", file=sys.stderr)
        r.segments, r.language = transcribe_file(path, model_size, language)
        if not r.duration and r.segments:
            r.duration = r.segments[-1].end

    if not r.title or r.title == r.caption:
        # TikTok often uses the caption as the title; keep a short version for the filename.
        r.title = (r.text or r.caption or "video")[:60]
    return save(r, out_dir)


def friendly_error(e: Exception) -> str:
    msg = str(e)
    low = msg.lower()
    if "instagram" in low and any(k in low for k in ("login", "cookies", "rate", "private", "empty media")):
        return ("Instagram blocked the download. Log into instagram.com in your browser, then run again "
                "with --cookies chrome (or safari / firefox / edge).")
    if "private" in low:
        return "That video is private or unavailable."
    if "unsupported url" in low:
        return "That link isn't a supported video link. Copy the link from the Share button and try again."
    if any(k in low for k in ("unable to connect", "connection", "timed out", "getaddrinfo", "network")):
        return "Couldn't reach the site. Check your internet connection and try again."
    if "unable to extract" in low or "unable to download webpage" in low:
        return ("The site changed how it serves videos. Update the downloader with: "
                "pip install -U yt-dlp  (or just re-run 'Start Transcriber').")
    return msg.splitlines()[0][:300]


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Transcribe TikTok / Instagram videos.")
    p.add_argument("sources", nargs="*", help="Video links or local video files")
    p.add_argument("--file", "-f", help="Text file with one link per line")
    p.add_argument("--model", "-m", default=DEFAULT_MODEL, choices=MODEL_CHOICES,
                   help=f"Accuracy vs speed (default: {DEFAULT_MODEL}). 'medium' is more accurate, slower.")
    p.add_argument("--language", "-l", help="Force a language code, e.g. en, es, zh. Default: auto-detect.")
    p.add_argument("--cookies", "-c", metavar="BROWSER",
                   help="Use your logged-in browser for Instagram: chrome, safari, firefox, edge, brave")
    p.add_argument("--out", "-o", default=str(OUTPUT_DIR), help="Folder to save transcripts in")
    args = p.parse_args(argv)

    sources = list(args.sources)
    if args.file:
        sources += [l.strip() for l in Path(args.file).read_text().splitlines()
                    if l.strip() and not l.strip().startswith("#")]
    if not sources:
        p.print_help()
        return 1

    failures = 0
    for src in sources:
        try:
            r = process(src, args.model, args.language, args.cookies, Path(args.out))
            print(f"\n=== {r.creator or r.title} ===\n{r.text}\n\nSaved: {r.txt_path}\n       {r.srt_path}\n")
        except Exception as e:  # keep going through the batch
            failures += 1
            print(f"\nFAILED: {src}\n  {friendly_error(e)}\n", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
