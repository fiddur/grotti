<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-on-dark.svg">
  <img src="docs/images/logo.svg" alt="Grotti" height="72">
</picture>

Shopping lists that stay in step between everyone who shops, and a pantry that knows what is already at home.
Self-hosted, on the web and Android, with the same functions for other apps and for assistants over MCP.

> **Being built.** Accounts, households and recipes from
> [Byggvir](https://github.com/fiddur/byggvir) work. The pages for lists and the pantry come next.
> There is no release yet, so to look at it now, follow [Before the first release](docs/HOSTING.md#before-the-first-release).

<p>
  <img src="docs/images/household.png" alt="A household with its people, storage places and store order" height="300">
  <img src="docs/images/recipe.png" alt="A recipe from Byggvir, with what is at home and what is short" height="300">
  <img src="docs/images/join-phone.png" alt="An invitation to a household, on a phone in dark mode" height="300">
</p>

## Run it

```sh
curl -fO https://raw.githubusercontent.com/fiddur/grotti/main/docker-compose.yml
docker compose up -d --wait
docker compose logs grotti | grep "Setup code"
```

Then open it in a browser and make the first account with the setup code.

The server needs:

- **Docker** with Compose, on a 64-bit x86 machine.
- **A volume** for `/data`, which Compose makes. Everything Grotti saves is there.
- **HTTPS in front.** A reverse proxy handles the certificate and passes everything on to port 3000.

There is no other database and nothing to configure in files. [Hosting](docs/HOSTING.md) has the Apache setup,
ways to sign in, updates and backup.

## Connect to it

Assistants use `/mcp` on your server, scripts use an API key, and other apps ask you first. You pick what each may
do, and on which lists. [The API](docs/API.md) has the details.

## Work on it

Node 24 and pnpm. The conventions are in [CLAUDE.md](CLAUDE.md).

```sh
pnpm install
pnpm dev:backend   # http://localhost:3000
pnpm dev:web       # http://localhost:5173, passes the rest on to the backend
pnpm check && pnpm test
```

## Licence

[AGPL-3.0-or-later](LICENSE). The fonts Figtree and Gabarito are under the
[SIL Open Font License](apps/web/public/licences).
