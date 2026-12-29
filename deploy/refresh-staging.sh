#!/usr/bin/env bash
# Replaces the staging data with a copy of production (ADR-051), installed at
# /srv/bec/refresh-staging.sh and run by hand as the `deploy` user:
#
#   refresh-staging.sh --confirm
#
# One way only: production is dumped and its photos are read, nothing is written to it.
# - Everything entered on staging is lost, except files already in its bucket.
# - Sessions, reset links, the audit log and the notification log are not copied. Applicants'
#   personal data is replaced in the same transaction that loads the copy, so staging never
#   holds it. Staff accounts are copied: people sign in on staging with the same password.
# - The database is replaced in one transaction: if anything fails, staging keeps its old data.
#
# Public pages are prerendered in the image: run the Deploy workflow on `staging` afterwards.
set -euo pipefail

readonly SOURCE_ENV="${BEC_DIR:-/srv/bec}/.env"
readonly TARGET_DIR="${BEC_STAGING_DIR:-/srv/bec-staging}"
readonly TARGET_ENV="$TARGET_DIR/.env"
readonly LOCK="${BEC_DIR:-/srv/bec}/.deploy.lock"
readonly DEPLOY="${BEC_DIR:-/srv/bec}/deploy.sh"
readonly TARGET_DB=bec_staging
readonly TARGET_BUCKET=bec-staging
readonly TARGET_READER=bec_staging_build
readonly POSTGRES_IMAGE=postgres:17
readonly RCLONE_IMAGE=rclone/rclone:1.71.2

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
fail() { log "ERROR: $*" >&2; exit 1; }
setting() { sed -n "s/^$2=//p" "$1" | tail -n 1; }

[[ "${1:-}" == --confirm ]] || fail "this replaces all staging data; run it with --confirm"
[[ -r "$SOURCE_ENV" && -r "$TARGET_ENV" ]] || fail "$SOURCE_ENV and $TARGET_ENV must be readable"

SOURCE_URL="$(setting "$SOURCE_ENV" DATABASE_URL)"
TARGET_URL="$(setting "$TARGET_ENV" DATABASE_URL)"
export SOURCE_URL TARGET_URL # passed to containers by name, so the values are not in arguments

# The target is checked by name, so a wrong .env can never make production the target.
target_name="${TARGET_URL%%\?*}"
[[ "${target_name##*/}" == "$TARGET_DB" ]] || fail "DATABASE_URL in $TARGET_ENV is not the $TARGET_DB database"
[[ -n "$SOURCE_URL" && "$SOURCE_URL" != "$TARGET_URL" ]] || fail "production and staging use the same database"
[[ "$(setting "$TARGET_ENV" R2_BUCKET)" == "$TARGET_BUCKET" ]] || fail "R2_BUCKET in $TARGET_ENV is not $TARGET_BUCKET"
[[ "$(setting "$SOURCE_ENV" R2_BUCKET)" != "$TARGET_BUCKET" ]] || fail "production uses the staging bucket"

# No deploy may migrate either database while it is copied.
exec 9>"$LOCK"
flock -n 9 || fail "a deploy is running; try again when it is done"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# pg_stat_statements is added by the database provider and only a superuser may create it.
log "Dumping the production database"
docker run --rm -e SOURCE_URL "$POSTGRES_IMAGE" sh -c 'pg_dump --format=custom --no-owner --no-privileges \
  --exclude-table-data=public.sessions --exclude-table-data=public.verifications \
  --exclude-table-data=public.audit_log --exclude-table-data=public.notification_log \
  --exclude-table-data=public.partner_lead_notes --exclude-extension=pg_stat_statements --dbname="$SOURCE_URL"' >"$work/bec.dump"

# One script: empty the database, load the copy, replace personal data, restore the read-only role.
{
  cat <<'SQL'
set client_min_messages = warning;
drop schema if exists drizzle cascade;
drop schema public cascade;
create schema public;
SQL
  docker run --rm -i "$POSTGRES_IMAGE" pg_restore --no-owner --no-privileges --file=- <"$work/bec.dump"
  cat <<SQL
with numbered as (select id, row_number() over (order by created_at, id) as n from public.partner_leads)
update public.partner_leads l set
  full_name = 'Pendaftar Uji ' || numbered.n,
  whatsapp = '62800' || lpad(numbered.n::text, 8, '0'),
  email = case when l.email is null then null else 'pendaftar' || numbered.n || '@example.com' end,
  motivation = '',
  ip_hash = null
from numbered where numbered.id = l.id;
update public.quota_reservations set note = '';
grant usage on schema public to $TARGET_READER;
grant select on all tables in schema public to $TARGET_READER;
alter default privileges in schema public grant select on tables to $TARGET_READER;
SQL
} >"$work/refresh.sql"

log "Replacing the staging database"
docker run --rm -i -e TARGET_URL "$POSTGRES_IMAGE" \
  sh -c 'psql "$TARGET_URL" -Xq --single-transaction -v ON_ERROR_STOP=1 -o /dev/null' <"$work/refresh.sql"

# `copy` never deletes, neither in the source nor in the target.
log "Copying new photos"
remote() { # remote <name> <env file>: rclone settings for one bucket's own token
  cat <<ENV
RCLONE_CONFIG_$1_TYPE=s3
RCLONE_CONFIG_$1_PROVIDER=Cloudflare
RCLONE_CONFIG_$1_ENDPOINT=${BEC_R2_ENDPOINT:-https://$(setting "$2" R2_ACCOUNT_ID).r2.cloudflarestorage.com}
RCLONE_CONFIG_$1_REGION=auto
RCLONE_CONFIG_$1_ACCESS_KEY_ID=$(setting "$2" R2_ACCESS_KEY_ID)
RCLONE_CONFIG_$1_SECRET_ACCESS_KEY=$(setting "$2" R2_SECRET_ACCESS_KEY)
RCLONE_CONFIG_$1_NO_CHECK_BUCKET=true
ENV
}
umask 077
{ remote LIVE "$SOURCE_ENV"; remote TEST "$TARGET_ENV"; } >"$work/rclone.env"
docker run --rm --env-file "$work/rclone.env" "$RCLONE_IMAGE" --config "" \
  copy --metadata --stats-one-line --stats-log-level NOTICE \
  "live:$(setting "$SOURCE_ENV" R2_BUCKET)" "test:$TARGET_BUCKET"

# Staging may be ahead of production: bring the copy to the schema of the running release, then
# restart it to drop its cached data.
exec 9>&-
current="$(cat "$TARGET_DIR/current-release" 2>/dev/null || true)"
if [[ -n "$current" ]]; then
  "$DEPLOY" staging migrate "$current"
  (cd "$TARGET_DIR" && BEC_TAG="$current" docker compose restart app)
fi
log "Staging refreshed. Run the Deploy workflow on staging to rebuild its public pages."
