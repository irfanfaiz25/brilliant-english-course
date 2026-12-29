# Deployment runbook

How BEC runs on the server and how to release, roll back and operate it (ADR-043, ADR-051).

## 1. Overview

```
Visitor ──► Cloudflare (DNS proxied, SSL Full (strict), cache)
               │ only Cloudflare IPs may reach 80/443 (UFW)
               ▼
        VPS "BEC Production" (Ubuntu 24.04, Docker)
        caddy   host network, :80/:443, Cloudflare Origin Certificate
        ├─ production  /srv/bec          127.0.0.1:3000   bec:<sha>
        └─ staging     /srv/bec-staging  127.0.0.1:3001   bec:staging-<sha>
               │
               ▼
        Sumopod PostgreSQL 17 (dedicated, Jakarta)     Cloudflare R2
        databases bec, bec_staging                     bec-production, bec-staging
```

There are two environments on one server and one database server (ADR-051):

|                        | Production                                           | Staging (test site)                                     |
| ---------------------- | ---------------------------------------------------- | ------------------------------------------------------- |
| Address                | `beccourses.com` (`www.` and `live.` redirect to it) | `dash.beccourses.com`                                   |
| Released from          | `main`                                               | `staging`                                               |
| Database (app / build) | `bec` (`bec_app` / `bec_build`)                      | `bec_staging` (`bec_staging_app` / `bec_staging_build`) |
| Photos                 | `bec-production`, `media.beccourses.com`             | `bec-staging`, `media-staging.beccourses.com`           |
| Search engines         | indexed since 2026-12-29                             | never indexed                                           |
| Backups                | nightly, and before a release migrates               | none: refreshed from production (§ 11)                  |

- Real data is entered in production only. Admin on staging shows a "Situs TEST" badge (`APP_ENV`).
- An image belongs to one environment: the site URL, indexing and the prerendered content are baked in. The same
  commit is therefore built again for production.
- Images are built in GitHub Actions, never on the server. A release is identified by the
  first 12 characters of its git SHA; `/api/health` reports it as `version`.
- Every merge into `staging` or `main` releases that branch's environment. CI runs on the pull request, and branch
  protection requires it to pass before the merge.

## 2. Configuration

### Server: `/srv/bec/.env` and `/srv/bec-staging/.env` (owner `deploy`, mode 600)

Written by `setup-env.sh production|staging` (§ 3).

| Key                                                                      | Production                                                                     | Staging                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `DATABASE_URL`                                                           | `postgres://bec_app:…@<host>:<port>/bec`                                       | `postgres://bec_staging_app:…@<host>:<port>/bec_staging` |
| `DATABASE_POOL_MAX`                                                      | `10` (the server allows 100 connections)                                       | `5`                                                      |
| `BETTER_AUTH_SECRET`                                                     | `openssl rand -base64 32`, its own value. Changing it signs everyone out       | its own value                                            |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | `bec-production`, token "Object Read & Write" for that bucket only             | the same for `bec-staging`                               |
| `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_MEDIA_URL`, `SITE_INDEXING`         | Same values as the GitHub variables below (they are also baked into the image) | same                                                     |
| `APP_ENV`                                                                | `production`                                                                   | `staging`                                                |

### GitHub: environments `production` and `staging`

| Kind     | Name                    | Production                                                       | Staging                                      |
| -------- | ----------------------- | ---------------------------------------------------------------- | -------------------------------------------- |
| Secret   | `BUILD_DATABASE_URL`    | `postgres://bec_build:…/bec` (read-only role, § 4)               | `postgres://bec_staging_build:…/bec_staging` |
| Secret   | `DEPLOY_SSH_KEY`        | Private key of the production forced command (§ 3)               | Private key of the staging forced command    |
| Secret   | `DEPLOY_KNOWN_HOSTS`    | `ssh-keyscan -t ed25519 <server ip>` output                      | same                                         |
| Variable | `DEPLOY_HOST`           | Server IP. Also a **repository** variable: it switches Deploy on | same                                         |
| Variable | `NEXT_PUBLIC_SITE_URL`  | `https://beccourses.com`                                         | `https://dash.beccourses.com`                |
| Variable | `NEXT_PUBLIC_MEDIA_URL` | `https://media.beccourses.com`                                   | `https://media-staging.beccourses.com`       |
| Variable | `NEXT_PUBLIC_GA_ID`     | `G-3QG43WVL6X` (Google Analytics, ADR-054)                       | not set: staging is not measured             |
| Variable | `SITE_INDEXING`         | `true`                                                           | `false` (the app refuses `true`)             |

