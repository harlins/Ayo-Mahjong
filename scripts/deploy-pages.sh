#!/usr/bin/env bash
# Production: put the standalone game on GitHub Pages (https://harlins.github.io/Ayo-Mahjong/). Builds it from
# this checkout and force-pushes the result as the only commit of the gh-pages branch (Pages serves that
# branch). Run it in the main checkout after a merge. The build reports its usage statistics to the server at
# demo.devoutsys.com (VITE_STATS_URL), so /mahjong/stats counts it as app "ext:harlins.github.io".
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
remote="$(git -C "$root" remote get-url origin)"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
cd "$root/frontend"
npx tsc -b
VITE_STATS_URL=https://demo.devoutsys.com/mahjong/ext/api/stats \
  npx vite build --mode standalone --outDir "$out/site" --emptyOutDir
touch "$out/site/.nojekyll" # plain static files: no Jekyll processing
cd "$out/site"
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C "$root" config user.name)" -c user.email="$(git -C "$root" config user.email)" \
  commit -q -m "GitHub Pages build of $(git -C "$root" rev-parse --short HEAD)"
git push -q -f "$remote" gh-pages
echo "GitHub Pages updated from $(git -C "$root" rev-parse --short HEAD): https://harlins.github.io/Ayo-Mahjong/"
