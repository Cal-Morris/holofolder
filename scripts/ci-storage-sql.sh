#!/usr/bin/env bash
# Separate historical schema snapshots: later cutover migrations intentionally remove these legacy tables.
set -euo pipefail
export PATH="$(pg_config --bindir):$PATH"
export LC_ALL=C TZ=UTC
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGSSLMODE PGDATABASE
work=$(mktemp -d /tmp/holofolder-ci.XXXXXXXXXX)
export HOLOFOLDER_SQL_SOCKET="$work" PGHOST="$work" PGPORT=55489 PGUSER=fixture_admin
cleanup() {
  pg_ctl -D "$work/data" -m immediate -w stop >/dev/null || true
  rm -rf -- "$work"
}
trap cleanup EXIT
initdb -D "$work/data" -U "$PGUSER" --encoding=UTF8 --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$work/data" -l "$work/postgres.log" -o "-k $work -p $PGPORT -c listen_addresses=''" -w start
export PGDATABASE=holofolder_fresh_commands
createdb "$PGDATABASE"
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
sql -c 'CREATE ROLE supabase_auth_admin NOLOGIN'
sql -f tests/fixtures/fresh-schema-platform.sql
# Match tests/fresh-schema.test.ts. Concurrent indexes need autocommit, identity reconciliation needs a transaction.
for file in scripts/[0-9][0-9][0-9]_*.sql; do
  version=${file:8:3}
  if [[ "$version" > 088 ]]; then break; fi
  if [[ "$version" == 012 ]]; then
    awk '/^```sql$/ { block=1; next } block && /^```/ { exit } block { print }' scripts/MIGRATIONS.md | sql
  fi
  options=()
  if [[ "$version" == 048 ]]; then options+=(--single-transaction); fi
  sql "${options[@]}" -f "$file" >/dev/null
  if [[ "$version" == 086 ]]; then
    createdb --template="$PGDATABASE" holofolder_fresh_activity
  fi
done
createdb --template="$PGDATABASE" holofolder_fresh_rejection
export PARTNER_GRID_TEST_SOCKET="$work" ACTIVITY_RECOVERY_SQL=1
export STORAGE_REJECTION_TEST_SOCKET="$work" STORAGE_REJECTION_RACE=1

# Run suites independently so a disabled variable or removed race cannot silently reduce the gate.
run_suite() {
  local suite=$1 expected=$2 status=0 log="$work/results"
  NO_COLOR=1 bun --no-env-file test "tests/$suite-sql.test.ts" 2>&1 | tee "$log" || status=$?
  local passed skipped
  passed=$(awk '$2=="pass" {n=$1} END {print n+0}' "$log")
  skipped=$(awk '$2=="skip" {n=$1} END {print n+0}' "$log")
  {
    echo "- $suite: $passed passed, $skipped skipped ($expected required)"
    if (( skipped )); then grep -F '(skip)' "$log" || echo 'Check fixture opt-in variables above.'; fi
  } >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
  (( status == 0 && passed == expected && skipped == 0 ))
}
run_suite partner-grid-read 1
run_suite activity-recovery 2
run_suite storage-command-rejection 2
