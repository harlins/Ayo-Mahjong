#!/usr/bin/env bash
# Update the development preview at demo.devoutsys.com/mahjong/ (production is GitHub Pages: deploy-pages.sh).
# Run it in the development worktree: the server serves that worktree's frontend/dist-standalone (STANDALONE_DIR).
# Each build goes to a new folder first and is swapped in with a rename, so dist-standalone/ always holds a
# complete build (a plain `npm run build` empties the folder first, and a page opened during those seconds
# gets a 404). The server picks the new files up without a restart.
set -euo pipefail
cd "$(dirname "$0")/../frontend"
npx tsc -b
# only the standalone build: it is the game at /mahjong/ (the Python server build is archived)
npx vite build --mode standalone --outDir dist-standalone.next --emptyOutDir
for d in dist-standalone; do
  rm -rf "$d.old"
  if [ -d "$d" ]; then mv "$d" "$d.old"; fi
  mv "$d.next" "$d"
  rm -rf "$d.old"
done
echo "demo.devoutsys.com/mahjong/ updated: $(ls dist-standalone/assets | tr '\n' ' ')"
