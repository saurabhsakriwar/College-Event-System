#!/usr/bin/env bash
# macOS / Linux helper: install dependencies on the first run, then start the API.
set -e
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
npm start
