# Video Transcriber

Paste a TikTok or Instagram link → get the full transcript and a caption file. Runs entirely on your own computer, so it's free and nothing is uploaded anywhere.

**What you get for each video** (saved in the `transcripts` folder):

- **`.txt`** — the clean transcript, a timestamped version, and the creator's original post caption.
- **`.srt`** — a caption file you can drop straight into CapCut, Premiere or DaVinci Resolve.

## How it works

1. **yt-dlp** (a free, widely used video downloader) grabs the audio from the link.
2. **Whisper** (OpenAI's free speech-to-text model) listens to it and writes out what's said. It runs on your laptop — no account, no API fees.

## Set up on a Mac (one time)

1. Download this folder to your Mac.
2. Double-click **`Start Transcriber.command`**.
   - If macOS says it's from an unidentified developer: right-click it → **Open** → **Open**.
   - If it says Python isn't installed: install it from [python.org](https://www.python.org/downloads/), then double-click again.
3. The first run takes a few minutes (it installs the tools and downloads the speech model, about 500 MB). After that it opens in seconds.

A page opens in your browser at `http://localhost:8765`. Paste links (one per line) and hit **Transcribe**.

## Accuracy setting

| Setting | Speed on a 60-second clip* | When to use |
|---|---|---|
| Fast | a few seconds | Quick look at what a video says |
| Balanced (default) | ~10–20 seconds | Most things |
| Accurate | ~30–60 seconds | Strong accents, mumbling, background music |

*Rough guide on a recent MacBook. Older machines will be slower.

## Instagram

TikTok links usually just work. Instagram often blocks downloads unless you're logged in. If you get an Instagram error:

1. Log into instagram.com in your normal browser.
2. On the transcriber page, set **Instagram login from** to that browser (Chrome, Safari, etc.).

This lets the downloader borrow your login — the same way your browser views the reel. Safari may ask for permission the first time.

## Using it from the terminal (optional)

```bash
python transcribe.py https://www.tiktok.com/@someone/video/123
python transcribe.py --file links.txt              # a list, one link per line
python transcribe.py my-video.mp4                  # a video already on your computer
python transcribe.py <link> --model medium --cookies chrome
```

## If something breaks

TikTok and Instagram change their sites often, which breaks downloaders. The launcher updates the downloader every time you start it, so closing and re-opening `Start Transcriber.command` fixes most problems.

Only transcribe videos you have a right to use — e.g. for research, your own content, or with permission.
