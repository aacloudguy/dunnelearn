#!/bin/zsh
# Saves a Claude (Anthropic) or Gemini (Google) API key in your Mac's Keychain for DunneLearn.
# The key is never written to a file in this folder, and nothing here shows it on screen.
echo ""
echo "DunneLearn: save an API key in your Keychain."
echo ""
echo "  1  Claude  (get a key at https://console.anthropic.com → API Keys; it starts with sk-ant-)"
echo "  2  Gemini  (get a key at https://aistudio.google.com → Get API key)"
echo ""
read -k1 "CHOICE?Which one? Press 1 or 2: "
echo ""
case "$CHOICE" in
  1) SERVICE=dunnelearn-anthropic-api-key; LABEL="DunneLearn Anthropic API key"; NAME=Claude ;;
  2) SERVICE=dunnelearn-gemini-api-key; LABEL="DunneLearn Gemini API key"; NAME=Gemini ;;
  *) echo "Nothing was saved."; read -k1 "?Press any key to close."; exit 1 ;;
esac
echo ""
echo "macOS will ask you to type (paste) the $NAME key twice; nothing shows on screen as you type."
echo ""
if security add-generic-password -U -a "$USER" -s "$SERVICE" -l "$LABEL" -w; then
  echo ""
  echo "Saved. Restart DunneLearn, then choose $NAME in ⚙ Settings."
else
  echo ""
  echo "Nothing was saved."
fi
echo ""
read -k1 "?Press any key to close."
