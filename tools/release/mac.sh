#!/bin/zsh
# The Mac installer for a release: universal (Apple silicon + Intel), signed with the
# Developer ID in this Mac's keychain, notarised by Apple, stapled, and checked the way
# Gatekeeper checks a download. See RELEASE.md.
#
#   tools/release/mac.sh            from a clean checkout of the release tag
#   tools/release/mac.sh --untagged a test build of any clean commit (never publish it)
#
# Needs: the "Developer ID Application" certificate, and a notarytool profile named
# dunnelearn-notary (made once with `xcrun notarytool store-credentials dunnelearn-notary`).
# Nothing here prints or stores a password.
set -euo pipefail
cd "$(dirname "$0")/../.."
UNTAGGED=0; [ "${1:-}" = "--untagged" ] && UNTAGGED=1

fail() { echo "✗ $*" >&2; exit 1; }
step() { echo "• $*"; }

V=$(node -p "require('./package.json').version")
node tools/release/version.mjs >/dev/null || fail "the version files disagree: node tools/release/version.mjs"
[ -z "$(git status --porcelain)" ] || fail "the working tree isn't clean"
COMMIT=$(git rev-parse --short HEAD)
if [ "$UNTAGGED" = 0 ]; then
  [ "$(git tag --points-at HEAD)" = "v$V" ] || fail "HEAD isn't tagged v$V (or use --untagged for a test build)"
fi
tools/release/check-public.sh --need-words || fail "the source isn't fit to publish"
FREE_KB=$(df -k "$HOME" | awk 'NR==2 {print $4}')
[ "$FREE_KB" -gt 4000000 ] || fail "less than 4 GB free on the internal disk"

ID=$(security find-identity -v -p codesigning | awk '/Developer ID Application/ {print $2; exit}')
[ -n "$ID" ] || fail "no Developer ID Application certificate in the keychain"
xcrun notarytool history --keychain-profile dunnelearn-notary >/dev/null 2>&1 \
  || fail "no notarytool profile 'dunnelearn-notary' (xcrun notarytool store-credentials dunnelearn-notary)"

TARGET="${CARGO_TARGET_DIR:-$HOME/.cache/dunnelearn/target}"
DMG="$TARGET/universal-apple-darwin/release/bundle/dmg/DunneLearn_${V}_universal.dmg"
rm -f "$DMG"

step "Building DunneLearn $V ($COMMIT), universal, signed"
npm test >/dev/null || fail "npm test failed"
APPLE_SIGNING_IDENTITY="$ID" npm run app:bundle -- --target universal-apple-darwin --bundles app,dmg
[ -f "$DMG" ] || fail "no DMG at $DMG"

step "Looking for this Mac's paths and private words in the built app"
tools/release/check-built.sh --need-words "$DMG" || fail "the built app holds private details; nothing was sent to Apple"

step "Notarising (a few minutes)"
OUT=$(xcrun notarytool submit "$DMG" --keychain-profile dunnelearn-notary --wait)
echo "$OUT" | grep -E "id:|status:" | head -3
echo "$OUT" | grep -q "status: Accepted" || fail "Apple didn't accept it (xcrun notarytool log <id> --keychain-profile dunnelearn-notary)"

step "Stapling and checking"
xcrun stapler staple "$DMG"
xcrun stapler validate "$DMG"
spctl -a -t open --context context:primary-signature -v "$DMG" 2>&1 | grep -q "accepted" || fail "Gatekeeper refuses the DMG"

OUTDIR="$HOME/DunneLearn-Releases/$V/macos"
[ "$UNTAGGED" = 1 ] && OUTDIR="$HOME/DunneLearn-Releases/test-$COMMIT/macos"
mkdir -p "$OUTDIR"
NAME="DunneLearn-$V-macos-universal.dmg"
cp "$DMG" "$OUTDIR/$NAME"
( cd "$OUTDIR" && shasum -a 256 "$NAME" > "$NAME.sha256" )
printf 'DunneLearn %s\ncommit %s\nbuilt %s\nsigned %s\n' "$V" "$(git rev-parse HEAD)" "$(date -u +%FT%TZ)" "$ID" > "$OUTDIR/BUILD.txt"
step "Done: $OUTDIR/$NAME"
cat "$OUTDIR/$NAME.sha256"