Each environment's deployment branches are limited to its own branch (`main` or `staging`), so a workflow on another
branch cannot read its secrets.

Optional: required reviewers on the `production` environment add an approval step before
every release.

`NEXT_PUBLIC_*` and `SITE_INDEXING` are read at build time (client bundle, prerendered pages,
robots.txt), so changing them needs a new build: run the Deploy workflow by hand.

## 3. Server setup

Done on 2026-11-15 (task APX-300): key-only SSH (`/etc/ssh/sshd_config.d/00-hardening.conf`),
fail2ban, unattended security updates, Docker with log rotation, UFW (22 rate-limited, 80/443
from Cloudflare only via `/usr/local/sbin/bec-cloudflare-ufw` and a weekly timer), swap 2 GB,
timezone Asia/Jakarta.

Docker-published ports bypass UFW. That is why Caddy runs in the host network and the app
listens on `127.0.0.1` only. Never publish another port on `0.0.0.0`.

One-time setup (2026-11-15):

1. **Deploy user.** `deploy` (group `docker`, no password, no sudo) owns `/srv/bec`. Its
   `~/.ssh/authorized_keys` has one key per environment. The key fixes the environment, so the staging key can never
   release to production:
   ```
   command="/srv/bec/deploy.sh production",restrict ssh-ed25519 AAAA… github-actions-deploy
   command="/srv/bec/deploy.sh staging",restrict ssh-ed25519 AAAA… github-actions-deploy-staging
   ```
2. **Registry.** The images on GHCR are **public**, like the repository, so the server pulls them
   without a token. They hold no secrets: the build reads the database through a BuildKit secret,
   and `.env` files are excluded from the context. After the first build, set both packages
   (`bec`, `bec-tools`) to Public under the user's GitHub packages, Package settings.
3. **Files.** Copied from the repository at a reviewed commit:
   - to `/srv/bec`: `compose.yml`, `Caddyfile` and the scripts `deploy.sh`, `setup-env.sh`, `setup-cert.sh`,
     `refresh-staging.sh` (they serve both environments);
   - to `/srv/bec-staging` (owner `deploy`, mode 750): `compose.staging.yml`, as `compose.yml`.
4. **Secrets.** A person runs `sudo /srv/bec/setup-env.sh production` (and `staging`) in their own terminal. It:
   - asks for the environment's R2 credentials;
   - generates the database passwords and the auth secret;
   - writes the environment's `.env` (mode 600);
   - prints the two `alter role … password` statements to run on the database, and the
     `BUILD_DATABASE_URL` secret for GitHub.

   No AI or CI sees these values.

5. **TLS.** A Cloudflare Origin Certificate for `beccourses.com` and `*.beccourses.com` sits in `/srv/bec/certs/`,
   installed by a person with `sudo /srv/bec/setup-cert.sh`. SSL mode **Full (strict)** is set with a Cloudflare
   **Configuration Rule** per address: `dash.`, `live.` and `beccourses.com` with `www.` (Rules → Configuration
   Rules). The zone runs on Cloudflare's automatic mode, which may change by itself; the rules do not.
6. **DNS.** `dash` and `live` → A records to the server IP, **proxied**. `media` and `media-staging` → the custom
   domains of the R2 buckets.
7. **R2 CORS** (browser uploads use presigned URLs): allow `PUT` and `GET`, header `Content-Type`, on
   `bec-production` from `https://live.beccourses.com` and `https://beccourses.com`, and on `bec-staging`
   from `https://dash.beccourses.com`.

When `deploy/` changes in the repo, an admin copies the changed files to `/srv/bec`. The deploy
key can only start `deploy.sh`, never replace it. After a change to the Caddyfile:
`docker exec bec-caddy-1 caddy reload --config /etc/caddy/Caddyfile`. Overwrite the Caddyfile in place (`cp`, not `mv`):
it is mounted as a single file, so the container keeps reading the old one when the file is replaced.

## 4. Database

Created on 2026-11-15 through APX (approved statements), without passwords. `setup-env.sh` (§ 3)
generates the passwords and prints the statements that set them.

