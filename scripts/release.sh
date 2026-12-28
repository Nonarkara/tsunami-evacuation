#!/bin/sh
set -eu

origin=https://tsunami.nonarkara.org
mkdir -p output
source_changes=$(git status --porcelain --untracked-files=normal -- src public index.html package.json package-lock.json vite.config.ts tsconfig.json wrangler.jsonc)
if [ -n "$source_changes" ]; then
    printf '%s\n' 'Commit the build inputs before releasing so the receipt can identify the source.' "$source_changes" >&2
    exit 1
fi

export SOONAMI_SOURCE_COMMIT=$(git rev-parse HEAD)

step='local production preflight'
published=false
report_failure() {
    status=$?
    if [ "$status" -eq 0 ]; then return; fi
    printf 'Release failed during %s.\n' "$step" >&2
    if [ "$published" = true ]; then
        printf '%s\n' 'Cloudflare deployment before publication is in output/previous-deployment.json.' >&2
        printf '%s\n' 'Recovery steps are in docs/DEPLOYMENT.md.' >&2
    fi
}
trap report_failure EXIT

npm run preflight
step='local page geometry'
npm run verify:pages
step='recording the current Cloudflare deployment'
# Read-only, so a dropped connection is retried rather than costing the whole preflight.
tries=1
until wrangler deployments status --json > output/previous-deployment.json; do
    [ "$tries" -lt 6 ] || exit 1
    tries=$((tries + 1))
    sleep 15
done
step='Cloudflare publication'
wrangler deploy --message "Git $(git rev-parse HEAD)"
published=true
step="public HTML and bundle propagation"
node scripts/release-ready.mjs "$origin"
step='edge response headers and missing files'
node scripts/check-edge.mjs
step='workspace isolation and keyboard navigation'
node scripts/check-panel-recovery.mjs "$origin"
step='public phone map, keyboard and touch targets'
node scripts/check-phone-map.mjs "$origin"
step='public Escape interaction and asset verification'
npm run smoke:release -- --origin "$origin" --out output/release-smoke-live.json
step='public viewport evidence'
npm run capture:evidence
step='public Results and data dialog evidence'
npm run capture:playback
step='public terrain, resume and linework evidence'
npm run capture:geometry
step='public page geometry'
npm run verify:pages:live
step='public classroom journey'
"${SOONAMI_CLASSROOM_PYTHON:-python3}" scripts/check-classroom.py --origin "$origin" --out output/release-classroom-live.json
step='public Results pagination'
if [ -n "${SOONAMI_FIREFOX_HOME:-}" ]; then
    python3 scripts/check-results-pagination.py "$origin" --engine chromium
    "$SOONAMI_CLASSROOM_PYTHON" scripts/check-results-pagination.py "$origin" --engine webkit
    mkdir -p "$SOONAMI_FIREFOX_HOME/Library" "$SOONAMI_FIREFOX_HOME/Documents" "$SOONAMI_FIREFOX_HOME/Downloads"
    HOME="$SOONAMI_FIREFOX_HOME" CFFIXED_USER_HOME="$SOONAMI_FIREFOX_HOME" \
        PLAYWRIGHT_BROWSERS_PATH="$SOONAMI_FIREFOX_BROWSERS" \
        "$SOONAMI_CLASSROOM_PYTHON" scripts/check-results-pagination.py "$origin" --engine firefox
else
    npm run verify:pagination
fi
step='public printed drill record'
python3 scripts/check-print-record.py "$origin"
step='release receipts'
npm run verify:release
