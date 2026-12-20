#!/usr/bin/env bash
# Builds api.zip, the API package deployed to Azure App Service (T1.19).
# CI runs this on every pull request and loads the packaged app, so a package that
# cannot start fails before merge instead of taking staging down after deploy (T2.10).
# Usage: scripts/package-api.sh <commit-sha>
set -euo pipefail

SHA="${1:?commit SHA required}"

# Production dependencies of the API only (no client or test packages).
npm ci --omit=dev --workspace server --include-workspace-root=false

# The package ships only the root node_modules. npm puts a server dependency in
# server/node_modules when another workspace needs a different version of it, and that
# folder would be left out, so the API would crash at start (#84: jsdom).
if [ -d server/node_modules ]; then
  echo "::error::server/node_modules exists: $(ls server/node_modules | tr '\n' ' ')"
  echo "Align these versions between client/package.json and server/package.json so npm installs one copy at the root."
  exit 1
fi

rm -rf api-package api.zip
mkdir -p api-package
# scripts/ ships the database seed (T1.14), run by hand from the App Service SSH console.
cp -r server/src server/scripts server/package.json api-package/
cp -r node_modules api-package/
# The commit /api/health reports, so the deploy smoke test can tell this release
# from the container it replaces.
echo "{\"commit\":\"${SHA::7}\"}" > api-package/build.json
rm -f api-package/node_modules/kk-factor-server api-package/node_modules/kk-factor-client
(cd api-package && zip -qr ../api.zip .)
