# Hosting

Grotti is one container. It serves the web app and the API on port 3000 and saves everything in `/data`.

## Start

On the machine that runs Docker, in a folder for Grotti:

```sh
curl -O https://raw.githubusercontent.com/fiddur/grotti/main/docker-compose.yml
docker compose up -d
docker compose logs grotti | grep "Setup code"
```

The setup code is for the first account, which gets to run the server. It is the same each time the server
starts.

`curl http://localhost:3000/api/health` answers `{"ok":true,"build":"<commit>"}` when the server works, and
Docker checks the same address by itself.

## HTTPS with Apache on another machine

Passkeys and offline use only work over HTTPS, so put a reverse proxy with a certificate in front.
[apache.conf](apache.conf) is a complete site for Apache 2.4. On the Apache machine:

```sh
sudo a2enmod ssl proxy proxy_http headers http2
sudo cp apache.conf /etc/apache2/sites-available/grotti.conf   # change the name, certificate and Docker address
sudo a2ensite grotti
sudo apachectl configtest && sudo systemctl reload apache2
```

- **One host name of its own.** Grotti has to be at the root of its address, not in a folder under another site.
- **Decide the address before the first account.** Passkeys are tied to it.
- **Pass everything on**, also `/api/events`, `/mcp`, `/oauth/` and `/.well-known/`. A certificate tool that
  answers `/.well-known/acme-challenge/` itself is fine.
- **Do not let the proxy buffer answers**, or live updates arrive late. Apache doesn't. In nginx it is
  `proxy_buffering off`.

The traffic between the two machines is not encrypted, so keep it on a network you trust. Docker opens the port
past firewalls such as ufw. To listen on one address only, copy
[.env.example](../.env.example) to `.env` beside `docker-compose.yml` and set `GROTTI_LISTEN`. If Apache runs
on the same machine as Docker, use `GROTTI_LISTEN=127.0.0.1:3000`.

## Update

```sh
docker compose pull
docker compose up -d
```

The database is brought up to date when the server starts. Images are published as:

| Tag            | What it is                                  |
| -------------- | ------------------------------------------- |
| `main`         | The latest release                          |
| `develop`      | The latest that is built, not yet a release |
| `sha-<commit>` | One build, for staying on it or going back  |

Choose one with `GROTTI_TAG` in `.env`. Going back to an older image does not undo changes to the database, so
take a backup first.

## Backup

Everything is in the volume `grotti_data`. Stop the server while you copy it:

```sh
docker compose stop
docker run --rm -v grotti_data:/data:ro -v "$PWD":/backup alpine tar czf /backup/grotti-backup.tar.gz -C /data .
docker compose start
```

To restore into an empty volume, before the first start on a new machine:

```sh
docker compose create
docker run --rm -v grotti_data:/data -v "$PWD":/backup alpine tar xzf /backup/grotti-backup.tar.gz -C /data
docker compose start
```

Keep backups private, since they hold everything people have written.

## Settings outside the browser

None are needed. These environment variables exist for special cases:

| Variable     | Meaning                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------- |
| `SOURCE_URL` | Where “Source code” points. The AGPL asks you to change it if you run a modified Grotti.      |
| `PORT`       | The port inside the container, 3000.                                                          |
| `DATA_DIR`   | Where everything is saved, `/data`. A folder instead of a volume must belong to user id 1000. |
