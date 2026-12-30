#!/bin/zsh -l
cd -- "${0:A:h}" || exit 1
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  echo "This preview needs Node.js 22 or newer. See https://nodejs.org/"
  exit 1
fi
export HOST=127.0.0.1 PORT=4173
if curl -fsS --max-time 2 http://127.0.0.1:4173/ 2>/dev/null | grep -q 'Jimmy Sudekum | Editor'; then
  open http://127.0.0.1:4173/
  exit 0
fi
( for step in {1..30}; do
    sleep 0.15
    if curl -fsS --max-time 1 http://127.0.0.1:4173/ 2>/dev/null | grep -q 'Jimmy Sudekum | Editor'; then
      open http://127.0.0.1:4173/
      break
    fi
  done ) &
exec node server.mjs
