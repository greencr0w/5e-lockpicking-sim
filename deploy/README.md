# Self-hosting with Docker and SWAG

The app runs as one container. It joins SWAG's Docker network and is reached through SWAG on its own subdomain; it publishes no ports of its own.

1. **Find SWAG's network.** Run `docker network ls` and note the network your SWAG container uses (often `swag_default` or `swag`).
2. **Get the code.** `git clone https://github.com/greencr0w/sfhs-public.git && cd sfhs-public`
3. **Build and start.** `SWAG_NETWORK=<that network> docker compose up -d --build`
   The build runs the test suite first; it stops if a test fails.
4. **Point SWAG at it.** Copy `deploy/eghs.subdomain.conf.sample` to SWAG's `/config/nginx/proxy-confs/eghs.subdomain.conf`, set `server_name` to your subdomain, add the subdomain to SWAG's certificate (`SUBDOMAINS` setting) and to Cloudflare DNS, then `docker restart swag`.
5. **Check it.** Open `https://<subdomain>.<your domain>`. `docker inspect --format '{{.State.Health.Status}}' eghs` should say `healthy`.

**Updating:** `git pull && docker compose up -d --build`. The `eghs-data` volume survives updates.

**Backups:** in stage 1 encounters live in each browser's local storage, so use **Export all** in the app and keep the file somewhere safe. From stage 3 the server database is on the `eghs-data` volume and gets a nightly backup.

**Local test without SWAG:** uncomment the `ports` lines in `docker-compose.yml`, remove the `networks` sections, and open http://localhost:8080.
