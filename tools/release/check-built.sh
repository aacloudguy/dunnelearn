#!/bin/bash
# Refuses a built app that holds the builder's own details: home folders, disks, private
# addresses, private words. check-public.sh reads the source; this reads what is shipped.
#
#   tools/release/check-built.sh [--need-words] <program | folder | .app | .dmg | .ipa | .deb>
#
# An AppImage or a Windows installer is compressed: give it the program inside
# (target/release/dunnelearn or dunnelearn.exe). GitHub's own `runner` folders are fine, and
# so is the name on the Apple certificate, which every signed app shows.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/private-words.sh"
NEED=0; [ "${1:-}" = "--need-words" ] && { NEED=1; shift; }
ITEM="${1:?give the built app or program}"
[ -e "$ITEM" ] || { echo "✗ no $ITEM" >&2; exit 1; }

TMP=$(mktemp -d)
MOUNTED=0
cleanup() { [ "$MOUNTED" = 1 ] && hdiutil detach "$TMP/dmg" >/dev/null 2>&1; rm -rf "$TMP"; }
trap cleanup EXIT
case "$ITEM" in
  *.dmg) mkdir "$TMP/dmg"; hdiutil attach -nobrowse -readonly -mountpoint "$TMP/dmg" "$ITEM" >/dev/null; MOUNTED=1; DIR="$TMP/dmg" ;;
  *.ipa) mkdir "$TMP/ipa"; unzip -q "$ITEM" -d "$TMP/ipa"; DIR="$TMP/ipa" ;;
  *.deb) mkdir "$TMP/deb"; cp "$ITEM" "$TMP/deb.deb"; (cd "$TMP/deb" && ar x ../deb.deb && for t in *.tar.*; do tar -xf "$t"; rm "$t"; done); DIR="$TMP/deb" ;;
  *.AppImage|*-setup.exe) echo "✗ $ITEM is compressed: check the program it was made from" >&2; exit 1 ;;
  *) DIR="$ITEM" ;;
esac

# Everything in one stream, twice: as it is (all architectures), and without NUL bytes
# (Windows' UTF-16). One finding per line, each once.
export LC_ALL=C
find "$DIR" -type f -exec cat {} + > "$TMP/all"
tr -d '\000' < "$TMP/all" > "$TMP/all16"
look() { # look <grep options…>
  { grep -a -o -i "$@" "$TMP/all" || true; } > "$TMP/hits" &
  { grep -a -o -i "$@" "$TMP/all16" || true; } > "$TMP/hits16"
  wait
  cat "$TMP"/hits* | sort -u; rm -f "$TMP"/hits*
}

fail=0
paths=$(look -E -e '/User[s]/[a-z0-9._-]+' -e '/Volume[s]/[a-z0-9._-]+' -e '/home/[a-z0-9._-]+/' -e '[a-z]:\\Users\\[a-z0-9._-]+' \
          -e '(^|[^0-9.])10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}([^0-9.]|$)' \
        | grep -v -i -E '^(/User[s]/|/home/|[a-z]:\\Users\\)runner(admin)?/?$' || true)
[ -n "$paths" ] && { echo "✗ paths or addresses in $ITEM:"; echo "$paths" | head -10 | sed 's/^/    /'; fail=1; }

need_words "$NEED"
signer=""
if command -v codesign >/dev/null; then
  app=$(find "$DIR" -maxdepth 3 -name '*.app' -type d | head -1)
  [ -n "$app" ] && signer=$(codesign -dvv "$app" 2>&1 | sed -nE 's/^Authority=[^:]+: (.+) \([A-Z0-9]+\)$/\1/p' | head -1)
fi
private_words built | { grep -v -x -F -e "${signer:-(unsigned)}" || true; } > "$TMP/words"
if [ -s "$TMP/words" ]; then
  while IFS= read -r w; do
    echo "✗ a private word (${#w} letters, starts with '${w:0:2}') in $ITEM"; fail=1
  done < <(look -F -f "$TMP/words" | tr '[:upper:]' '[:lower:]' | sort -u)
fi

if [ "$fail" = 0 ]; then echo "✓ nothing private in $(basename "$ITEM")"; else exit 1; fi
