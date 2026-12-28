#!/usr/bin/env bash
# Writes the backup job's secrets (ADR-050), run by a person, never by CI or an AI:
#
#   sudo /srv/bec/setup-backup.sh
#
# Asks for the R2 token of the backup bucket and the Healthchecks.io ping URL, writes
# /srv/bec/backup.env (owner deploy, mode 600) and checks that the bucket can be read.
# Run it again to change a value: Enter keeps the current one.
set -euo pipefail

readonly DIR=/srv/bec
readonly OWNER=deploy
readonly FILE="$DIR/backup.env"
readonly DEFAULT_BUCKET=bec-backups

[[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }
[[ -t 0 ]] || { echo "Run it in an interactive terminal." >&2; exit 1; }

current() { [[ -f "$2" ]] && sed -n "s/^$1=//p" "$2" | tail -n 1 || true; }
# ask <label> <current value> [hidden]: Enter keeps the current value.
ask() {
  local value hint=""
  if [[ -n "$2" ]]; then hint=" [Enter = keep current]"; fi
  if [[ "${3:-}" == hidden ]]; then
    read -r -s -p "$1 (hidden)$hint: " value
    echo >&2
  else
    read -r -p "$1$hint: " value
  fi
  printf '%s' "${value:-$2}"
}
require() { [[ -n "$2" ]] || { echo "$1 is required." >&2; exit 1; }; }

# The backup bucket is in the same Cloudflare account as the media bucket.
account="$(current R2_ACCOUNT_ID "$DIR/.env")"
require "R2_ACCOUNT_ID in $DIR/.env" "$account"

echo "== Cloudflare R2 token \"bec-backups-server\" (bucket $DEFAULT_BUCKET)"
key_id="$(ask "Access Key ID" "$(current RCLONE_CONFIG_R2_ACCESS_KEY_ID "$FILE")" hidden)"
require "Access Key ID" "$key_id"
secret="$(ask "Secret Access Key" "$(current RCLONE_CONFIG_R2_SECRET_ACCESS_KEY "$FILE")" hidden)"
require "Secret Access Key" "$secret"

echo "== Healthchecks.io (optional: leave empty for no alerts yet)"
ping_url="$(ask "Ping URL" "$(current HEALTHCHECK_URL "$FILE")" hidden)"
ping_url="${ping_url%/}"
[[ -z "$ping_url" || "$ping_url" == https://* ]] || { echo "The ping URL must start with https://" >&2; exit 1; }

umask 077
cat >"$FILE" <<ENV
# Written by setup-backup.sh on $(date '+%F %T'). Secrets: never copy this file elsewhere.
BACKUP_BUCKET=${DEFAULT_BUCKET}
HEALTHCHECK_URL=${ping_url}
RCLONE_CONFIG_R2_TYPE=s3
RCLONE_CONFIG_R2_PROVIDER=Cloudflare
RCLONE_CONFIG_R2_ENDPOINT=https://${account}.r2.cloudflarestorage.com
RCLONE_CONFIG_R2_REGION=auto
RCLONE_CONFIG_R2_ACCESS_KEY_ID=${key_id}
RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=${secret}
RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
ENV
chown "$OWNER:$OWNER" "$FILE"
chmod 600 "$FILE"
echo "Written: $FILE (owner $OWNER, mode 600). Checking the bucket..."

if sudo -u "$OWNER" "$DIR/backup.sh" list; then
  echo "OK: the bucket can be read. Clear this terminal (Cmd+K)."
else
  echo "The bucket could not be read: check the token and run this script again." >&2
  exit 1
fi
