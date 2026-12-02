#!/bin/bash
# Builds the two LMS images for the shared production host from one commit, with the same recipe as the live release.
#
#   bash tools/deploy/images/build-images.sh [<commit>]
#
# The commit defaults to HEAD. The result is two local images, lms-api-local and lms-web-local. To build just one
# image, set ONLY=api or ONLY=web (for example when only the web app changed).
#
# Steps:
# 1. Make a clean checkout of the commit (git worktree) and build backend.jar with Maven. Tests are skipped; the
#    backend has none.
# 2. Assemble the web root: index.html and src/ from that commit, with LF line endings in text files. Add
#    <script>window.WE360_API_BASE = "/api";</script> before src/app.js. In production the app calls the API on its
#    own origin, and the gateway routes /api/* to the api container. Every script and stylesheet URL is then
#    versioned with ?v=<sha>, so cached files from an earlier release are never mixed in.
# 3. Build both images for linux/amd64 from api.Dockerfile and web.Dockerfile, whose base images are pinned by
#    digest. Provenance and SBOM attestations are turned off, so each result is a single-platform image like the
#    live ones.
#
# Pushing and deploying are separate, deliberate steps:
# - push to ECR workeasy360/lms/api and workeasy360/lms/web, tagged with the 12-character SHA;
# - deploy the images by digest with the SSM document WE360-Deploy-lms.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
HERE="$ROOT/tools/deploy/images"
SHA=$(git -C "$ROOT" rev-parse "${1:-HEAD}^{commit}")
OUT=$(mktemp -d); WT="$OUT/checkout"
git -C "$ROOT" worktree add -q --detach "$WT" "$SHA"
trap 'git -C "$ROOT" worktree remove --force "$WT" >/dev/null 2>&1 || true; rm -rf "$OUT"' EXIT

IMAGES=${ONLY:-api web}
if [[ " $IMAGES " == *" api "* ]]; then
  echo "== backend.jar from ${SHA:0:12}"
  if [ -f "$ROOT/tools/env.sh" ]; then . "$ROOT/tools/env.sh"; fi   # portable JDK/Maven on this PC, when present
  ( cd "$WT/backend" && mvn -q -B -DskipTests package )
  mkdir -p "$OUT/api"
  cp "$WT/backend/target/backend.jar" "$OUT/api/backend.jar"
fi

echo "== web root from ${SHA:0:12}"
mkdir -p "$OUT/web/frontend"
cp -R "$WT/index.html" "$WT/src" "$OUT/web/frontend/"
find "$OUT/web/frontend" -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' \) \
  -exec sed -i 's/\r$//' {} +
sed -i 's|^<script type="module" src="/src/app.js"></script>$|<script>window.WE360_API_BASE = "/api";</script>\n&|' \
  "$OUT/web/frontend/index.html"
if [ "$(grep -c '^<script>window.WE360_API_BASE = "/api";</script>$' "$OUT/web/frontend/index.html")" != 1 ]; then
  echo "could not set the API base in index.html" >&2; exit 1
fi
# Every script and stylesheet URL carries the release (?v=<sha>). Browsers and Cloudflare then treat each release's
# files as new files, and never mix them with files cached for an earlier release. index.html loads app.js and the
# stylesheets with ?v=, and an import map gives every module the same ?v=, including modules imported by relative path.
V=${SHA:0:12}
MAP=$(cd "$OUT/web/frontend" && find src -name '*.js' | LC_ALL=C sort \
  | awk -v v="$V" 'BEGIN { printf "{\"imports\":{" } { printf "%s\"/%s\":\"/%s?v=%s\"", (NR > 1 ? "," : ""), $0, $0, v } END { printf "}}" }')
sed -i 's#^<script type="module" src="/src/app.js"></script>$#<script type="importmap">'"$MAP"'</script>\n<script type="module" src="/src/app.js?v='"$V"'"></script>#' \
  "$OUT/web/frontend/index.html"
sed -i -E 's#(href="/src/styles/[^"?]+\.css)"#\1?v='"$V"'"#g' "$OUT/web/frontend/index.html"
JS_FILES=$(cd "$OUT/web/frontend" && find src -name '*.js' | wc -l)
if [ "$(grep -c '^<script type="importmap">' "$OUT/web/frontend/index.html")" != 1 ] \
  || [ "$(grep -c "src=\"/src/app.js?v=$V\"" "$OUT/web/frontend/index.html")" != 1 ] \
  || [ "$(grep -o '?v=' <<<"$MAP" | wc -l)" != "$JS_FILES" ] \
  || grep -qE 'href="/src/styles/[^"?]+\.css"' "$OUT/web/frontend/index.html"; then
  echo "could not version the script and stylesheet URLs in index.html" >&2; exit 1
fi

for img in $IMAGES; do
  echo "== lms-$img-local"
  docker build --platform linux/amd64 --provenance=false --sbom=false -q \
    --label "org.opencontainers.image.revision=$SHA" \
    --label "org.opencontainers.image.source=https://github.com/WorkEasy360/workeasy360LMS" \
    -f "$HERE/$img.Dockerfile" -t "lms-$img-local" "$OUT/$img"
done
echo "built $(for i in $IMAGES; do printf 'lms-%s-local ' "$i"; done)from $SHA"
