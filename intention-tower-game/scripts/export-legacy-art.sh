#!/usr/bin/env bash
set -euo pipefail

# Only former public paths. Never overwrite the current pack's manifests.
archive=${1:?Usage: bash scripts/export-legacy-art.sh /path/to/legacy-art.zip}
if [[ "$archive" != /* ]]; then archive="$PWD/$archive"; fi
if [[ -e "$archive" ]]; then
  echo "Output already exists: $archive" >&2
  exit 1
fi
pack=mods/gpt-image-2-pack
git -C "$(git rev-parse --show-toplevel)" archive --format=zip -0 --output="$archive" \
  demo-2026-12-27-lab:intention-tower-game/public \
  "$pack/backgrounds" "$pack/portraits" \
  "$pack/sideview/"{researcher,student-male,teacher}-atlas.png \
  "$pack/sideview/animals/"{cat,dog,gosling}-atlas.png \
  "$pack/sprites/"{cat,dog,gosling}.png
