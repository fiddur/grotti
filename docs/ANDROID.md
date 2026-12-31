# The Android app

A native app in Kotlin and Compose, for Android 8 and later. It is in `apps/android`:

- `api`: the client, made from `openapi.json` when it builds. Never write a call to the server by hand if an
  operation has it.
- `core`: everything that needs no phone, such as reading an address. Plain Kotlin, with fast tests.
- `app`: the screens, and what only Android can do.
- `buildSrc`: makes the app's texts out of the files in `languages`, in every language, when it builds. See
  [Translating](TRANSLATING.md).
- `updating`: a test that updates an older build from the server. It runs outside of the app, because Android closes the
  app when it updates.

## Build it

JDK 21 and the Android SDK, with `ANDROID_HOME` pointing at it. Android Studio has both. Missing parts of the SDK are
downloaded by the build.

```sh
cd apps/android
./gradlew :buildSrc:test :api:test :core:test :app:lintDevelop :app:assembleDevelop :updating:assembleDevelop
```

The app is then `app/build/outputs/apk/develop/app-develop.apk`. It is called Grotti develop, has the id
`io.github.fiddur.grotti.develop`, and is signed with the test key `test.p12`, which is public. It can be installed
beside the real app. It also takes `http://localhost:3000` and `http://10.0.2.2:3000`, which is your computer as seen from the emulator. Every
other address needs https.

The version comes from the root `package.json`. CI gives each build of `develop` its own instead, such as 0.1.57 for
run 57 of version 0.1.0. Android's own build number is made from the version: 10500000 for 1.5.0, and 100057 for 0.1.57.

## Try it

With a phone or an emulator connected, from the root:

```sh
pnpm install && pnpm build
apps/android/try.sh light dark wide update
```

It starts a server with a made-up ICA (`tryouts/with-made-up-ica.ts`) and a made-up Byggvir with two recipes (`tryouts/made-up-byggvir.ts`), runs the tests in `app/src/androidTest` on the phone once for each look, and saves pictures in
`shots/`. One of them turns the phone's network off for a while. Afterwards the phone switches between light and dark by itself. On a real phone, first run
`adb reverse tcp:3000 tcp:3000` and add
`-Pandroid.testInstrumentationRunnerArguments.server=http://localhost:3000` to the Gradle call in the script.

With `update` it instead installs an older build, signs in and ticks something while the server refuses the old app.
Then it updates the app from the server, looks for the tick on the server, stops the server and checks that the lists
are still there. Last it disconnects, and checks that the updated app offers to sign in to the server it came from.

CI does the same in an emulator with Android 8, and in three with Android 16: light with the update, dark, and wide. The
pictures are saved with each run as `phone-26`, `phone-36-light`, `phone-36-dark` and `phone-36-wide`.

## How people sign in

The app knows the server that it was downloaded from, so its first screen has "Sign in", which opens that server's own
page in the browser. There is also a button for using another server. An app that did not come from a server, such as one
that you build yourself, asks for the server at once.

To choose another server, or to sign in without the browser, people scan the QR code on their account page, or press
"Open in the app" on `/app` or the account page in the phone's own browser. That button is a link,
`grotti://connect?address=<the server>`, which only tells the app of the server. People then sign in on the server's own
page, since another app could take a link that signs someone in. They can also write the address, or scan the code on
`/app`.

The app is the client `grotti-android` of the server's [sign-in for apps](API.md), and never sees a passkey. It saves a
new refresh token before it uses the access token that came with it, since the old one stops working.

An invitation is `<the server>/join#<token>`. Its page has "Open in the app", which is the link
`grotti://join?address=<the server>&token=<token>`, and people can also scan or paste the invitation in the app. The
server says which app to open: `APK_ID` is the id of the app that it carries. Someone who is signed in joins in the app.
Someone new goes to the invitation's page in the browser and makes an account, and that page then goes on to sign in the
phone too. The phone keeps the invitation until it is used or turned down.

When the server ends the sign-in, the lists stay on the phone until the same person signs in again. Someone else gets a
phone without them.

### How the app knows its server

Every server hands out the same signed app, and none of them has the key. When a server sends `/app/grotti.apk`, it
writes its address into the file's [signing block](https://source.android.com/docs/security/apksigning/v2), as an entry
of its own beside the signatures (`signing-block.ts` in the backend). The signatures cover everything in the file except
that block, and Android ignores entries that it does not know, so the file is still signed by the same key. The app
reads the entry from its own file (`CameFrom.kt`). `/api/version` tells the size and the hash of the file with the
address in it, so an update brings the address along.

Since no signature covers the address, anyone who passes the file on can change it, just as they can send a link to a
server of their own. So the app shows the server's name beside the button, and never connects before someone presses it.

The address is the one the server was set up at. If it moves, new downloads get the new address. An app that is already
on a phone gets it with its next update, and until then people choose "Use another server".

## Which language it speaks

The one that the person has chosen on their account, or else the server's default. When there is neither, and before
someone has signed in, it speaks the language of the phone. The app asks for it each time that it is opened.

From Android 13 on it tells the phone, which keeps a language for each app. What someone chooses for Grotti in the
phone's settings goes before the server's default, and holds until they choose a language on their account. Before
Android 13 the app loads its own texts in that language, in `Speaking.kt`: every activity and service with texts has to
go through `inItsLanguage`.

## How a Byggvir is connected