```sql
-- As the Sumopod admin user, on the "postgres" database:
create role bec_app login;
create role bec_build login;
grant bec_app to current_user;              -- lets the admin act as the owner below
create database bec owner bec_app;

-- Then on the "bec" database:
revoke all on database bec from public;
grant connect on database bec to bec_build;
set role bec_app;
grant usage on schema public to bec_build;
alter default privileges in schema public grant select on tables to bec_build;
reset role;
```

- `bec_app` runs the app and the migrations. It owns the database, so it can create the trusted
  extensions `pg_trgm` and `unaccent` (checked on a non-superuser role).
- `bec_build` can only read. The image build uses it to prerender public pages.
- The connection has no TLS (Sumopod does not offer it). Logins use SCRAM, and both roles have the
  least rights they need. If TLS becomes available, add `?sslmode=require` to both URLs.

**Staging** has its own database and roles on the same server, made with the same statements: `bec_staging`,
`bec_staging_app`, `bec_staging_build`. `revoke all … from public` on both databases keeps each environment's roles out
of the other one. Limit staging so it can never use up the shared connections:

```sql
alter role bec_staging_app connection limit 15;
alter role bec_staging_build connection limit 40;  -- every build worker opens its own pool
```

## 5. Releasing

```
feature branch ──PR + CI──► staging ──► dash.beccourses.com
                               │
                               └──PR + CI──► main ──► production
```

- **To staging:** merge a pull request into `staging`.
- **To production:** once it is checked on staging, open a pull request `staging` → `main` and merge it with a **merge
  commit** (not squash, so the branches keep a common history).
- **Urgent fix:** branch from `main`, pull request into `main`, then merge `main` back into `staging`.

1. The CI of the pull request already passed (branch protection, § 5.1), so it is not
   tested again. **Deploy** runs four jobs in order (ADR-045):
   1. **Tools image**: build and push `bec-tools:<tag>`.
   2. **Migrate**: `deploy.sh migrate <sha>` applies the migrations on the server, under an
      advisory lock. In production it first runs `backup.sh run` (§ 10). If the backup or a migration fails, nothing
      else runs and the current release stays.
   3. **App image**: build `bec:<tag>`, prerendering public pages from the now up-to-date database
      (read-only role), and push it.
   4. **Release**: `deploy.sh deploy <sha>` pulls the app, runs migrations again (a no-op, so a
      manual deploy is always complete), starts the app and waits up to 120 s for `/api/health` to
      report the new version. If it is not healthy, the previous release starts again and the
      workflow fails.
2. The workflow then checks that the public URL serves the new version.

Between steps 2 and 4 the running release works against the new schema. That is why migrations must
be additive (§ Rollback).

Manual release, e.g. to rebuild after changing a GitHub variable: Actions → Deploy → Run workflow, with "Use workflow
from" set to `staging` or `main` (optional `ref` on that branch). The server runs one deploy at a time; a deploy of the
other environment waits up to 15 minutes.

Downtime per release is a few seconds while the app container is replaced.

### 5.1 Branch protection

Set on GitHub (Settings → Branches) for `staging` and `main`:

- changes only through pull requests (no direct pushes);
- required checks: "Lint, typecheck, unit tests", "Migrations apply on a fresh database" and "Build
  and E2E";
- `staging` only: branches must be up to date before merging, so the tested combination is what deploys. `main` does not
  require it: every release adds a merge commit to `main` that `staging` does not have;
- admins can bypass in an emergency (use a manual Deploy run afterwards).

### Rollback

```bash
ssh ubuntu@<server> 'sudo -u deploy /srv/bec/deploy.sh production rollback'   # or staging
sudo -u deploy /srv/bec/deploy.sh production status    # on the server
```

Rollback starts the previous image only. **Migrations are never rolled back**, so every migration
must keep the previous release working (add columns or tables; drop or rename only in a later
release, once no running code uses them).

## 6. One-off jobs

Run on the server as `deploy`, with the tag of the running release (for staging: `cd /srv/bec-staging`):

```bash
sudo -u deploy bash -c 'cd /srv/bec && BEC_TAG=$(cat current-release) \
  docker compose --profile tools run --rm tools pnpm --silent <command>'
```

| `<command>`                                                                 | When                                                          |
| --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `db:regions`                                                                | First deploy, and after the region dataset changes            |
| `db:starter` / `db:starter --confirm`                                       | Once, into the empty database: starter content (ADR-046)      |
| `auth:create-user --email you@example.com --name "Name" --role super_admin` | First super admin only; it prints a password, run it yourself |

