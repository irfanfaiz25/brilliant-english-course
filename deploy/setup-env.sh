#!/usr/bin/env bash
# Writes the secrets of one environment (ADR-043, ADR-051), run by a person, never by CI or an AI:
#
#   sudo /srv/bec/setup-env.sh production|staging
#
# - asks for the environment's R2 credentials (never echoed);
# - generates the database passwords and the auth secret;
# - writes the environment's .env (owner deploy, mode 600);
# - prints the two statements that give the database roles their passwords and the value of
#   the GitHub secret BUILD_DATABASE_URL. Copy them, then clear the terminal.
#
# Running it again replaces everything with new passwords (run the printed statements again).
# The certificate is separate: setup-cert.sh.
set -euo pipefail

readonly ENVIRONMENT="${1:-}"
readonly OWNER=deploy
readonly DB_HOST=pgsql-ded-dbas-jkt-01.sumobase.my.id
readonly DB_PORT=30034

case "$ENVIRONMENT" in
  production)
    readonly DIR=/srv/bec DB_NAME=bec ROLE_PREFIX=bec POOL_MAX=10 DEFAULT_BUCKET=bec-production
    # At launch: https://beccourses.com (docs/DEPLOY.md § 8).
    readonly SITE_URL=https://live.beccourses.com MEDIA_URL=https://media.beccourses.com
    ;;
  staging)
    readonly DIR=/srv/bec-staging DB_NAME=bec_staging ROLE_PREFIX=bec_staging POOL_MAX=5 DEFAULT_BUCKET=bec-staging
    readonly SITE_URL=https://dash.beccourses.com MEDIA_URL=https://media-staging.beccourses.com
    ;;
  *)
    echo "usage: sudo setup-env.sh production|staging" >&2
    exit 1
    ;;
esac

[[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }
[[ -t 0 ]] || { echo "Run it in an interactive terminal." >&2; exit 1; }

if [[ -f "$DIR/.env" ]]; then
  read -r -p "$DIR/.env exists. Replace it and generate new passwords? [y/N] " answer
  [[ "$answer" == "y" || "$answer" == "Y" ]] || exit 0
fi

ask() { local value; read -r -p "$1: " value; printf '%s' "$value"; }
ask_secret() { local value; read -r -s -p "$1 (hidden): " value; echo >&2; printf '%s' "$value"; }
random() { openssl rand -hex 24; }

echo "== Cloudflare R2 (bucket for $ENVIRONMENT media)"
r2_account="$(ask "R2 account ID")"
r2_key_id="$(ask "R2 access key ID")"
r2_secret="$(ask_secret "R2 secret access key")"
r2_bucket="$(ask "R2 bucket [$DEFAULT_BUCKET]")"
r2_bucket="${r2_bucket:-$DEFAULT_BUCKET}"

app_password="$(random)"
build_password="$(random)"
auth_secret="$(openssl rand -base64 32)"

[[ -d "$DIR" ]] || install -d -m 750 -o "$OWNER" -g "$OWNER" "$DIR"
umask 077
cat >"$DIR/.env" <<ENV
# Written by setup-env.sh on $(date '+%F %T'). Secrets: never copy this file elsewhere.
DATABASE_URL=postgres://${ROLE_PREFIX}_app:${app_password}@${DB_HOST}:${DB_PORT}/${DB_NAME}
DATABASE_POOL_MAX=${POOL_MAX}
BETTER_AUTH_SECRET=${auth_secret}
R2_ACCOUNT_ID=${r2_account}
R2_ACCESS_KEY_ID=${r2_key_id}
R2_SECRET_ACCESS_KEY=${r2_secret}
R2_BUCKET=${r2_bucket}
NEXT_PUBLIC_SITE_URL=${SITE_URL}
NEXT_PUBLIC_MEDIA_URL=${MEDIA_URL}
SITE_INDEXING=false
APP_ENV=${ENVIRONMENT}
ENV
chown "$OWNER:$OWNER" "$DIR/.env"
chmod 600 "$DIR/.env"

cat <<DONE

Written: $DIR/.env (owner $OWNER, mode 600).

1) In APX › Databases › bec-prod, run (sets the role passwords):

   alter role ${ROLE_PREFIX}_app password '${app_password}';
   alter role ${ROLE_PREFIX}_build password '${build_password}';

2) GitHub › Settings › Environments › $ENVIRONMENT › secret BUILD_DATABASE_URL:

   postgres://${ROLE_PREFIX}_build:${build_password}@${DB_HOST}:${DB_PORT}/${DB_NAME}

Then clear this terminal (Cmd+K). Nothing above is stored anywhere else.
DONE
