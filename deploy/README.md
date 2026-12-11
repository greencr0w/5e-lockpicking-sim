# Self-hosting with Docker

The app runs as one container. Every push to `main` builds and publishes it to the GitHub Container Registry as `ghcr.io/greencr0w/5e-lockpicking-sim` (amd64 and arm64), so the server needs neither the source code nor a build.

It can run side by side with Genesis Terminal: the container is called `lockpick`, its volume `lockpick-data`, and the test-server port defaults to 8081.

## Before the first deploy (once)

1. **Merge the pull request that adds the publish workflow.** The image only exists after the **Publish Docker image** workflow has run on `main`. Check the repository's **Actions** tab for a green run.
2. **Make the package public.** New GitHub packages start private, and a private one fails to pull with *denied* or *unauthorized*. On GitHub open your profile, **Packages**, `5e-lockpicking-sim`, **Package settings**, then **Change visibility** to Public. (Or sign the server in instead; see **Private image** below.)

## Plain-http test server with Komodo

1. In Komodo, **Stacks**, **New Stack**, choose the server, and set the mode to **UI Defined**.
2. Paste the compose file below (it is also in [`komodo-stack.yml`](komodo-stack.yml)).
3. **Save**, then **Deploy**. ("Config Missing" means it wasn't saved yet.)
4. Open `http://<server address>:8081`, choose **Sign in**, and create the admin account straight away: the first account made becomes the admin.

```yaml
services:
  lockpick:
    image: ghcr.io/greencr0w/5e-lockpicking-sim:latest
    container_name: lockpick
    restart: unless-stopped
    ports:
      - "8081:8080"
    environment:
      COOKIE_SECURE: "false"
    volumes:
      - lockpick-data:/data

volumes:
  lockpick-data:
```

- **Another port:** change only the left number in `"8081:8080"`. The app always listens on 8080 inside the container.
- **`COOKIE_SECURE: "false"`** is needed on plain http, or sign-in won't stick. Remove it once the site is behind https.
- **Data:** accounts, saved locks, rooms and the nightly backups live on the `lockpick-data` volume, which survives redeploys and image updates. Komodo prefixes it with the stack name, so keep the same stack.
- **Updating:** in Komodo, **Pull Images** then **Deploy** (or **Redeploy**) on the stack. `latest` always points at the newest build of `main`; pin a build with a tag from the table below.

## Behind SWAG (https, own subdomain)

1. **Find SWAG's network.** Run `docker network ls` and note the network your SWAG container uses (often `swag_default` or `swag`).
2. **Get the compose file.** In a new folder on the server:
   ```sh
   mkdir 5e-lockpicking-sim && cd 5e-lockpicking-sim
   curl -fsSLO https://raw.githubusercontent.com/greencr0w/5e-lockpicking-sim/main/docker-compose.yml
   curl -fsSL -o .env https://raw.githubusercontent.com/greencr0w/5e-lockpicking-sim/main/.env.example
   ```
   Edit `.env` and set `SWAG_NETWORK` to the network from step 1.
3. **Pull and start.** `docker compose pull && docker compose up -d`
4. **Point SWAG at it.** Download [`lockpick.subdomain.conf.sample`](lockpick.subdomain.conf.sample) to SWAG's `/config/nginx/proxy-confs/lockpick.subdomain.conf`, set `server_name` to your subdomain, add the subdomain to SWAG's certificate (`SUBDOMAINS` setting) and to Cloudflare DNS, then `docker restart swag`.
5. **Create the admin account** as above, then check `docker inspect --format '{{.State.Health.Status}}' lockpick` says `healthy`.

**Updating:** in the same folder, `docker compose pull && docker compose up -d`. Run `docker image prune` now and then to remove old images.

## Choosing a version

`LOCKPICK_TAG` in `.env` (or the tag after `:` in the Komodo compose) picks the image.

| Tag | What it is |
| --- | --- |
| `latest` (default) | The newest build of `main` |
| `0.2.0`, `0.2` | A tagged release (published when a `v0.2.0` git tag is pushed) |
| `sha-1a2b3c4` | One exact build; use it to pin or roll back |

Older tags are listed on the [package page](https://github.com/greencr0w/5e-lockpicking-sim/pkgs/container/5e-lockpicking-sim).

## Private image

If you'd rather keep the package private, sign the server in to the registry with a [personal access token](https://github.com/settings/tokens) (classic, `read:packages` scope only):
```sh
echo <token> | docker login ghcr.io -u greencr0w --password-stdin
```
In Komodo, add the same token as a registry account for `ghcr.io` instead (**Settings**, **Providers**), and pick it on the stack.

## Quick local test

```sh
docker run -d --name lockpick-test -p 8081:8080 -v lockpick-test-data:/data -e COOKIE_SECURE=false ghcr.io/greencr0w/5e-lockpicking-sim
```
Open http://localhost:8081. Remove it with `docker rm -f lockpick-test`.

## Building from source

Clone the repository, create `.env` as above, and run
```sh
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```
The build runs the test suite first and stops if a test fails.

## Backups and passwords

The database (`eghs.db`) is on the data volume. The server writes a nightly copy to `backups/` on the same volume and keeps 7. Copy that folder off the machine now and then, for example `docker cp lockpick:/data/backups ./lockpick-backups`.

If a player forgets their password, the admin opens their account page, picks the user and sends them the reset link. Deleting `eghs.db` removes every account, so restore a backup instead if the admin is locked out.

## Troubleshooting

- *"denied" or "unauthorized" on pull*: the package is still private, or the publish workflow hasn't run yet. See **Before the first deploy**.
- *"manifest unknown" on pull*: no image with that tag exists yet; check the Actions tab and the package page.
- *Signed out on every page load*: the site is on plain http without `COOKIE_SECURE: "false"`.
- *"port is already allocated"*: another container (Genesis Terminal, perhaps) uses that host port; change the left number.
- *"network swag_default declared as external, but could not be found"*: `SWAG_NETWORK` in `.env` doesn't match `docker network ls`.
- *502 Bad Gateway from SWAG*: the container isn't on SWAG's network, or `docker logs lockpick` shows it failed to start.
- *"no matching manifest"*: the server isn't amd64 or arm64; build from source instead.
