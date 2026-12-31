# Grotti conventions

Grotti is shared shopping lists and a household pantry: a server with an API and MCP, a web app and a native
Android app. It uses the same tools and conventions as [Byggvir](https://github.com/fiddur/byggvir).

## Where things are

- `packages/shared`: Zod schemas (`src/schemas`), their types, and rules that the server and the apps share.
- `languages`: every text of both apps and the emails, one file per language, and the names of units. `en.json` is the
  original, and what a language lacks is shown in English. `packages/shared/src/texts` reads them for the server and the
  web, and `apps/android/buildSrc` makes Android's texts of them. [docs/TRANSLATING.md](docs/TRANSLATING.md) has the rules
  for texts and for a new language.
- `packages/shared/src/operations/<area>.ts`: every function of Grotti, defined once: its method, path, rights,
  input and answer. REST, the MCP tools, `openapi.json`, the web app's `call` and the Kotlin client are all made
  from it.
- `packages/shared/src/{units,amounts,written,shown}.ts`: units, adding up, what is left to buy, reading what
  someone wrote and showing amounts. `amount-cases/` has their cases as JSON, which the Kotlin versions have to
  pass too. A new rule gets a case there.
- `packages/shared/src/names.ts`: which names are the same, and what a thing is called on a list in a language (`nameIn`,
  with cases in `merge-cases/names.json`). Whatever looks for a thing by name goes through `namesBeside`, never
  `other_names` alone. Rows keep what was written, so a thing remembers its `former_names`, and `nameIn` shows what came
  instead. `thingIdAfter` in `merge/things.ts` decides which thing a row is after a change. The server says in `name_here`
  what an item is called on its list, and the apps put it in `name` in one place each (`copy/shown.ts`, `core/Shown.kt`),
  so no screen has to think of it.
- `packages/shared/src/spots.ts`: where in a place something is, such as a box: the order of spots, which writings are the
  same one, and several with a comma between them. The Kotlin version is `core/Spots.kt`, with the cases in
  `amount-cases/spots.json`.
- `packages/shared/src/merge`: how changes to items and things are merged, for the server and the apps.
  `docs/MERGING.md` has the rules and `merge-cases/` the cases, which the Kotlin version has to pass too.
- `apps/backend`: Fastify server. `services/<area>.ts` does the work, `handlers/<area>.ts` ties it to an
  operation, and `gateway/` lets the caller in, reads the input and answers. `services/access.ts` alone decides
  who sees and manages a list or a household, and `services/sight.ts` logs what someone starts or stops seeing.
- `apps/backend/src/services/feed.ts`: what has changed for someone since a number, from the table `change`, which
  every write logs in. `services/stream.ts` and `routes/events.ts` send the same as it happens, and
  `services/live.ts` knows who is connected. `services/prune.ts` forgets what is older than 30 days.
- `apps/backend/src/routes/sign-in.ts`: what only the browser does, so not operations: signing in, first start,
  moving the server to the address that is visited, adding a way to sign in, and saving secrets.
- `apps/backend/src/testing/house.ts`: `whoMay` tries an operation as everyone in a household, a guest and a
  stranger. Use it for every rule about who may do what.
- `apps/backend/src/services/oauth.ts` and `oauth-clients.ts`: how other apps get in, with the routes in
  `routes/oauth.ts`. `services/apps.ts` is what is connected. Addresses from other people are only asked through
  `deps.ask_outside`, which stops at anything that is not on the open internet. Only a Byggvir that the superadmin has
  listed may be elsewhere (`is_trusted`).
- `apps/backend/src/services/needs.ts` puts what another app needs on a list, `placing.ts` decides on which item, and
  `feeders.ts` knows which apps do. Whatever changes a connection runs inside `changingFeeders`, which tells them who
  see the list.
  `bought.ts` notes what was bought for each need. An item with needs is kept after it is removed, so that it does
  not come back.
- `apps/backend/src/services/byggvir.ts` speaks with a Byggvir, and `recipe-sources.ts` keeps each person's connection.
  Its refresh token changes each time it is used, so renew only through `deps.renewals`, which the server waits for when it
  stops. `comparing.ts` finds ingredients in the pantry. `testing/byggvir.ts` is a Byggvir for tests.
- `apps/backend/src/services/ica.ts` speaks with ICA, which has no official API, and `ica-rules.ts` alone decides what goes
  to and from a linked list. `ica-sync.ts` does one round, `ica-rounds.ts` says when, `ica-links.ts` keeps the links and
  `ica-accounts.ts` the sign-ins. `ica-names.ts` tells which name of an item ICA gets, and `ica-goods.ts` keeps what ICA
  calls its goods. The password is never saved or logged. `testing/ica.ts` is an ICA for tests: change it only to what the
  real one has been seen to answer. `docs/ICA.md` has the rules.
- `apps/backend/src/serve.ts` is the server that `server.ts` starts. A tryout gives it other `deps`.
- `apps/web`: Preact app. `src/app.css` starts with every color as a variable, light and dark.
- `apps/web/src/copy`: the lists and pantries as kept in the browser (IndexedDB), and the queue of changes that have not
  been sent. `copy.ts` is what is kept, `shown.ts` and `shown-things.ts` put the queue on top of it with the shared merge
  rules, `sync.ts` sends and reads, and `live.ts` decides when. `made.ts` notes each change in `localStorage` until it is
  in IndexedDB, which does not finish when the page is left. A page takes over what
  another one left there. When nothing can be saved, the note stays until the change is sent. `offline.test.ts` and
  `pantry.test.ts` try what two people do to the same thing without a connection.
- `apps/web/src/pantry`: the pages of the pantry, and putting the shopping away (`put-away.tsx`). `putting.ts` says where
  a thing goes and what is sent. `spotted.ts` groups a place by spot, and `to-list.ts` puts a thing on the list that is
  chosen for the whole table. A new thing is first added with an id of its own, so that it can be changed at once.
- `apps/web/src/lists/landing.ts`: what was just added stays by the field until the person is done adding, and then goes to
  its section. In the Android app that is `ids` in `ui/AddScreen.kt` and `sorted(added)` in `core/Overview.kt`.
- An item can be put in a section that does not exist yet, with `section_name` in `update_item`. Until the server has made it,
  the apps show it with an id made of its name (`pickSection` in `copy/shown.ts`, `core/Sections.kt`).
- Shopping mode: `services/shopping.ts` on the server saves who shops and when a list was last shopped from (`shopped_at`),
  and `presence.ts` tells the others. Each app decides itself what it shows: `lists/trips.ts` and `use-shopping.ts` on the
  web and `core/Trips.kt` in the Android app keep on the device when the shopping began, and `lists/later.ts` and
  `core/Later.kt` tell from that what is left for next time. Only `next_time` is saved on an item, so nothing is cleaned up
  when a new trip begins. `lists/groups.ts` and `core/Overview.kt` sort the list, from A to Z when nobody shops with the
  device. The setting `store` is saved as before for older apps, but shown as A to Z.
- A list page has its rows in `lists/rows.tsx`, its bar in `lists/head.tsx` and the card about what is in the cart in
  `lists/cart-card.tsx`, which only comes when someone presses "Done". In the Android app that is `ui/ItemRow.kt` and
  `ui/Shopping.kt`. `tryouts/trip.ts` and `TripTest.kt` shop a whole trip, and `tryouts/selecting.ts` and `SelectTest.kt` see
  to several things at once at home.
- In the store the name of a section stays at the top while its rows pass, with how many are left, and what has no section
  comes first. What somebody else adds meanwhile goes to its section, and a message at the end of the page tells of it with
  "Show": `lists/added.ts` and `lists/added-meanwhile.tsx`, and `core/AddedMeanwhile.kt` in the Android app.
- At home nothing is ticked off. The square box selects and the rest of the row opens the thing, with a thin line where the
  two meet. What is selected stays on the page and is never sent, and what can be done with it takes the place of "Add" and
  "Shop": `lists/selecting.ts` and `lists/selected.tsx` on the web, `core/Selecting.kt` and `ui/Selected.kt` in the Android
  app. In the store the whole row ticks. A row says who did what in few words when it is narrow (`Fitting` in `rows.tsx`,
  `shortMoment` in `ui/Words.kt`). What is ticked by others shows at home too, and is "Ticked off" there, not "In the cart".
- Labels belong to a household (`setLabels` in `services/households.ts`), and an item says which it has in `label_ids`. Each
  label on an item is merged by itself. A new household gets some sections and labels, and `packages/shared/src/usual.ts`
  shows them in the reader's language until someone renames them. Both are named and put in order on the same kind of page:
  `household/named.tsx` on the web and `ui/NamedScreens.kt` in the Android app.
- A label may have an emoji, which follows the last word of the thing's name on a row and is read aloud as the name of the
  label. Where it has no room there, it goes to the line below, which has its room from the start, and what else that line says
  gets no more lines for it. In the Android app it goes after the recipes when they are what is there. So an emoji makes no row
  higher, unless recipes fill every line (`lists/name-lines.tsx` and `ui/NameLines.kt`). Without an emoji the name of the
  label is shown on that line. In the Android app it stands before the recipes then, which may take one line more for it. The
  cart beside the list in a wide window has only names and amounts, and no labels.
  `packages/shared/src/emojis.ts` and `core/Emojis.kt` find the emoji in what someone writes, with the cases in
  `amount-cases/emojis.json`.
- `apps/backend/src/services/pictures.ts`: people's pictures, their own and the one from Google, which the server fetches at each
  sign-in with Google. `routes/pictures.ts` gives one to whoever has its id, so an id is never reused or guessable. A new
  picture gets a new one, and so does Google's when it is no longer the one that is shown. Whatever answers with a person
  says `picture`, and an author has none: the apps look it up by `account_id` (`faces.ts` on the web, `core/Faces.kt` in the
  Android app).
- `apps/web/src/ica`: signing in to ICA, choosing a list there, how a link is doing and names to pick from (`goods.tsx`).
  The Android app has the same in `ui/IcaScreens.kt` and `ui/Goods.kt`, with what is decided in `core/Ica.kt`.
- `apps/web/worker`: the service worker, which lets Grotti open without a connection. `vite.config.ts` puts the files
  of the build into it. `src/new-version.ts` loads a new version by itself, but only on the start page, the
  lists and the pantry, and when nobody is writing.
- `apps/android`: the native Android app. `api` is the Kotlin client, made from `openapi.json` at build time.
  `core` is everything that needs no phone, tested without one. `app` is the screens, in Compose. `updating` tests an update from
  the outside.
  [docs/ANDROID.md](docs/ANDROID.md) tells how to build it and try it.
- `apk/`: where CI puts `grotti.apk` before the image is built. The server then offers it at `/app/grotti.apk`, with its
  own address written beside the signature (`services/signing-block.ts`, read by `CameFrom.kt` in the app). Ask
  `androidAppOf` for the file, its size and its hash, never the file on disk.
- `tryouts/image.ts`: starts a built image on an empty volume. `tryouts/walk.ts` then goes through it in a browser
  and takes pictures of every screen. CI runs it before anything is published.
- `apps/backend/src/testing/ekbacken.ts`: a household with people, lists and a pantry, for tests. `pnpm seed
  <folder>` puts it in a new data folder and prints cookies to sign in with.
- `docs/HOSTING.md`, `docs/apache.conf`: what someone who runs a server needs. `docs/API.md`: what someone who
  connects an app needs, and `docs/ADD-FROM-ANOTHER-APP.md` the same for a recipe site, step by step.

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

## Operations

- To build one, add its handler and take its name out of `operations/not-built.ts`. Until then it answers 501,
  and is not among the MCP tools. The list has to be empty at 1.0.
- After a change to an operation or a schema, run `pnpm generate` and commit `openapi.json`. Run it after a new language
  or a new text in the Android app too.
- What does not exist and what the caller may not see both answer `not_found`. What the caller sees but may not
  do answers `not_allowed`.
- A write runs in one transaction with its `change` id, so a handler never starts one. An operation that has to
  ask another server first has `asks_others` and uses `handleAsking`.
- A handler takes the time and what had been seen from `call.made`, never from the input, and who did it from
  `authorOf(db, call)`, which knows people that an app acts for. Compare people with
  `isSamePerson`, never by name or author id.
- The gateway checks the rights that an operation always needs. One that depends on the input, such as a comment
  on a thing, is checked by the handler with `mustHave` or `pantrySeen`.
- Items and things are only written through `services/writes.ts`, which merges, saves and logs in one go, and are
  read with `readItems` and `readThings`. A handler checks first that the caller may do it, and makes the ids of
  parts itself. `writes.ts` checks that places, sections and things belong to the household. Call it with
  `place_removed` for each thing in a place before the place is deleted.
- `services/pantry.ts` reads the pantry, `stocking.ts` changes it and `put-away.ts` puts the shopping in it. Start
  from `thingSeen`, which knows every id a thing has. `findThing` and `findThingFor` in `writes.ts` tell which thing
  something new belongs to. A pantry change that alters what is left to buy gives
  those items a new seq by itself (`to-buy.ts`).
- `services/merging.ts` makes two rows into one, on a list or in the pantry, and `joining.ts` decides what comes out of it.
  `joined.ts` remembers both, so that a change by someone who did not know of the merge only touches the one it was about.
  So pass on the id that the caller gave, not the one that is left. A new field on an item or a thing needs a rule in
  `joining.ts`, and in `joined.ts` if a late change can alter it for one of the two. In the apps it is `merge.tsx` and
  `merging.ts` on the web, and `ui/MergeScreens.kt` and `core/Merging.kt` in the Android app.
- Whatever changes what someone or an app sees runs inside `changingSight` or `changingPicks`. They tell each of them
  what came and went, also about their notices, and take lost lists off what was picked for an app.
  `services/following.test.ts` makes random changes and checks that everyone who follows them has the same as someone
  who reads everything again.
- A handler that changes a list or what is on it goes through `changingList`, which also answers for a list that has
  been deleted. An item that was bought or removed goes to `noteBought` or `settleNeeds` as it was before.
- What is logged reaches everyone who sees the list or household it names, by itself. Log with `account_id` only
  what is for one person.
- `account:write` is only for Grotti's own apps. Never offer it to another app or a key.
- A new field in an answer that the apps know may be left out, so that a new app can read an older server. A test
  checks this.
- An input field may be left out or be null, never both. Every object and every choice has a name, through
  `named`, and no name or field is a word in Kotlin. A test checks this.
- `openapi-oldest.json` is `openapi.json` as the oldest supported Android app knows it. CI stops a change that
  would break that app, or the one in the last release. When such a change is needed, raise `oldestApp` and copy `openapi.json` over it.

## The apps

- A page gets `here`: who is signed in, their households, the chosen one and `say`. `useAnswer` loads and
  `useDoing` runs what a button does and shows what went wrong. Pages without the menu use `Outside`.
- Every screen works in light and dark by the system's setting, on phone and wide windows, and in Swedish and
  English. Use the color variables, never a color of its own.
- Nothing may move under a finger that is on its way down, whether someone else, the server or the app itself causes it:
  - Rows that are used keep their places. What is ticked or removed, by anyone, shows where the row is, and the rows
    only move when nobody has touched them for 4 seconds. Then the row nearest the last touch stays where it is on the
    screen. A line under a row that is about to move tells how long is left (`leavingFor`), and stands still for who wants less
    motion. Lists have it from `lists/still.ts` and `lists/places.ts`, and `core/Still.kt` and `core/Places.kt` in the
    Android app. What someone does beside the rows shows at once.
  - What was not there when the page opened goes last (`useInOrder`, `matchingAfter`, `oftenAfter`, and `SameOrder`,
    `matching` and `oftenBought` in the Android app).
    What someone searches for or sorts is put in order at once: give `useInOrder` and `SameOrder` another `sorted_as`
    then. So is what they add to the pantry themself, which `core/PantryOrder.kt` does in the Android app. Under "Always at
    home", and among the places of a thing, that goes last too.
  - Messages that come while a page is open lie on top of its end: `.on-top` on the web, `told` and `OnTop` in the
    Android app. Only what is there when the page opens may push the rest down.
    What lies there never covers the last row: the page gets as much room at its end.
  - Text that changes by itself, such as who is there now, has its room from the start and never gets another line. A row
    has room for "Ticked off by" before it is ticked, and never gets lower while it is there (`Line` in `rows.tsx`,
    `neverLower` in `ListScreen.kt`).
  - Where something can still move, a tap within half a second does nothing. On the web, give each row, card or offer
    that can be pressed a `data-still` with a name that is unique on the page (`moved.ts`). In the Android app, give the
    list `missingWhatJustMoved`, a part that moves as a whole `missedWhenItMoves`, and what stands under something that
    comes and goes `missedWhenPushed` (`ui/Still.kt`). Rows that come and go outside of such a list are `ChangingRows`,
    and `isDrawn` tells what has come while someone looked.
    A tryout or test that presses such a thing waits first, with `untilStill`. One that taps within that half second looks
    with `seenAtOnce` first, since Playwright's own waits may see a change half a second late. What others do to the
    pantry just before a tap is tried in `tryouts/still-pantry.ts`, and what a finger does between two messages in the
    Android app in `StillTest.kt`.
  - The same goes for a button that somebody else can turn into its opposite, such as a tick (`lists/turns.ts` and
    `core/Turns.kt`).
- Nothing is fetched from other sites. The server's content security policy stops it.
- Which language someone meets is decided by `services/languages.ts` on the server, `language.ts` on the web and
  `core/Language.kt` in the Android app: their own choice, then the server's default, then the browser or the phone.
- A change to a list, its items or a thing in the pantry goes through `here.live.make`, which saves it in the
  queue, so it works without a connection. Everything else uses `call`, then `await here.live.catchUp()`, and its
  buttons are `off` unless `here.contact` is `good`. Lists, pantries, households and notices are read from
  `here.lists`, `here.pantries` and `here.copy`.
- `seen` only comes from `get_changes`, never from the answer to a change.
- Raise `SHAPE` in `copy.ts` when what is kept changes form. The copy is then read again, and the queue stays. A tab that
  still runs an older version cannot read the new form, and the two then empty the copy for each other. So give the new
  form a database of its own at the same time, which takes over the queue from the old one.
- What one app can do, the other can too. `apps/backend/src/equal-functions.test.ts` finds operations that only one of
  them uses, and each needs a reason there.
- In the Android app, `ui/SettingsPages.kt` has every page about people, the account and the server. `reading` reads what
  only the server has, `asking` changes it, and `keeping` holds what must not be written to the phone, such as a new key.
- What a row says about what an app needs is worked out in `lists/figures.ts` on the web and in `core/Figures.kt` in the
  Android app. Name people with `nameOf`, which also tells the app that someone without an account acted through.
- `ui/PantryPages.kt` has the pages of the pantry and recipes, and `ui/Screens.kt` the ways between them. Decisions about
  what is shown or sent are made in `core` (`PantryRows.kt`, `Counting.kt`, `PuttingAway.kt`, `Recipes.kt`), where they
  are tested without a phone.
- Pages of the Android app are made with `page` and shown by `SlidingPages` (`ui/Sliding.kt`), never with `composable` and
  `NavHost`. A page covers the one under it and slides to the right when someone goes back. Nothing can be pressed
  meanwhile, and what asks whether it has moved asks for its place on the page, not on the screen.
- Nothing may move just as someone taps it. What a button turns into has the same size and place, and what is folded out comes
  below what was pressed. `tryouts/pantry.ts` measures it.
- What is chosen among buttons beside each other, such as a view, a room or how much there is, has the color `chip` with an edge of
  `control-on`, in both apps. `accent` is for the one button that matters most on a page.
- What there is follows the amount as it is written, before it is saved: an amount means that there is some, and "Out"
  empties it (`levelShown` in `pantry/counting.ts`, `levelOver` in `core/Counting.kt`).
- No text calls a spot a box, since it may as well be a shelf or a drawer.
- Links to `/app/grotti.apk` need `download="grotti.apk"`, or the router takes them for a page of the web app.
- `core/merge`, `Units.kt`, `Amounts.kt`, `Reading.kt` and `Showing.kt` in the Android app have the same rules as
  `merge`, `units.ts`, `amounts.ts`, `written.ts` and `shown.ts` in `packages/shared`. Change both, with a case in
  `merge-cases/` or `amount-cases/`.
- When the input of an operation that the apps keep waiting changes, the web app (`copy/waiting.ts`) and the Android app
  each get a step in `inputSteps`, so that what an older version left waiting can still be sent.
- `legal` in the files in `languages` tells people on `/privacy` what is saved, sent and shown to whom, and for how long.
  Google holds servers to it. When a change makes any of it untrue, change it in the same pull request, with the date in
  `pages/legal.tsx` and a line in the changelog.
- No text is written in the code, and every text is in Swedish and English. Both apps use the same one for the same
  thing. What only the Android app says is in the area `android`.
- The Android app has the web app's colors and icons by the same names in `ui/Theme.kt` and `ui/Icons.kt`. Change them in
  both apps.
- A proxy closes a connection that has been silent for a minute, and Apache only notices that someone has left a stream
  when it has something to pass on. So `/api/events` sends `seen` every 5 seconds, and the web app says when it leaves one.
- A page that is left must let go of IndexedDB (`rest` in `shelf.ts`). WebKit otherwise lets the next page wait for it.

## Versions

- The version in the root `package.json` is where the server, the web app and the Android app get theirs.
- CI gives every build outside of `main` its own: the last number is replaced by the number of the run in GitHub
  Actions, so run 57 of 0.1.0 is 0.1.57. It reaches Gradle, the image and the tryout as `GROTTI_VERSION`. Phones only
  take a higher version, so never rename `build.yml`, which starts the numbers over.
- Every release to `main` raises it, which CI checks, since the image is published by version. It goes first in
  `apps/backend/src/changelog.ts`, in Swedish and English, in plain words.
- `oldestApp` in `apps/backend/src/version.ts` is the oldest Android app the server syncs with. Raising it, or adding
  to `inputSteps` in either app, takes a new minor version in `package.json` and the changelog, since builds of
  `develop` use the last number.

## Branches

- Work goes to `develop` in pull requests. Each is reviewed by a separate reviewer at the highest care, and is
  merged when its findings are settled and CI is green.
- `main` is what people run. It only gets release pull requests from `develop`, which have been tried out and
  which Fredrik approves.
- A release is merged with a merge commit, never squashed, so that the branches stay joined.
- CI publishes `ghcr.io/fiddur/grotti:develop` and `:main`, each release by its version, and `:pr-<number>` for a
  release pull request, so that it can be tried out. Builds also get `:sha-<commit>`, but when several merges
  come close together some of them are skipped.
- A run of CI that has tried everything leaves an artifact named after its files (`tried-<git tree>`). When a release is
  merged within a week and `main` has exactly those files, `.github/tried.sh` finds it, and CI only builds, signs, starts and publishes.
  Otherwise it tries everything first. To try it all again on `main`, run the workflow by hand.

## Before pushing

`pnpm fix`, `pnpm check` and `pnpm test`. When the image or a screen changed, also:

```sh
docker build -t grotti:tried . && pnpm tryout grotti:tried
```

When the Android app changed, in `apps/android`:
`./gradlew :buildSrc:test :api:test :core:test :app:lintDevelop :app:assembleDevelop :updating:assembleDevelop`.

When anything about recipes changed, `pnpm tryout:byggvir <folder>`, with a folder where Byggvir is checked out and installed, or its image. It
connects a real Byggvir and shops from it.

When anything about ICA changed, `pnpm tryout:ica`. Nobody but a server in Sweden reaches the real one.

The tryouts use the installed Chrome, or the browser that `CHROMIUM` points at, and save pictures in `shots/`.

## Documentation

- `README.md` is what people meet on GitHub: short, with pictures of the real app in `docs/images`. A pull
  request that builds a screen worth showing adds its picture. Long lists and details go in `docs/`.
- When behavior changes, the documents that describe it change in the same pull request.
