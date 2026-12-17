#!/usr/bin/env bash
# Rebuild the live frontend without a white screen for players: each build goes to a new folder first and is
# swapped in with a rename, so dist/ and dist-standalone/ always hold a complete build (a plain `npm run build`
# empties the folder first, and a page opened during those seconds gets a 404).
# Run it in the live checkout (main), after merging. The server picks the new files up without a restart.
set -euo pipefail
cd "$(dirname "$0")/../frontend"
npx tsc -b
npx vite build --outDir dist.next --emptyOutDir
npx vite build --mode standalone --outDir dist-standalone.next --emptyOutDir
for d in dist dist-standalone; do
  rm -rf "$d.old"
  if [ -d "$d" ]; then mv "$d" "$d.old"; fi
  mv "$d.next" "$d"
  rm -rf "$d.old"
done
echo "live frontend updated: $(ls dist/assets | tr '\n' ' ')"
