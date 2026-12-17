#!/usr/bin/env bash
# Rebuild the live frontend without a white screen for players: each build goes to a new folder first and is
# swapped in with a rename, so dist-standalone/ always holds a complete build (a plain `npm run build`
# empties the folder first, and a page opened during those seconds gets a 404).
# Run it in the live checkout (main), after merging. The server picks the new files up without a restart.
set -euo pipefail
cd "$(dirname "$0")/../frontend"
npx tsc -b
# only the standalone build: it is the game at /mahjong/ and /mahjong/ts/ (the Python server build is archived)
npx vite build --mode standalone --outDir dist-standalone.next --emptyOutDir
for d in dist-standalone; do
  rm -rf "$d.old"
  if [ -d "$d" ]; then mv "$d" "$d.old"; fi
  mv "$d.next" "$d"
  rm -rf "$d.old"
done
echo "live frontend updated: $(ls dist-standalone/assets | tr '\n' ' ')"
