#!/bin/zsh
# Start the TypeScript dev server (npm run dev). API keys: one already exported in this
# shell, else the one saved with dev/set-api-key.command (the app's ⚙ → API keys uses the same names).
# Nothing here prints a key.
cd "$(dirname "$0")/.."
keychain() { security find-generic-password -a "$USER" -s "$1" -w 2>/dev/null; }
if [ -z "$ANTHROPIC_API_KEY" ]; then
  KEY=$(keychain dunnelearn-anthropic-api-key)
  [ -n "$KEY" ] && export ANTHROPIC_API_KEY="$KEY"
fi
if [ -z "$GEMINI_API_KEY" ]; then
  KEY=$(keychain dunnelearn-gemini-api-key)
  [ -n "$KEY" ] && export GEMINI_API_KEY="$KEY"
fi
unset KEY
exec node --disable-warning=ExperimentalWarning dev/server.ts
