<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-on-dark.svg">
  <img src="docs/images/logo.svg" alt="Grotti" height="72">
</picture>

Shopping lists that stay in step between everyone who shops, and a pantry that knows what is already at home.
Self-hosted, on the web and Android, with the same functions for other apps and for assistants over MCP.

> **Still growing.** Households, shared lists, the pantry and recipes from [Byggvir](https://github.com/fiddur/byggvir)
> work on the web and in the Android app. Assistants and other apps can use all of it too.

<p>
  <img src="docs/images/list.png" alt="A list while two people shop from it, section by section in store order, with one thing open" height="300">
  <img src="docs/images/list-phone.png" alt="The same list in the store, on a phone in dark mode" height="300">
  <img src="docs/images/pantry.png" alt="The pantry by place, with how much there is on each shelf" height="300">
  <img src="docs/images/list-android.png" alt="A list at home in the Android app, with labels, two things selected and what can be done with them" height="300">
  <img src="docs/images/recipe.png" alt="A recipe from Byggvir, with what is at home and what is short" height="300">
</p>

- Someone ticks a thing off, and it shows at once for the others.
- At home you select several things at once, to label them "Needed now" or "If found", remove them or put them in the
  pantry. Each household has its own labels, with emojis.
- In the store the list goes by section, in the order you walk. What is sold out is left for next time.
- It works in a store without signal. Changes are merged when the connection is back.
- The shopping goes from the list to its place in the pantry, and the pantry says where things are, down to the box.
- What one removed and another changed stays, with a mark, until someone chooses.
- In Sweden, a list can [follow one in ICA's app](docs/ICA.md), both ways.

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

## Translate it

Grotti speaks Swedish and English. Each language is one file, and [Translating](docs/TRANSLATING.md) tells how to add
yours.

## Licence

[AGPL-3.0-or-later](LICENSE). The fonts Figtree and Gabarito are under the
[SIL Open Font License](apps/web/public/licences).
