#!/bin/sh
set -eu

origin=https://tsunami.nonarkara.org
mkdir -p output
contour_file=src/generated/khao-lak-contours-10m.geojson
if [ -f "$contour_file" ] && ! git ls-files --error-unmatch "$contour_file" >/dev/null 2>&1; then
    printf '%s\n' 'The local contour preview is present. Public release requires the cleared, tracked artifact.' >&2
    exit 1
fi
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
wrangler deployments status --json > output/previous-deployment.json
step='Cloudflare publication'
wrangler deploy --message "Git $(git rev-parse HEAD)"
published=true
step='public Escape interaction and asset verification'
npm run smoke:release -- --origin "$origin" --out output/release-smoke-live.json
if [ -f "$contour_file" ]; then
    step='public contour asset verification'
    python3 scripts/check-contours.py "$origin" --bytes-only > output/release-contours-live.json
fi
step='public viewport evidence'
npm run capture:evidence
step='public Results and data dialog evidence'
npm run capture:playback
step='public terrain, resume and linework evidence'
npm run capture:geometry
step='public page geometry'
npm run verify:pages:live
step='public classroom journey'
python3 scripts/check-classroom.py --origin "$origin" --out output/release-classroom-live.json
step='public Results pagination'
npm run verify:pagination
step='public printed drill record'
python3 scripts/check-print-record.py "$origin"
step='release receipts'
npm run verify:release
