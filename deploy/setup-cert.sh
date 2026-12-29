#!/usr/bin/env bash
# Installs the Cloudflare Origin Certificate (ADR-043), run by a person, never by CI or an AI:
#
#   sudo /srv/bec/setup-cert.sh
#
# Asks for the certificate and its private key (pasted, never echoed), checks that they belong
# together, and writes /srv/bec/certs/origin.{pem,key} (owner deploy, mode 600). The files they
# replace are kept next to them as *.previous. Restart Caddy afterwards (printed at the end).
set -euo pipefail

readonly DIR=/srv/bec/certs
readonly OWNER=deploy

[[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }
[[ -t 0 ]] || { echo "Run it in an interactive terminal." >&2; exit 1; }

# Reads pasted PEM text until its END line.
read_pem() {
  local label="$1" line pem=""
  echo "Paste the $label, then press Enter after the -----END ...----- line:" >&2
  while IFS= read -r -s line; do
    pem+="$line"$'\n'
    [[ "$line" == -----END* ]] && break
  done
  [[ "$pem" == -----BEGIN* ]] || { echo "That does not look like a PEM $label." >&2; exit 1; }
  printf '%s' "$pem"
}

echo "== Cloudflare Origin Certificate (SSL/TLS > Origin Server)"
cert="$(read_pem "certificate")"
key="$(read_pem "private key")"

cert_public="$(openssl x509 -noout -pubkey <<<"$cert")"
key_public="$(openssl pkey -pubout <<<"$key")"
[[ "$cert_public" == "$key_public" ]] || { echo "The private key does not belong to this certificate." >&2; exit 1; }

umask 077
install -d -m 750 -o "$OWNER" -g "$OWNER" "$DIR"
for name in origin.pem origin.key; do
  if [[ -f "$DIR/$name" ]]; then cp -p "$DIR/$name" "$DIR/$name.previous"; fi
done
printf '%s\n' "$cert" >"$DIR/origin.pem"
printf '%s\n' "$key" >"$DIR/origin.key"
chown "$OWNER:$OWNER" "$DIR/origin.pem" "$DIR/origin.key"
chmod 600 "$DIR/origin.pem" "$DIR/origin.key"

echo
openssl x509 -in "$DIR/origin.pem" -noout -enddate -ext subjectAltName
cat <<'DONE'

Written. Clear this terminal (Cmd+K), then restart Caddy to use it:

  docker restart bec-caddy-1
DONE
