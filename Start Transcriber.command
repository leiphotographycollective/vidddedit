#!/bin/bash
# Double-click this file on a Mac to start the transcriber.
# First run sets everything up (a few minutes). After that it opens straight away.
cd "$(dirname "$0")" || exit 1

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 isn't installed. Install it from https://www.python.org/downloads/ and try again."
  read -r -p "Press Enter to close."; exit 1
fi

if [ ! -d .venv ]; then
  echo "First-time setup: installing what the transcriber needs..."
  python3 -m venv .venv || { read -r -p "Setup failed. Press Enter to close."; exit 1; }
fi

# shellcheck disable=SC1091
source .venv/bin/activate
# Always pull the newest downloader: TikTok/Instagram change often and old versions break.
pip install -q --upgrade pip
pip install -q --upgrade -r requirements.txt || { read -r -p "Install failed. Press Enter to close."; exit 1; }

python app.py
