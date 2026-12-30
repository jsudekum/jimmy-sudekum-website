#!/bin/zsh -l
cd -- "${0:A:h}" || exit 1
if ! command -v node >/dev/null; then echo "This needs Node.js 22 or newer. See https://nodejs.org/"; exit 1; fi
NAME=$(scutil --get LocalHostName)
IP=$(ipconfig getifaddr en0 || ipconfig getifaddr en1)
echo "\nOn your iPad (same Wi-Fi), open Safari and go to:\n\n   http://$NAME.local:4174\n"
[[ -n $IP ]] && echo "If that does not load, try:  http://$IP:4174\n"
echo "Close this window when you are done.\n"
HOST=0.0.0.0 PORT=4174 exec node server.mjs
