#!/bin/bash
# Makes the public repository's first commit from this one: the files of HEAD, without
# the history, in a new folder. It never pushes; that is a separate, deliberate step.
#
#   tools/release/export-public.sh --author "Name <email>" [folder]
#
# The folder (default ~/DunneLearn-public) must not exist yet. The commit is checked
# with check-public.sh first.
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC=$(pwd)

AUTHOR=""
DEST="$HOME/DunneLearn-public"
while [ $# -gt 0 ]; do
  case "$1" in
    --author) AUTHOR="$2"; shift 2 ;;
    *) DEST="$1"; shift ;;
  esac
done
fail() { echo "✗ $*" >&2; exit 1; }
[[ "$AUTHOR" =~ ^[^\<]+\ \<[^\>]+\>$ ]] || fail 'give --author "Name <email>"'
[ ! -e "$DEST" ] || fail "$DEST already exists"
[ -z "$(git status --porcelain)" ] || fail "the working tree isn't clean"
node tools/release/version.mjs >/dev/null || fail "the version files disagree"
V=$(node -p "require('./package.json').version")
HEAD=$(git rev-parse --short HEAD)

mkdir -p "$DEST"
git archive HEAD | tar -x -C "$DEST"
cd "$DEST"
git init -q -b main
git add -A
"$SRC/tools/release/check-public.sh" --need-words "$DEST"
NAME="${AUTHOR% <*}"; EMAIL="${AUTHOR##*<}"; EMAIL="${EMAIL%>}"
GIT_AUTHOR_NAME="$NAME" GIT_AUTHOR_EMAIL="$EMAIL" GIT_COMMITTER_NAME="$NAME" GIT_COMMITTER_EMAIL="$EMAIL" \
  git commit -q -m "DunneLearn $V"
echo "• $DEST: one commit, DunneLearn $V (from $HEAD), $(git ls-files | wc -l | tr -d ' ') files"
echo "  Nothing was pushed. Look it over, then see RELEASE.md and AGENTS.md before publishing."
