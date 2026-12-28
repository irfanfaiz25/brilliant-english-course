#!/usr/bin/env bash
# Database backups to a private R2 bucket (ADR-050), installed at /srv/bec/backup.sh.
#
#   backup.sh run            dump the database, check the dump, upload it, report the result
#   backup.sh list           list the stored backups
#   backup.sh restore-test   restore the newest daily backup into a throwaway Postgres and
#                            compare its row counts with the live database
#
# bec-backup.timer starts `run` every night as the `deploy` user. The live database is only read.
# Objects are written to daily/ (kept 14 days) and, once a month, to monthly/ (kept 180 days);
# the bucket's lifecycle rules delete them, this script never does.
#
# Settings: DATABASE_URL from .env, everything else from backup.env (written by setup-backup.sh).
set -euo pipefail

readonly DIR="${BEC_DIR:-/srv/bec}"
readonly POSTGRES_IMAGE=postgres:17
readonly RCLONE_IMAGE=rclone/rclone:1.71.2
readonly TEST_CONTAINER=bec-restore-test
readonly RESTORE_WAIT_SECONDS=60

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
fail() { log "ERROR: $*" >&2; exit 1; }

[[ -r "$DIR/.env" ]] || fail "$DIR/.env is not readable"
[[ -r "$DIR/backup.env" ]] || fail "$DIR/backup.env is missing; run setup-backup.sh"

setting() { sed -n "s/^$2=//p" "$DIR/$1" | tail -n 1; }

DATABASE_URL="$(setting .env DATABASE_URL)"
export DATABASE_URL # passed to containers by name, so its value is not in this script's arguments
BUCKET="$(setting backup.env BACKUP_BUCKET)"
PING_URL="$(setting backup.env HEALTHCHECK_URL)"
readonly BUCKET PING_URL
[[ -n "$DATABASE_URL" ]] || fail "DATABASE_URL is not set in .env"
[[ -n "$BUCKET" ]] || fail "BACKUP_BUCKET is not set in backup.env"

# One job at a time.
exec 9>"$DIR/.backup.lock"
flock -n 9 || fail "another backup job is running"

work="$(mktemp -d)"
reporting=false

# Reports to Healthchecks.io: "/start", "" (success) or "/fail". Never fails the job itself.
ping() {
  [[ -n "$PING_URL" ]] || return 0
  curl -fsS -m 10 --retry 3 -o /dev/null "${PING_URL}$1" 2>/dev/null || log "WARNING: could not report to the monitor"
}

cleanup() {
  local status=$?
  rm -rf "$work"
  docker rm -f "$TEST_CONTAINER" >/dev/null 2>&1 || true
  if [[ "$reporting" == true && $status -ne 0 ]]; then ping /fail; fi
}
trap cleanup EXIT

rclone() { docker run --rm -i --env-file "$DIR/backup.env" "$RCLONE_IMAGE" --config "" "$@"; }
live_psql() { docker run --rm -e DATABASE_URL "$POSTGRES_IMAGE" sh -c 'psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 -c "$1"' sh "$1"; }
test_psql() { docker exec "$TEST_CONTAINER" psql -U postgres -d restore -XAtq -v ON_ERROR_STOP=1 -c "$1"; }

# upload <file> <key>, then check that the stored size matches.
upload() {
  local size stored
  size="$(wc -c <"$1" | tr -d ' ')"
  rclone rcat --size "$size" "r2:$BUCKET/$2" <"$1"
  stored="$(rclone lsf --format s "r2:$BUCKET/$2")"
  [[ "$stored" == "$size" ]] || fail "$2 has ${stored:-no} bytes in the bucket, expected $size"
  log "Uploaded $2 ($size bytes)"
}

run() {
  local file="$work/bec.dump" contents month
  reporting=true
  ping /start

  log "Dumping the database"
  docker run --rm -e DATABASE_URL "$POSTGRES_IMAGE" \
    sh -c 'pg_dump --format=custom --dbname="$DATABASE_URL"' >"$file"

  # A readable table of contents with the core tables means the dump is complete enough to restore.
  contents="$(docker run --rm -i "$POSTGRES_IMAGE" pg_restore --list <"$file")"
  for table in regions units users; do
    grep -q "TABLE DATA public $table " <<<"$contents" || fail "the dump has no data for table $table"
  done

  upload "$file" "daily/bec-$(date '+%Y%m%d-%H%M%S').dump"

  # The first successful backup of a month is also the monthly one, even if the 1st was missed.
  month="monthly/bec-$(date '+%Y%m').dump"
  if [[ -z "$(rclone lsf "r2:$BUCKET/monthly/" --include "/${month#monthly/}")" ]]; then
    upload "$file" "$month"
  fi

  ping ""
  log "Backup finished"
}

list() { rclone lsl "r2:$BUCKET"; }

# Rows per table as "schema.table|count", for every table of the application.
readonly COUNT_ROWS="select table_schema || '.' || table_name || '|' ||
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]
  from information_schema.tables
  where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')
  order by 1"

restore_test() {
  local newest file="$work/bec.dump" deadline table count restored problems=0
  newest="$(rclone lsf "r2:$BUCKET/daily/" | sort | tail -n 1)"
  [[ -n "$newest" ]] || fail "there is no daily backup yet"
  log "Restoring daily/$newest into a throwaway Postgres"
  rclone cat "r2:$BUCKET/daily/$newest" >"$file"

  # No network and no published port: only `docker exec` reaches it.
  docker run -d --rm --name "$TEST_CONTAINER" --network none --memory 512m \
    -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=restore "$POSTGRES_IMAGE" >/dev/null
  deadline=$((SECONDS + RESTORE_WAIT_SECONDS))
  # Over TCP, because the image's setup phase already answers on the socket.
  until docker exec "$TEST_CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres; do
    ((SECONDS < deadline)) || fail "the throwaway Postgres did not start"
    sleep 1
  done
  docker exec -i "$TEST_CONTAINER" \
    pg_restore -U postgres -d restore --no-owner --no-privileges --exit-on-error <"$file"

  live_psql "$COUNT_ROWS" >"$work/live"
  test_psql "$COUNT_ROWS" >"$work/restored"
  [[ -s "$work/live" ]] || fail "could not count the live tables"

  printf '%-45s %10s %10s\n' table live backup
  while IFS='|' read -r table count; do
    restored="$(sed -n "s/^$table|//p" "$work/restored")"
    printf '%-45s %10s %10s\n' "$table" "$count" "${restored:-missing}"
    if [[ -z "$restored" ]] || ((count > 0 && restored == 0)); then problems=$((problems + 1)); fi
  done <"$work/live"
  ((problems == 0)) || fail "$problems table(s) missing or empty in the backup"
  log "Restore test passed (small differences are changes made since the backup)"
}

case "${1:-}" in
  run) run ;;
  list) list ;;
  restore-test) restore_test ;;
  *) fail "usage: run | list | restore-test" ;;
esac
