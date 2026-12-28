#!/usr/bin/env bash
# Starts a release of one environment on the server (ADR-043, ADR-051), installed at
# /srv/bec/deploy.sh. The environment is always the first argument:
#
#   deploy.sh <env> migrate <sha>    pull the tools image and apply its migrations (before the app build)
#   deploy.sh <env> deploy <sha>     pull the images, migrate, start the app, wait until healthy
#   deploy.sh <env> rollback         start the previous release again (no migrations)
#   deploy.sh <env> status           show the running release
#
#   <env>        directory          port   images
#   production   /srv/bec           3000   bec:<sha>            (also owns the shared Caddy)
#   staging      /srv/bec-staging   3001   bec:staging-<sha>
#
# GitHub Actions reaches it through the `deploy` user's forced-command SSH keys, one per
# environment. The key fixes the environment ("deploy.sh staging"); the rest of the command arrives
# in SSH_ORIGINAL_COMMAND, so the staging key can never touch production.
#
# If migrations fail, the running release is untouched; if the new app is not healthy in time, the
# previous release is started again. Migrations are never rolled back: they are additive, and the
# production database is backed up before a new release migrates it (docs/DEPLOY.md).
set -euo pipefail

readonly ENVIRONMENT="${1:-}"
case "$ENVIRONMENT" in
  production)
    readonly DIR=/srv/bec PORT=3000 TAG_PREFIX=""
    ;;
  staging)
    readonly DIR=/srv/bec-staging PORT=3001 TAG_PREFIX="staging-"
    ;;
  *)
    echo "usage: deploy.sh production|staging <action> [git sha]" >&2
    exit 1
    ;;
esac
shift

readonly HEALTH_URL="http://127.0.0.1:$PORT/api/health"
readonly HEALTH_WAIT_SECONDS=120
readonly KEEP_RELEASES=3
readonly BACKUP=/srv/bec/backup.sh
# Shared by both environments: the server has memory for one deploy at a time.
readonly LOCK=/srv/bec/.deploy.lock
readonly LOCK_WAIT_SECONDS=900

cd "$DIR"

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }
fail() { log "ERROR: $*" >&2; exit 1; }

read -r -a args <<<"${SSH_ORIGINAL_COMMAND:-$*}"
action="${args[0]:-}"
tag="${args[1]:-}"

# A deploy of the other environment is waited for. `status` only reads, so it never waits.
if [[ "$action" != status ]]; then
  exec 9>"$LOCK"
  flock -w "$LOCK_WAIT_SECONDS" 9 || fail "another deploy is still running"
fi

current="$(cat "$DIR/current-release" 2>/dev/null || true)"
previous="$(cat "$DIR/previous-release" 2>/dev/null || true)"

compose() { BEC_TAG="$1" docker compose --project-directory "$DIR" "${@:2}"; }

wait_healthy() {
  local want="$1" deadline=$((SECONDS + HEALTH_WAIT_SECONDS)) body
  while ((SECONDS < deadline)); do
    body="$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null || true)"
    if [[ "$body" == *'"status":"ok"'* && "$body" == *"\"version\":\"$want\""* ]]; then
      return 0
    fi
    sleep 3
  done
  return 1
}

start_release() {
  compose "$1" up -d --no-deps app
}

prune_images() {
  # Keep the images of the last releases, so a rollback never has to pull. Only this environment's
  # tags are looked at ("<sha>" or "staging-<sha>"); the other environment's images are not ours.
  local keep
  # releases.log lines: "<date> <time> <sha> [rollback]".
  keep="$(tail -n "$KEEP_RELEASES" "$DIR/releases.log" 2>/dev/null | awk '{print $3}' | sort -u)"
  docker image ls --format '{{.Repository}}:{{.Tag}}' \
    | { grep -E "^ghcr\.io/irfanfaiz25/bec(-tools)?:${TAG_PREFIX}[0-9a-f]+\$" || true; } \
    | while read -r image; do
        grep -qxF "${image##*:"$TAG_PREFIX"}" <<<"$keep" || docker image rm "$image" >/dev/null 2>&1 || true
      done
  docker image prune -f >/dev/null
}

# Once per release: `deploy` migrates again after the workflow already did, normally as a no-op.
backup_before_migrating() {
  [[ "$ENVIRONMENT" == production ]] || return 0
  [[ "$(cat "$DIR/migrated-release" 2>/dev/null || true)" != "$1" ]] || return 0
  log "Backing up the database before the migrations of $1"
  "$BACKUP" run
}

# Called as `migrate … || fail`, which switches `set -e` off inside: every step is chained.
migrate() {
  compose "$1" --profile tools pull --quiet tools \
    && backup_before_migrating "$1" \
    && log "Applying migrations of $1" \
    && compose "$1" --profile tools run --rm tools pnpm --silent db:migrate:deploy \
    && echo "$1" >"$DIR/migrated-release"
}

case "$action" in
  migrate)
    [[ "$tag" =~ ^[0-9a-f]{7,40}$ ]] || fail "usage: migrate <git sha>"
    migrate "$tag" || fail "backup or migrations failed; ${current:-nothing} keeps running"
    ;;
  deploy)
    [[ "$tag" =~ ^[0-9a-f]{7,40}$ ]] || fail "usage: deploy <git sha>"
    log "Deploying $tag to $ENVIRONMENT (running: ${current:-none})"
    compose "$tag" pull --quiet app
    # Normally a no-op (the workflow migrated before building the app); kept so a manual
    # `deploy` is always complete.
    migrate "$tag" || fail "backup or migrations failed; ${current:-nothing} keeps running"
    log "Starting the app"
    start_release "$tag"
    if ! wait_healthy "$tag"; then
      if [[ -n "$current" ]]; then
        log "Not healthy after ${HEALTH_WAIT_SECONDS}s; starting $current again"
        start_release "$current"
        wait_healthy "$current" || log "WARNING: $current is not healthy either"
      fi
      fail "release $tag did not become healthy"
    fi
    if [[ "$ENVIRONMENT" == production ]]; then
      compose "$tag" up -d --no-deps caddy >/dev/null
    fi
    if [[ "$current" != "$tag" ]]; then
      if [[ -n "$current" ]]; then echo "$current" >"$DIR/previous-release"; fi
      echo "$tag" >"$DIR/current-release"
    fi
    echo "$(date '+%F %T') $tag" >>"$DIR/releases.log"
    prune_images
    log "Release $tag is live"
    ;;
  rollback)
    [[ -n "$previous" ]] || fail "no previous release recorded"
    log "Rolling back $ENVIRONMENT from ${current:-none} to $previous"
    start_release "$previous"
    wait_healthy "$previous" || fail "release $previous did not become healthy"
    echo "$current" >"$DIR/previous-release"
    echo "$previous" >"$DIR/current-release"
    echo "$(date '+%F %T') $previous rollback" >>"$DIR/releases.log"
    log "Release $previous is live"
    ;;
  status)
    echo "environment: $ENVIRONMENT"
    echo "current: ${current:-none}"
    echo "previous: ${previous:-none}"
    curl -fsS --max-time 5 "$HEALTH_URL" || echo "health: unreachable"
    echo
    ;;
  *)
    fail "usage: migrate <git sha> | deploy <git sha> | rollback | status"
    ;;
esac
