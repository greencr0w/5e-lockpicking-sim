# Self-hosting with Docker and SWAG

The app runs as one container. It joins SWAG's Docker network and is reached through SWAG on its own subdomain; it publishes no ports of its own.

1. **Find SWAG's network.** Run `docker network ls` and note the network your SWAG container uses (often `swag_default` or `swag`).
2. **Get the code.** `git clone https://github.com/greencr0w/sfhs-public.git && cd sfhs-public`
3. **Build and start.** `SWAG_NETWORK=<that network> docker compose up -d --build`
   The build runs the test suite first; it stops if a test fails.
4. **Point SWAG at it.** Copy `deploy/eghs.subdomain.conf.sample` to SWAG's `/config/nginx/proxy-confs/eghs.subdomain.conf`, set `server_name` to your subdomain, add the subdomain to SWAG's certificate (`SUBDOMAINS` setting) and to Cloudflare DNS, then `docker restart swag`.
5. **Create the admin account.** Open the site and choose **Sign in**. The first account made becomes the admin, so do this straight away. Invite players from your account page.
6. **Check it.** Open `https://<subdomain>.<your domain>`. `docker inspect --format '{{.State.Health.Status}}' eghs` should say `healthy`.

**Updating:** `git pull && docker compose up -d --build`. The `eghs-data` volume survives updates.

**Backups:** the database (`eghs.db`) is on the `eghs-data` volume. The server writes a nightly copy to `backups/` on the same volume and keeps 7. Copy that folder off the machine now and then, for example `docker cp eghs:/data/backups ./eghs-backups`. **Export all** in the app still works as a second copy.

**Forgotten passwords:** the admin opens their account page, picks the user and sends them the password reset link. If the admin forgets theirs, stop the container and delete the volume's `eghs.db` only as a last resort (it removes every account); restoring a backup is better.

**Local test without SWAG:** uncomment the `ports` lines in `docker-compose.yml`, remove the `networks` sections, and open http://localhost:8080. To reach it from another device over plain http, also set `COOKIE_SECURE=false`, or sign-in cookies won't stick.
