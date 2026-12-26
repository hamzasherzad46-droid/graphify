#!/usr/bin/env bash
# Checks who can read and change what, on a throwaway Postgres. Needs Postgres 15 or newer installed.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -n "$bin" ] || bin="$(dirname "$(command -v initdb)")"
work="$(mktemp -d)"
# Postgres won't run as root, so in a container it is given an ordinary user number.
as=()
[ "$(id -u)" -ne 0 ] || as=(unshare --user --map-user=1000 --map-group=1000)
stop() { "${as[@]}" "$bin/pg_ctl" -D "$work/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$work"; }
trap stop EXIT
"${as[@]}" "$bin/initdb" -D "$work/data" -U postgres -A trust --no-sync >/dev/null
"${as[@]}" "$bin/pg_ctl" -D "$work/data" -o "-k $work -c listen_addresses='' -c fsync=off" -l "$work/log" -w start >/dev/null
sql() { "${as[@]}" "$bin/psql" -h "$work" -U postgres -X -q -t -v ON_ERROR_STOP=1 "$@"; }
sql -f "$here/stand-in.sql"
for file in "$here"/../migrations/*.sql; do sql -f "$file"; done
sql -f "$here/rules.sql" 2>&1 | sed -nE 's/.*NOTICE: +//p; /ERROR|FAILED/p' | tee "$work/said"
if grep -qE 'ERROR|FAILED' "$work/said" || ! grep -q 'leaves everyone else alone' "$work/said"; then exit 1; fi
echo "$(grep -c '^ok' "$work/said") database checks passed."
