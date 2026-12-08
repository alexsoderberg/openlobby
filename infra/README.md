# Operations (infra)

The stack runs with Docker Compose on one Raspberry Pi 5 (ADR 0008, ADR 0009). It needs Docker Compose 2.24.4 or later (the `!override` tag of `compose.pi.yaml` needs 2.24.4), GNU make, bash, curl and openssl. Configuration comes from `infra/.env` (see `.env.example`).

## Local start

1. Create a Discord application for development (not the production one). Register `https://localhost/api/auth/callback` as its redirect URI.
2. Run `make dev-certs`. It creates a self-signed certificate for `localhost` in `infra/dev-certs/live/openlobby/` (git ignores it). That directory is mounted read-only at `/etc/letsencrypt`, the same layout as production.
3. Copy `infra/.env.example` to `infra/.env` and fill in the values.
4. Run `make dev`, or `make dev SERVICE=calendar` for one service with its dependencies. Open https://localhost and accept the warning for the self-signed certificate.

Only `edge` publishes ports (80 and 443). `auth` (Discord), `calendar` (Blizzard) and `certbot` (Let's Encrypt) also have an egress network; every other container sits on an internal network (ADR 0008 review 5).

Database role passwords are set only when the `pgdata` volume is first initialised, by `infra/postgres/init`. Changing a value in `infra/.env` later does not change the role. To change a password, run `ALTER ROLE <role> PASSWORD '<value>';` in the postgres container, then update `infra/.env` and recreate the service that uses it.

## Blizzard client (ADR 0029)

`calendar` reads item names and icons from the Blizzard Game Data API. Create a client at https://develop.battle.net (client credentials, one client per environment), then put its ID and secret in `BLIZZARD_CLIENT_ID` and `BLIZZARD_CLIENT_SECRET` in `infra/.env`. The secret is never committed. The client ID and secret are required in production; in development they are optional, and without them calendar starts with a warning and every item shows "Name not available". `BLIZZARD_REGION` (default `eu`) selects the API region. `BLIZZARD_NAMESPACE` defaults to `static-forever-<region>` and is overridden only when a verified namespace is needed.

## Discord redirect URIs

| Environment | Redirect URI | Discord application |
|---|---|---|
| Local | `https://localhost/api/auth/callback` | development |
| Production | `https://<domain>/api/auth/callback` | production |

## Production: first certificate (ADR 0009)

1. Point the DNS name at the home's public IPv4 and forward ports 80 and 443 from the router to the Pi.
2. Start `edge` with the bootstrap override, which serves only the ACME challenge:
   `docker compose -f infra/compose.yaml -f infra/compose.bootstrap.yaml up -d edge`
3. Obtain the certificate. The lineage is named `openlobby`, which is the path edge reads:
   `docker compose -f infra/compose.yaml run --rm --entrypoint certbot certbot certonly --webroot -w /var/www/acme --cert-name openlobby -d <domain> -m <email> --agree-tos --no-eff-email`
4. Start everything: `docker compose -f infra/compose.yaml up -d --build --wait`. The new `edge` replaces the bootstrap one.

## Behind an existing nginx (Raspberry Pi)

When the host already runs nginx for other apps on ports 80 and 443, the host stays the entry point and edge runs without TLS on loopback. Use `infra/compose.pi.yaml` on top of `compose.yaml`: edge publishes only `127.0.0.1:8088`, plain HTTP, and `certbot` does not start. Skip the first-certificate and renewal steps above; the host's certbot does TLS.

1. Put the host server block for the subdomain in place. The port 80 block proxies to edge and has no TLS yet; certbot adds the 443 block:

   ```nginx
   server {
       listen 80;
       server_name <subdomain>;

       # Live updates (ADR 0019): unbuffered. Connection "" stays because this location sets Host and X-Forwarded-For itself, so the lines stay together.
       location = /api/live-updates {
           proxy_pass http://127.0.0.1:8088;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $remote_addr;
           proxy_set_header Connection "";
           proxy_http_version 1.1;
           proxy_buffering off;
       }

       location / {
           proxy_pass http://127.0.0.1:8088;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $remote_addr;
       }
   }
   ```

   Check and reload: `sudo nginx -t && sudo systemctl reload nginx`. If this port 80 block was in place before the live-updates location was added, add that location to it now.

2. Set `DISCORD_REDIRECT_URI=https://<subdomain>/api/auth/callback` in `infra/.env`, and register the same URI in the Discord application used for production.
3. Start the stack. If it ever ran without the overlay, first remove its network, which has no pinned subnet: `docker compose -p openlobby -f infra/compose.yaml down` and `docker network rm openlobby_public`. Then run `docker compose -f infra/compose.yaml -f infra/compose.pi.yaml up -d --build --wait`. A stack started before the gateway was pinned must run `docker compose -p openlobby -f infra/compose.yaml -f infra/compose.pi.yaml down` and then the `up` above, so that the network is recreated; volumes and data are kept.
4. Get the certificate: `sudo certbot --nginx -d <subdomain>`. Answer yes to the redirect question. Certbot writes the 443 block, copies the proxy locations into it, adds the redirect to the port 80 block, checks the configuration and reloads nginx. Certbot's own timer renews the certificate.
5. Add HSTS to the 443 block that certbot wrote, then check and reload: `add_header Strict-Transport-Security "max-age=300" always;`, then `sudo nginx -t && sudo systemctl reload nginx`. Certbot does not add it. Raise it to 31536000 once HTTPS is proven stable.
6. Test of the trust boundary:
   - `docker network inspect openlobby_public --format '{{range .IPAM.Config}}{{.Gateway}}{{end}}'` must print `10.231.0.1`.
   - `docker compose -f infra/compose.yaml -f infra/compose.pi.yaml logs edge` must show the caller's IP in the first field of each line, not `10.231.0.1`. If it shows `10.231.0.1`, the real-IP settings do not work and the login limit is shared by everyone.

Live updates (ADR 0019): the `location = /api/live-updates` of step 1 must also be in the 443 block that certbot wrote, or the host nginx buffers the stream and updates do not arrive. Certbot copies it with the other locations; if `sudo grep -n live-updates /etc/nginx/sites-enabled/*` finds it only in the port 80 block, paste the same location into the 443 block, then check and reload.

Edge trusts `X-Forwarded-For` only from `10.231.0.1`, the bridge gateway of the pinned `public` subnet in `compose.pi.yaml`, so login rate limits apply per person. The host nginx replaces the header with `$remote_addr`, so a client cannot choose its address. Any process on the Pi can reach `127.0.0.1:8088` and so set the client address that the login limit uses. This is accepted because the Pi and its apps belong to the owner. Change the subnet and `TRUSTED_PROXY_ADDRESS` together if it overlaps the home LAN. The default setup (`compose.yaml` alone) trusts no forwarded header.

Architectures: all base images (`golang`, `node:22-alpine`, `nginx:1.31.2-alpine`, `postgres:17`, distroless, `certbot/certbot`) have a `linux/arm64` variant, and no Dockerfile pins a platform or `GOARCH`. The frontend lockfile has the arm64 musl packages of the build tools (rolldown, lightningcss, Tailwind oxide). The images have not been built on arm64 yet; CI builds on amd64 runners only.

## Certificate renewal

The `certbot` container runs `certbot renew` every 12 hours. Nginx reads the certificate only at start or reload, so run a reload on the host once a day (a reload without a change does nothing):

`30 4 * * * cd <repository> && docker compose -f infra/compose.yaml kill -s HUP edge`

Monitoring of the expiry date is not set up yet.

## Container users and capabilities (ADR 0008, 0009 operations base)

- `edge`: the Nginx master runs as root (it binds 80 and 443 and reads the key at start and reload). The workers run as `nginx` (uid 101). The container drops all capabilities and adds only `CHOWN`, `SETGID`, `SETUID` and `NET_BIND_SERVICE`. If startup fails with a permission error, add only the capability named in the error and record it in ADR 0009.
- `certbot`: runs as root with all capabilities dropped. It writes the root-owned certificates that edge reads.
- `frontend`: runs as uid 101 with all capabilities dropped. Nginx needs `/var/cache/nginx` to be writable by uid 101 at start, so it is a tmpfs owned by uid 101 (mode 0755). The tmpfs lives in RAM and is cleared when the container stops.
- `postgres`: starts as root for the image's entrypoint, then runs the server as the `postgres` user. Capabilities: `DAC_OVERRIDE`, `FOWNER`, `SETGID`, `SETUID`, all others dropped. `SETUID` and `SETGID` are for the switch to the `postgres` user (gosu). `FOWNER` is for the `chmod` of the data directory and `DAC_OVERRIDE` for `find` on the 0700 directory, both at restart. `CHOWN` is not needed, because the named volume `pgdata` is already postgres-owned. A bind mount or a root-owned volume would need `CHOWN`.
- PostgreSQL's configuration sets `listen_addresses = '*'`, because the file replaces the image's default. Access is limited by `pg_hba` and by the internal `data` network.
- The Go services will run as the `nonroot` user of their base image (uid 65532).
- `make dev-certs` sets the development key to mode 0644. Edge runs as root without `CAP_DAC_OVERRIDE`, so a key with mode 0600 owned by the host user cannot be read.

Known limits, each a shortcut in the ADRs:
- Traffic between the services and PostgreSQL uses `sslmode=disable` on the internal `data` network (ADR 0008, item 8).
- Request bodies over 16 KiB are written to Nginx's temporary directory on the container disk. The temporary files hold no secret and are removed when the request ends (ADR 0009, item 4).

## Smoke test

`make smoke` starts the stack with the development certificate and checks the Nginx configuration (including the live updates location), the network members, the login rate limit, the anonymous live updates request, that no secret reaches a log and the PostgreSQL logging settings. The test cannot pass until the gateway, auth, calendar and frontend images exist.

Not automated: the two-client live update check (a change by client B reaches the stream of client A within 5 seconds, through edge). The stream needs a logged-in session, and the smoke test has no Discord login and must not write to the auth database. It is a manual check after deploy, per ADR 0019 Amendment 2026-12-08, section "Manual check after deploy". The user did it on 2026-12-08 with two browsers, with success.

## Rollback

Set `OPENLOBBY_VERSION` in `infra/.env` to the previous tag, and run `docker compose -f infra/compose.yaml up -d --wait`. The previous images must still exist. Schema changes are rolled back by hand, only when needed: `docker compose -f infra/compose.yaml run --rm auth-migrate migrate down` (or `calendar-migrate`), after reading the comment at the top of that migration for lost data.

Run the schema rollback before changing the tag, while `OPENLOBBY_VERSION` is still the new tag, because the previous image does not have the newer migration file. Migration 0012 of calendar (game cover removed) restores the constraint only; the covers it deleted are not restored.
