# Mobile app

Expo SDK 55 app (`1.0.3`, Android `versionCode: 4`). Use Node 24, `npm ci`, and a local `.env` copied from `.env.example`. It contains only `EXPO_PUBLIC_API_URL`, pointing to a reachable backend. Keep all MongoDB, Resend, Google Drive and Google client secrets on the backend.

## Run on a device

1. Install Android Studio/Android SDK and a supported JDK, or use macOS/Xcode for iOS.
2. Run `npm run android` (or `npm run ios` on macOS) to create/install a development build.
3. Run `npm start` for the development server. Expo Go cannot load the native PDF module.

The PDF/blob plugins match Expo SDK 55's [compatibility table](https://github.com/expo/config-plugins/tree/main/packages/react-native-pdf). Generated `android/` and `ios/` projects are ignored; `app.json` and the lockfile define the native configuration.

## Main files

- `App.tsx`: authentication and session gate. An unexpired SecureStore session can open Downloads offline.
- `screens/LibraryScreen.tsx`: catalogue browse/search, educator directory, PDF opening, download/remove controls.
- `screens/ReaderScreen.tsx`: native continuous PDF scrolling, zoom, saved page and bookmarks.
- `screens/GuestPyqPreview.tsx`: guest viewing of server-rendered PYQ pages, with session-scoped reading progress.
- `screens/ResultsScreen.tsx`: official AKTU OneView result portal opened via `ResourceWebViewScreen` (in-app WebView with CAPTCHA and offline notice).
- `screens/CalculatorScreen.tsx`: offline SGPA / CGPA calculator with local history.
- `screens/ResourcesScreen.tsx` & `screens/ResourceWebViewScreen.tsx`: official AKTU links hub and in-app WebView.
- `modules/reader-native/`: local Android Expo native module for reader/share helpers.
- `plugins/with-patched-gradle.cjs`: Expo config plugin patching the Android Gradle wrapper (`8.14.9`/`9.9.4`).
- `services/private-downloads.ts`: private file lifecycle, integrity, storage and cancellation checks.
- `services/downloads.ts`: native PDF transfer and app-private filesystem adapter.
- `services/pyq-export.ts`: authenticated PYQ transfer to Android Downloads or the native share sheet.
- `services/library-repository.ts`: account/version-scoped local reading index; no backend credentials are stored here.

In-app APK installation is disabled (`REQUEST_INSTALL_PACKAGES` is blocked in `app.json` for Play Protect compatibility); update prompts link to the GitHub Release page/asset.

The Library's Downloaded section uses app-private Documents. The PYQ export action is separate and uses MediaStore on Android 10 or later. On other supported devices, choose a file destination from the system share sheet. WhatsApp and ChatGPT appear when the installed app registers support for incoming PDFs. Export a PYQ on a current native build with Expo Sharing included. Other materials remain in the private reader and offline library.

## Checks

- `npm run check`: TypeScript.
- `npm run check:hooks`: hook-order guard checks for `LibraryScreen.tsx`.
- `npm run check:announcements`: announcement section effect/cache checks.
- `npm run check:toolchain`: regression checks for the security dependency overrides, native codegen, Expo schemas and Babel/Worklets.
- From the repository root, `npm test`: includes SQLite + real-file tests for offline restart, account isolation, checksums, cancellation, low space and sign-out cleanup.
- Android Metro export and Expo native prebuild have been checked. Android SDK/device runtime testing is still pending; prebuild is not an APK build.

Before calling the app ready for students, use a real imported PDF: read/zoom/bookmark it, download it, force-close the app, enable airplane mode, reopen Downloads, then remove/sign out and check that another account cannot access it. Verify the PDF never appears in the phone's normal Files/Downloads app. These native checks belong to the next testing pass.

## Security dependency pins

Use Node 24. React Native 0.83.10 matches the installed Expo SDK 55, and blob-util 0.24.13 patches the PDF download dependency. The lockfile pins the reviewed versions.

The overrides replace vulnerable glob/minimatch, coverage helpers, the debugger browser launcher and Expo CLI's Zod dependency. Some cross major versions, so run `npm run check:toolchain`, TypeScript and an Android Metro export after installation or an SDK upgrade; do not blindly force audit fixes. The regression check exercises their actual consumers. These checks do not replace an Android native build and phone tests.
