#!/usr/bin/env bash
# Build and (re)start the statistics server's container. Run it in the main checkout after a merge that changes
# backend/ or compose.yaml. The image is built first, so the server is away for a few seconds only.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose build
db=backend/data/stats.sqlite3
if [ -f "$db" ]; then
  # a consistent copy, also while the server is writing
  python3 -c 'import sqlite3, sys; a = sqlite3.connect(sys.argv[1]); b = sqlite3.connect(sys.argv[2]); a.backup(b)' \
    "$db" "backend/data/stats.backup-$(date +%F-%H%M%S).sqlite3"
fi
docker compose up -d --wait --wait-timeout 60
docker compose ps
