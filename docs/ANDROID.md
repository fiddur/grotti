# The Android app

A native app in Kotlin and Compose, for Android 8 and later. It is in `apps/android`:

- `api`: the client, made from `openapi.json` when it builds. Never write a call to the server by hand if an
  operation has it.
- `core`: everything that needs no phone, such as reading an address. Plain Kotlin, with fast tests.
- `app`: the screens, and what only Android can do.

## Build it

JDK 21 and the Android SDK, with `ANDROID_HOME` pointing at it. Android Studio has both. Missing parts of the SDK are
downloaded by the build.

```sh
cd apps/android
./gradlew :api:test :core:test :app:lintDevelop :app:assembleDevelop
```

The app is then `app/build/outputs/apk/develop/app-develop.apk`. It is called Grotti develop, has the id
`io.github.fiddur.grotti.develop`, and is signed with the test key `test.p12`, which is public. It can be installed
beside the real app. It also takes `http://localhost:3000` and `http://10.0.2.2:3000`, which is your computer as seen from the emulator. Every
other address needs https.

The version comes from the root `package.json`. Android's own build number is made from it: 10500 for 1.5.0.

## Try it

With a phone or an emulator connected, from the root:

```sh
pnpm install && pnpm build
apps/android/try.sh light dark wide
```

It starts a server, runs the tests in `app/src/androidTest` on the phone once for each look, and saves pictures in
`shots/`. Afterwards the phone switches between light and dark by itself. On a real phone, first run `adb reverse tcp:3000 tcp:3000` and add
`-Pandroid.testInstrumentationRunnerArguments.server=http://localhost:3000` to the Gradle call in the script.

CI does the same in an emulator with Android 8, and in one with Android 16 that also takes the pictures in dark and
wide. They are saved with each run as `phone-26` and `phone-36`.
