#!/usr/bin/env bash
# Renders DunneLearn's icon set from one source SVG (DunneCorp ui.md §1).
# Needs rsvg-convert (macOS: brew install librsvg) and the Tauri CLI (cargo tauri, or npx tauri).
# The PNG/ICNS/ICO files are committed, so a build never needs these tools.
set -euo pipefail
cd "$(dirname "$0")/../.."
node tools/icon/build-icon-svg.mjs
rsvg-convert -w 1024 -h 1024 assets/app-icon.svg -o assets/app-icon-1024.png
if command -v cargo-tauri >/dev/null 2>&1; then TAURI="cargo tauri"; else TAURI="npx tauri"; fi
$TAURI icon assets/app-icon-1024.png -o src-tauri/icons
# iOS: one 1024 px icon per look (light, dark, tinted); Xcode makes the sizes. This replaces
# the set `tauri icon` writes there, which has the macOS rounded corners.
SET=src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset
if [ -d "$(dirname "$SET")" ]; then
  rm -rf "$SET" && mkdir -p "$SET"
  rsvg-convert -w 1024 -h 1024 assets/app-icon-ios.svg -o "$SET/AppIcon-1024.png"
  rsvg-convert -w 1024 -h 1024 assets/app-icon-ios-dark.svg -o "$SET/AppIcon-1024-dark.png"
  rsvg-convert -w 1024 -h 1024 assets/app-icon-ios-tinted.svg -o "$SET/AppIcon-1024-tinted.png"
  cp tools/icon/ios-appicon-contents.json "$SET/Contents.json"
fi
cp src-tauri/icons/32x32.png static/favicon-32.png
cp assets/app-icon.svg static/app-icon.svg   # the splash and the favicon
echo "Icon set rendered."
