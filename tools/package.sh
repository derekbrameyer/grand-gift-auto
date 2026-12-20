#!/usr/bin/env bash
# Builds the download-and-double-click zips: the app (minus spec material, see .gitattributes),
# its node_modules, and a portable Node for each platform. Output: dist/GGA6-<platform>.zip
# Usage: tools/package.sh [windows mac-arm mac-intel linux]   (default: all)
set -euo pipefail
cd "$(dirname "$0")/.."
NODE_LINE="${NODE_LINE:-22}"
PLATFORMS=("$@")
[ $# -eq 0 ] && PLATFORMS=(windows mac-arm mac-intel linux)

VERSION=$(curl -fsSL "https://nodejs.org/dist/latest-v${NODE_LINE}.x/SHASUMS256.txt" | grep -o "node-v[0-9.]*-linux-x64.tar.xz" | head -1 | sed 's/node-\(v[0-9.]*\)-.*/\1/')
echo "Node $VERSION"
BASE="https://nodejs.org/dist/$VERSION"
WORK=$(mktemp -d)
mkdir -p dist

# 1. the app tree, exactly what git archive gives (honours export-ignore), plus production deps
git archive --format=tar HEAD | tar -x -C "$WORK" --one-top-level=app
( cd "$WORK/app" && npm ci --omit=dev --no-audit --no-fund --ignore-scripts >/dev/null )
find "$WORK/app" -name '*.test.js' -delete
# CLI shims in node_modules/.bin are symlinks: the app never uses them, and Windows unzip tools choke on symlinks
rm -rf "$WORK/app/node_modules/.bin"; find "$WORK/app" -type l -delete
curl -fsSL "$BASE/SHASUMS256.txt" -o "$WORK/SHASUMS256.txt"

fetch() { # $1 = file name in the Node dist folder
  curl -fsSL "$BASE/$1" -o "$WORK/$1"
  ( cd "$WORK" && grep " $1\$" SHASUMS256.txt | sha256sum -c - >/dev/null ) || { echo "checksum failed for $1"; exit 1; }
}

for p in "${PLATFORMS[@]}"; do
  out="$WORK/GGA6"
  rm -rf "$out" && cp -r "$WORK/app" "$out" && mkdir -p "$out/runtime"
  case "$p" in
    windows)
      f="node-$VERSION-win-x64.zip"; fetch "$f"
      unzip -q "$WORK/$f" -d "$WORK/n" && cp "$WORK/n/node-$VERSION-win-x64/node.exe" "$out/runtime/" && cp "$WORK/n/node-$VERSION-win-x64/LICENSE" "$out/runtime/NODE-LICENSE"
      rm -rf "$WORK/n" "$out/start.sh" "$out/Start GGA6 (Mac).command" ;;
    mac-arm|mac-intel|linux)
      arch=$([ "$p" = mac-arm ] && echo darwin-arm64 || { [ "$p" = mac-intel ] && echo darwin-x64 || echo linux-x64; })
      f="node-$VERSION-$arch.tar.xz"; [ "${arch#darwin}" != "$arch" ] && f="node-$VERSION-$arch.tar.gz"
      fetch "$f"; mkdir -p "$WORK/n" && tar -xf "$WORK/$f" -C "$WORK/n"
      mkdir -p "$out/runtime/bin" && cp "$WORK/n/node-$VERSION-$arch/bin/node" "$out/runtime/bin/" && cp "$WORK/n/node-$VERSION-$arch/LICENSE" "$out/runtime/NODE-LICENSE"
      rm -rf "$WORK/n" "$out/Start GGA6 (Windows).bat"
      [ "$p" = linux ] && rm -f "$out/Start GGA6 (Mac).command" || rm -f "$out/start.sh" ;;
    *) echo "unknown platform $p"; exit 1 ;;
  esac
  cp tools/QUICKSTART.txt "$out/READ ME FIRST.txt"
  rm -f "dist/GGA6-$p.zip"
  ( cd "$WORK" && zip -qry "$OLDPWD/dist/GGA6-$p.zip" GGA6 )
  echo "dist/GGA6-$p.zip  $(du -h "dist/GGA6-$p.zip" | cut -f1)"
done
rm -rf "$WORK"
