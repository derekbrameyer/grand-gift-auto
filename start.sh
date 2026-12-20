#!/bin/bash
# Double-click to start GGA6. Release zips bring their own Node in runtime/; a git checkout uses the installed one.
cd "$(dirname "$0")" || exit 1

NODE=node
[ -x runtime/bin/node ] && NODE="$PWD/runtime/bin/node"
if [ "$NODE" = node ] && ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Node.js isn't installed, and this copy doesn't include it."
  echo "  Easiest fix: download the Linux zip from the Releases page, which needs nothing else."
  echo "  Or install the LTS version from nodejs.org, then open this file again."
  (xdg-open "https://nodejs.org/en/download" >/dev/null 2>&1 || true)
  read -n 1 -s -r -p "  Press any key to close."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "  First run: setting things up. This takes a minute..."
  npm install --omit=dev --no-audit --no-fund || { echo "  Setup failed. Check your internet and try again."; read -n 1 -s -r; exit 1; }
fi

echo "  Starting GGA6. The TV screen opens in your browser in a moment."
echo "  Keep this window open during the party. Close it to stop the app."
(sleep 3; (xdg-open "http://localhost:3000/tv?host=1" >/dev/null 2>&1 || true)) &
"$NODE" server/index.js
