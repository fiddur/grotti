# Grotti conventions

Grotti is shared shopping lists and a household pantry: a server with an API and MCP, a web app and a native
Android app. It uses the same tools and conventions as [Byggvir](https://github.com/fiddur/byggvir).

## Where things are

- `packages/shared`: Zod schemas (`src/schemas`), their types, texts in Swedish and English (`src/texts`), and
  rules that the server and the apps share.
- `apps/backend`: Fastify server. `services/<area>.ts` does the work, `routes/<area>.ts` answers HTTP.
- `apps/web`: Preact app. `src/app.css` starts with every color as a variable, light and dark.
- `apk/`: where CI puts `grotti.apk` before the image is built. The server then offers it at `/app/grotti.apk`.
- `tryouts/image.ts`: starts a built image on an empty volume and looks at it in a browser. CI runs it before
  anything is published.
- `docs/HOSTING.md`, `docs/apache.conf`: what someone who runs a server needs.

## Code

- TypeScript everywhere, pnpm workspace. The backend runs on Node's type stripping, so no enums, no parameter
  properties, and imports carry the `.ts` extension.
- Functional style: no classes, dependencies passed in as a `deps` object, no type casting.
- No comments, unless a line would look like a mistake without one.
- Field names are `snake_case` from database to API to web. Schemas are named `<Name>Schema` and their types
  `<Name>`.
- The web app imports types, texts and shared rules from `@grotti/shared`, never `@grotti/shared/schemas`,
  which brings Zod.
- Database queries are synchronous. New migrations come from `pnpm --filter grotti-backend db:generate`, and a
  migration that has reached `develop` is never changed.
- Settings are made in the browser by the superadmin and saved in the database, not in environment variables.
- Every function is offered over both REST and MCP, backed by the same service function.

## The apps

- Every screen works in light and dark by the system's setting, on phone and wide windows, and in Swedish and
  English. Use the color variables, never a color of its own.
- Nothing is fetched from other sites. The server's content security policy stops it.
- Links to `/app/grotti.apk` need `download="grotti.apk"`, or the router takes them for a page of the web app.
- A proxy closes a connection that has been silent for a minute, so `/api/events` has to send something more
  often than that.

## Versions

- The version in the root `package.json` is the only one, for the server, the web app and the Android app.
- Raise it when people would notice the change, and always when phones need the new app. The release goes first
  in `apps/backend/src/changelog.ts`, in Swedish and English, in plain words.
- `oldestApp` in `apps/backend/src/version.ts` is the oldest Android app the server syncs with.

## Branches

- Work goes to `develop` in pull requests. Each is reviewed by a separate reviewer at the highest care, and is
  merged when its findings are settled and CI is green.
- `main` is what people run. It only gets release pull requests from `develop`, which have been tried out and
  which Fredrik approves.
- A release is merged with a merge commit, never squashed, so that the branches stay joined.
- CI publishes `ghcr.io/fiddur/grotti:develop` and `:main`, each release by its version, and `:pr-<number>` for a
  release pull request, so that it can be tried out. Builds also get `:sha-<commit>`, but when several merges
  come close together some of them are skipped.

## Before pushing

`pnpm fix`, `pnpm check` and `pnpm test`. When the image or a screen changed, also:

```sh
docker build -t grotti:tried . && pnpm tryout grotti:tried
```

It uses the installed Chrome, or the browser that `CHROMIUM` points at, and saves pictures in `shots/`.

## Documentation

- `README.md` is what people meet on GitHub: short, with pictures of the real app in `docs/images`. A pull
  request that builds a screen worth showing adds its picture. Long lists and details go in `docs/`.
- When behavior changes, the documents that describe it change in the same pull request.
