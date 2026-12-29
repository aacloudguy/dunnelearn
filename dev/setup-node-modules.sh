#!/bin/zsh
# Keep node_modules on the internal disk (for developers). Run it instead of `npm install`.
#
# The project folder may live on a slow external drive, where Node takes 30+ s just to
# load the dev tools. So the packages are installed in
# ~/.local/share/dunnelearn/npm from a copy of package.json and package-lock.json, and the
# project gets a node_modules symlink to them.
#
# `npm install <package>` in the project replaces the symlink with a real folder (npm
# does that); it still works, only slowly. Run this script again afterwards.
set -e
cd "$(dirname "$0")/.."
DIR="$HOME/.local/share/dunnelearn/npm"

mkdir -p "$DIR"
cp package.json package-lock.json "$DIR/"
echo "Installing packages in $DIR …"
(cd "$DIR" && npm ci --no-audit --no-fund)

if [ -d node_modules ] && [ ! -L node_modules ]; then
  echo "Removing the project's own node_modules (slow on an external drive) …"
  # Finder or an editor may write into it meanwhile, so try a few times.
  for _ in 1 2 3; do rm -rf node_modules 2>/dev/null && break; sleep 1; done
fi
if [ -e node_modules ] && [ ! -L node_modules ]; then
  echo "Could not remove node_modules; close editors and Finder windows on it, then run this again." >&2
  exit 1
fi
ln -sfn "$DIR/node_modules" node_modules
echo "node_modules → $DIR/node_modules"