Public pages are cached for hours, so data written outside admin (`db:starter`) appears after the
next build: run the Deploy workflow by hand afterwards.

**Existing partner units** (ADR-048): the import file holds personal data, so it stays out of the repository and
is mounted into the tools container, then removed from the server. Copy it to `/srv/bec/units.json` (readable by the container), take a fresh database
backup, run it once without `--confirm` (writes nothing), then with it, then run the Deploy workflow by hand:

```sh
sudo -u deploy bash -c 'cd /srv/bec && BEC_TAG=$(cat current-release) \
  docker compose --profile tools run --rm -v /srv/bec/units.json:/data/units.json:ro \
  tools pnpm --silent db:import-units /data/units.json'
```

Never run `pnpm db:seed` in production: it refuses to, and its sample content must not reach real
data. The first super admin creates everyone else in Pengguna.

## 7. First deploy (production, 2026-11)

1. Database roles (§ 4) and `.env` (§ 2).
2. Run the Deploy workflow by hand. It applies every migration on the empty database.
3. `db:regions`, then `db:starter --confirm`, then a manual Deploy run so the pages show it (§ 6).
   The owner runs `auth:create-user` for the first super admin.
4. Smoke test:
   - public pages and `/admin/masuk`;
   - upload a photo (R2);
   - send a test partner application (delete it before launch);
   - `curl -sI https://dash.beccourses.com | grep -i x-robots` → `noindex`;
   - `/robots.txt` → `Disallow: /`.
5. The BEC team checks the starter content (dummy parts are listed in
   `src/db/seed/starter/content.ts`), replaces the sample photos and adds the rest in admin.

## 8. Launch on beccourses.com

Launched on 2026-12-29. Tracked in tasks APX-301 (noindex), APX-302 (redirects), APX-303 (launch checklist).

The new site is released and checked on the server first; visitors move only when DNS changes (ADR-053).

**Before launch day** (visitors notice nothing):

1. Content approved by the client, no test data left.
2. The old WordPress site was not backed up (no access). Keep its hosting active and do not change it: it also serves the
   email and is the way back.
3. Install `deploy/Caddyfile` (it already serves `beccourses.com` and `www.`) and reload Caddy (§ 3). Without the `www.`
   block, visitors of `www.` would get an empty page after the DNS change.
4. Cloudflare: Full (strict) Configuration Rule for `beccourses.com` and `www.beccourses.com`.
5. Cloudflare: export the DNS records and note the A and AAAA records of `beccourses.com`, the way back.

**Launch day:**

1. Nobody edits content. Back up the database: `sudo systemctl start bec-backup.service`.
2. GitHub `production` variables: `NEXT_PUBLIC_SITE_URL=https://beccourses.com`, `SITE_INDEXING=true`. Same in
   `/srv/bec/.env` (edit it as `deploy`, so its owner and mode stay).
3. Release `staging` → `main`. A new commit matters: `deploy.sh production rollback` then returns to the build for `live.`.
   The workflow's last step, the check of the public URL, fails because `beccourses.com` is still the old site.
4. Check on the server, before anyone sees it: `curl -k --resolve beccourses.com:443:127.0.0.1 https://beccourses.com/…`
   for pages, `robots.txt`, `sitemap.xml` and the old addresses, and the same for `www.`. Stop here if anything fails.
5. DNS: A record of `beccourses.com` → server IP (proxied), and **delete its AAAA record**, which points to the old
   hosting. `www` is a CNAME and follows. Leave every other record alone, above all MX, `mail`, SPF and DKIM.
6. Cloudflare: purge `/robots.txt`, `/sitemap.xml` and `/favicon.ico` of `beccourses.com` by URL.
7. Check from outside, then re-run the failed workflow job:
   - canonical URLs, `robots.txt` (names the sitemap) and the absence of `X-Robots-Tag` on `beccourses.com`;
   - `/sitemap.xml` lists `https://beccourses.com` addresses, and `/kemitraan-bec/` leads to `/kemitraan`;
   - `http://` and `www.` lead to the main domain; `dash.` stays the test site, still noindex;
   - sign in, photo upload and the partner form work; an email to and from the domain arrives.
8. Redirect `live.` to `beccourses.com` in `deploy/Caddyfile` (temporary, ADR-053), and move the uptime monitor to `beccourses.com`.
9. Search Console: verify the domain and submit `https://beccourses.com/sitemap.xml`. Watch 404s in the Caddy logs for two weeks.

