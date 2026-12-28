#!/bin/sh
# Studio only. Keep working files on the verified external drive.
set -eu
cd "$(dirname "$0")/.."
# Use the installed command-line tools for this process only. A pending
# Xcode update must not disable the storage gate or Git.
if [ -z "${DEVELOPER_DIR:-}" ] && [ -x /Library/Developer/CommandLineTools/usr/bin/git ]; then
    export DEVELOPER_DIR=/Library/Developer/CommandLineTools
fi
root=$(pwd -P)
base=$(cd ../.studio && pwd -P)
gate=/Volumes/Data/Projects/Studio-Operations/studio-storage-gate.py
for location in "$root" "$base"; do
    /usr/bin/python3 "$gate" "$location" >&2
done
export npm_config_cache="$base/npm" TMPDIR="$base/tmp" XDG_CACHE_HOME="$base/cache"
export PLAYWRIGHT_BROWSERS_PATH="$base/browsers" PYTHONPYCACHEPREFIX="$base/pycache"
export PYTHONDONTWRITEBYTECODE=1 GOMAXPROCS=1 SOONAMI_STUDIO_OUTPUT=1 RAYON_NUM_THREADS=1
export SOONAMI_METAL="${SOONAMI_METAL:-1}"
mkdir -p "$npm_config_cache" "$TMPDIR" "$XDG_CACHE_HOME"
export PATH="$base/smoke/bin:$PATH"
export PLAYWRIGHT_NODEJS_PATH="${PLAYWRIGHT_NODEJS_PATH:-$(command -v node)}"
if [ "$#" -eq 0 ]; then set -- npm run dev; fi

wk="$HOME/Library/Caches/ms-playwright/webkit-2370/pw_run.sh"
if [ -x "$base/fftest/bin/python3" ] && [ -x "$wk" ] && [ -d "$base/fftest/browsers/firefox-1589" ]; then
    export SOONAMI_CLASSROOM_PYTHON="${SOONAMI_CLASSROOM_PYTHON:-$base/fftest/bin/python3}"
    export SOONAMI_WEBKIT_EXECUTABLE="${SOONAMI_WEBKIT_EXECUTABLE:-$wk}"
    export SOONAMI_FIREFOX_HOME="$base/firefox-home" SOONAMI_FIREFOX_BROWSERS="$base/fftest/browsers"
fi
# Never point a browser installer at the internal browser cache. For checks
# only, reuse an existing identical Chromium revision without copying it.
case "$1 ${2:-} ${3:-}" in
    'npm run release'|'npm run deploy'|'npm run preflight'|'npm run smoke:release'|\
    'npm run verify:pages'*|'npm run verify:print'|'npm run capture:'*|'sh scripts/release.sh '*)
        shell=chromium_headless_shell-1223
        installed="$HOME/Library/Caches/ms-playwright/$shell"
        if [ -d "$installed" ] && [ -d "$base/browsers/$shell" ] && [ -n "${SOONAMI_FIREFOX_HOME:-}" ] && [ "${SOONAMI_SMOKE_HEADED:-0}" != 1 ]; then
            runtime="$base/check-browsers"
            mkdir -p "$runtime"
            if [ ! -L "$runtime/$shell" ] && [ ! -e "$runtime/$shell" ]; then
                ln -s "$installed" "$runtime/$shell"
            fi
            if [ -d "$runtime/$shell" ]; then export PLAYWRIGHT_BROWSERS_PATH="$runtime"; fi
        fi
        ;;
esac

# lockf releases the lock on exit, even if a run crashes.
case "$1 ${2:-} ${3:-}" in
    'npm run release'|'npm run deploy'|'npm run build'|'npm run preflight'|'npm test '*|'sh scripts/release.sh '*)
        exec /usr/bin/lockf -t 0 "$base/work.lock" "$@" ;;
esac
exec "$@"
