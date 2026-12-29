#!/bin/bash
# Refuses a tree that isn't fit to publish: private words, local paths, personal data.
# Usage: tools/release/check-public.sh [--need-words] [git folder]   (default: this repository)
# It checks what git tracks (staged or committed), itself included. Run it before every
# public push; export-public.sh runs it on the exported tree. The publisher's own private
# words come from a file outside the repository (private-words.sh); --need-words insists on it.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/private-words.sh"
NEED=0; [ "${1:-}" = "--need-words" ] && { NEED=1; shift; }
cd "${1:-$HERE/../..}"

fail=0
bad() { echo "✗ $1"; fail=1; }
# Files holding a pattern (case-insensitive), with extra git grep arguments.
holding() { git grep -l -I -i "$@" || true; }

# Files that must never be published.
private=$(git ls-files | grep -E '^data/|\.sqlite3(-.*)?$|^\.env(\..*)?$|^\.claude/|^docs/report/' || true)
[ -n "$private" ] && bad "private files: $(echo $private)"

# Paths, addresses and keys that must not appear. The [brackets] keep each pattern from
# matching its own line here.
for p in '/User[s]/' '/Volume[s]/' '(^|[^0-9.])10[.][0-9]+[.][0-9]+[.][0-9]+([^0-9.]|$)' \
         '@(gmail|googlemail|icloud|me|mac|outlook|hotmail|live|yahoo|gmx|proton|protonmail)[.][a-z]' \
         'sk-an[t]-[a-z0-9_-]{20}' 'AIz[a][a-z0-9_-]{30}'; do
  hits=$(holding -E -e "$p" -- .)
  [ -n "$hits" ] && bad "'$p' in: $(echo $hits)"
done

# The publisher's own words. Only the file names are shown.
need_words "$NEED"
while IFS= read -r w; do
  [ -n "$w" ] || continue
  hits=$(holding -F -e "$w" -- .)
  [ -n "$hits" ] && bad "a private word in: $(echo $hits)"
done < <(private_words source)

# The Apple team ID only in the signing configuration.
hits=$(holding -E -e 'G3RLJWV32[7]' -- . ':(exclude)src-tauri/tauri.conf.json' ':(exclude)src-tauri/gen/apple/')
[ -n "$hits" ] && bad "Apple team ID outside the signing config: $(echo $hits)"

if [ "$fail" = 0 ]; then echo "✓ fit to publish ($(git ls-files | wc -l | tr -d ' ') files)"; else exit 1; fi