The app asks the server for the address where the person says yes, and opens it in the phone's browser. Byggvir sends
them back to the server, as for the web. Since the app and not that browser started it, the server does not use the
answer there. It shows `/app/byggvir`, where a button opens `grotti://byggvir` with Byggvir's answer. The app hands it
in with `finish_recipe_source`. The server then checks that the same person who started it is signed in in the app, so
a link from someone else cannot connect their Byggvir to your account. The app only takes such a link for the server
that it is signed in to.

## How it works without a connection

- `LocalCopy` is what the server last said, in a SQLite database. After the first reading only changes are read.
- `Waiting` is what people have done that the server has not answered yet, in order: an operation of the API and its
  input. It survives an update of the app. When a new version changes the input of an operation, it adds a step to
  `inputSteps` that rewrites what older versions left waiting, and that step stays for good.
- `Lists` is what the screens show: the copy with the waiting changes on top, by the same
  [rules for merging](MERGING.md) as the server's, written in Kotlin in `core/merge`. The files in `merge-cases/` and
  `amount-cases/` hold both to them.
- `Sync` sends what waits, and then reads what others have done. `Live` runs it while the app is open: when the server
  says on `/api/events` that something has happened, when the phone gets or loses its connection, and now and then. It
  also tells the server which list is on the screen, and learns who else is there.
- When nobody answers a new connection, the app connects once more before it gives up (`core/ConnectingAgain.kt`). That
  happens when a phone changes networks. What has been sent is never sent again that way.
- When the app is put away with something waiting, Android runs `SendJob` once there is a connection. If something that
  the person removed turns out to be kept, since someone else had changed it, they get a notification that leads to it.
  They also get one when a list they had changed is gone. The app asks whether they want that the first time something
  waits.
- What came of the sending is saved until the app has told it, so nothing is lost when Android closes the app.
- A change that the server refuses is taken off the list again, and the app says what it was about. One that the server
  fails at five times, while others get through, counts as refused.
- The pantry works in the same way as the lists: looking, changing, counting and putting the shopping away. A new thing
  gets its id on the phone and is sent first, so that it can be counted at once. `core/PuttingAway.kt` and
  `core/Counting.kt` say what is sent.
- A new section can be made for something on a list without a connection. The server makes it when the change is sent, and
  uses the one that is there if somebody else has made it meanwhile.
- What is in one spot of a place, such as a box, is a row that folds out below itself (`core/PantryRows.kt`). It is as high
  when it is open, and the button that puts a thing on a list takes as much room as the one that undoes it, so that
  nothing moves under the finger.
- What someone has selected on a list stays on the page and is never sent. What they then do with it, such as giving it a
  label, is one change for each thing, so it is merged like any other (`core/Selecting.kt`). Which labels a household has is
  only changed with a connection.
- That someone is shopping, and what is left for next time, is saved on the phone and sent like any other change. Each
  phone decides itself which things are out of the way, by when the shopping began on it (`core/Trips.kt`, `core/Later.kt`).
  The shopping goes on when the app is closed and opened again, until someone presses Done or has not touched the list for 3
  hours.
- A recipe that has been opened can be read again. Comparing it with the pantry and adding from it asks the server.
- What only the server can do needs a connection: making, renaming, deleting and leaving a list, and bringing one back.
- Changes are ordered by the server's clock. The app sees in each answer how much the phone's clock differs.

## What it does not do

The app is to have the same functions as the web. `equal-functions.test.ts` in the backend compares which operations each of
them uses, and which addresses only the web asks. Every difference needs a reason there. These are the differences:

- The first start, signing in, adding a way to sign in and saying yes to another app happen in the browser.
- The secrets of Google, a sign-in service and a mail server are only given in the browser. The app can turn them on and
  off once they are set up.

What is not a list or the pantry needs a connection: sharing, recipes, ICA, the household, the account and the server. Those pages are read again
when someone comes back to them, also from the browser. What is shown once, such as a new API key, is never written to
the phone, and neither is what someone signs in to ICA with.

Pictures of people are kept as files in the app's cache (`core/Pictures.kt`), so that they are there without a connection. Those
that nobody has any longer are deleted, and all of them when someone signs out.

## How it updates

Each time the app opens it asks the server for its version. If the server carries a newer app, the app says so above the
lists. If the server no longer syncs with the version on the phone, the app says that instead, and works as without a
connection until it is updated.

The app downloads `/app/grotti.apk` from its own server and throws it away unless it has the hash that the server told
of. Android then installs it, and only if it has the same id and is signed with the same key as the app on the phone.
The first time, people have to allow Grotti to install apps.

Every build of `develop` in CI has a higher version than the one before, so the test app is offered each of them. Builds
that you make yourself all have the version in `package.json`. A test app that was downloaded from a server is therefore
also offered another build of its own version. One that was installed from a computer is not, since its file never is the
same as the server's.

## The permanent key

Phones only update an app with one signed by the same key. So there is one key, made once before 0.2.0, and never replaced.
It is not in the repository. Whoever builds releases of their own from a copy of the repository makes another:

1. On your own computer, with Java or Docker installed, run `apps/android/new-key.sh ~/grotti-key.p12`.
2. Save the file and the password that it shows somewhere safe outside of GitHub.
3. Do what it says about GitHub: an environment named `release` that only `main` can use, with two secrets and a variable.
   Saving the variable as a third secret works too.

At the next release CI builds the app without the key, and signs it in a job of its own that nothing else runs in. It
stops if the app was signed by another key than `ANDROID_SIGNER` names.