**Way back:** restore the A and AAAA records and purge the three URLs. Then undo the `live.` redirect, the variables and
`.env`, and run `deploy.sh production rollback`. Never restore the database: applications sent meanwhile would be lost.

## 9. Troubleshooting

| Symptom                               | Look at                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Deploy failed at backup or migrations | Workflow log. The old release is still running; fix the migration and release again.              |
| New release not healthy               | `docker compose logs --tail 200 app` (with `BEC_TAG` set). The previous release was restarted.    |
| 502 from Cloudflare                   | `docker compose ps`, `curl 127.0.0.1:3000/api/health`, `docker compose logs caddy`                |
| 521/522 from Cloudflare               | UFW rules (`sudo ufw status`), the Cloudflare timer (`systemctl status bec-cloudflare-ufw.timer`) |
| Health says database unreachable      | Sumopod status, `DATABASE_URL`, connection count                                                  |

## 10. Backups

Every night at 02:00 WIB `bec-backup.timer` runs `/srv/bec/backup.sh run` as `deploy` (ADR-050). It dumps the
production database, checks the dump, uploads it to the private R2 bucket `bec-backups` and reports to Healthchecks.io, which
sends an alert when a run fails or does not happen.

| Prefix     | Written                               | Deleted by the bucket's lifecycle rule |
| ---------- | ------------------------------------- | -------------------------------------- |
| `daily/`   | every run                             | after 14 days                          |
| `monthly/` | the first successful run of the month | after 180 days                         |

The same job runs before a production release migrates the database (§ 5), so a release that damages data can be undone.
Photos (`bec-production`) and staging are not part of the backup.

### Install

1. An admin copies `deploy/backup.sh` and `deploy/setup-backup.sh` to `/srv/bec` (owner `deploy`, mode 755) and
   `deploy/systemd/*` to `/etc/systemd/system`.
2. A person runs `sudo /srv/bec/setup-backup.sh` in their own terminal and enters the R2 token `bec-backups-server`
   ("Object Read & Write", this bucket only) and the Healthchecks.io ping URL. No AI or CI sees these values.
3. `sudo systemctl daemon-reload && sudo systemctl enable --now bec-backup.timer`.
4. First run and proof: `sudo systemctl start bec-backup`, then the restore test below.

Healthchecks.io check: cron `0 2 * * *`, timezone Asia/Jakarta, grace time 1 hour.

### Check

```bash
sudo -u deploy /srv/bec/backup.sh list          # stored backups
sudo -u deploy /srv/bec/backup.sh restore-test  # restore the newest one into a throwaway Postgres
systemctl list-timers bec-backup.timer          # next run
journalctl -u bec-backup -n 50                  # last runs
```

`restore-test` never writes to the live database. Run it after changing the job and every few months.

### Restore

Restoring replaces live data, so a person decides it. Restore into a **new** database first, check it, then switch:

1. Download the dump from the bucket (Cloudflare dashboard, R2, `bec-backups`).
2. As the Sumopod admin user: `create database bec_restore owner bec_app;`
3. `pg_restore --no-owner --no-privileges --exit-on-error --dbname=<bec_app URL of bec_restore> <file>` with
   PostgreSQL 17 tools.
4. Grant `bec_build` its read access again (§ 4), point `DATABASE_URL` in `/srv/bec/.env` and the GitHub secret
   `BUILD_DATABASE_URL` to `bec_restore`, then run the Deploy workflow.

## 11. Refreshing staging

Replaces the staging data with a copy of production, whenever the test site needs current content:

```bash
sudo -u deploy /srv/bec/refresh-staging.sh --confirm
```

- One way: production is only read. The script refuses any target other than the database `bec_staging` and the bucket
  `bec-staging`.
- Everything entered on staging is lost. The replacement is one transaction: if it fails, staging keeps its data.
- Applicants' names, numbers, emails and texts are replaced in the same transaction. Notes on applicants, sessions,
  reset links and the audit and notification logs are not copied. Unit data and staff accounts are, so staff sign in
  with their production password, and a unit's WhatsApp button on staging reaches the real partner.
- New photos are copied; nothing is deleted from either bucket.
- It then applies the migrations of the running staging release and restarts it. Run the Deploy workflow on `staging`
  afterwards to rebuild the prerendered public pages.
