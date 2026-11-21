#!/bin/sh
# Packs the game as a zip anyone can play from their own computer, no server or domain:
# release/mahalle-tactics.zip with the built game in game/, double-click launchers for Mac and
# Windows (deploy/offline/) and a README in English and Turkish.
#   npm run package
set -eu
cd "$(dirname "$0")/.."
npm run build
rm -rf release
mkdir -p "release/Mahalle Tactics"
cp -R dist "release/Mahalle Tactics/game"
cp deploy/offline/serve.pl deploy/offline/serve.ps1 deploy/offline/README.txt \
  "deploy/offline/Start Mahalle Tactics (Mac).command" "deploy/offline/Start Mahalle Tactics (Windows).bat" \
  "release/Mahalle Tactics/"
chmod +x "release/Mahalle Tactics/Start Mahalle Tactics (Mac).command" "release/Mahalle Tactics/serve.pl"
cd release
zip -qr -X mahalle-tactics.zip "Mahalle Tactics" -x "*.DS_Store"
echo "release/mahalle-tactics.zip: $(du -h mahalle-tactics.zip | cut -f1)"
