#!/usr/bin/env bash
# Rebuild the Apex Environmental Services demo workspace from scratch:
# wipe the existing Apex workspace completely, re-seed the full CRM demo
# (team, leads, proposals, projects, work orders, invoices in proper stages),
# then seed the Tank Compliance portfolio mapped to the same customers.
# Touches ONLY the Apex workspace. Stops the service while seeding.
set -uo pipefail
APP_DIR="/opt/workpile"
cd "$APP_DIR" || { echo "!! $APP_DIR missing"; exit 1; }

echo "== Pulling latest (wipe + seed scripts)"
git pull --ff-only || { echo "!! git pull failed"; exit 1; }

echo "== Building the app (so the restart serves the latest code)"
npm ci --no-fund --no-audit && npm run build || { echo "!! build failed — nothing was wiped; service untouched"; exit 1; }

echo "== Stopping workpile service"
systemctl stop workpile

echo "== Wiping the existing Apex workspace"
node scripts/wipe-apex-workspace.mjs
RC=$?
if [ "$RC" != "0" ]; then
  echo "!! Wipe failed (see above) — workspace unchanged (transaction rolled back). Restarting service."
  systemctl start workpile
  exit 1
fi

echo "== Seeding the Apex CRM demo (every stage)"
node scripts/seed-demo-account.mjs
RC=$?
if [ "$RC" != "0" ]; then
  echo "!! CRM seed failed (see above). Restarting service; the seed can be re-run after fixing."
  systemctl start workpile
  exit 1
fi

echo "== Seeding the Tank Compliance portfolio (mapped to the same customers)"
node scripts/seed-apex-compliance.mjs
RC=$?
if [ "$RC" != "0" ]; then
  echo "!! Compliance seed failed (see above). Restarting service; it can be re-run after fixing."
  systemctl start workpile
  exit 1
fi

echo "== Restarting workpile service"
systemctl start workpile
for i in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:4173/api/health" >/dev/null 2>&1; then
    echo "== App healthy on 127.0.0.1:4173"
    break
  fi
  sleep 1
  [ "$i" = "20" ] && { echo "!! App did not answer health — check: journalctl -u workpile -n 50"; exit 1; }
done

echo "== DONE — Apex Environmental Services rebuilt fresh"
echo "== Demo logins (password ApexDemo-2026! for all): dana@ / marcus@ / elena@ / tommy@apexenv.example"
