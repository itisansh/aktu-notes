# Expo SDK 55 → SDK 58 Upgrade Runbook (Second Stable Release)

> **When to run:** Execute this plan **only after** your first stable `v1.0.0` release (`versionCode: 1`) is built, verified on-device, published to GitHub Releases, and live on Render (`Module 4`–`Module 6` in `remaining-tasks.md`).
>
> **Goal:** Upgrade `mobile/` cleanly from **Expo SDK 55** (`react-native` `0.83.10`, `react` `19.2.0`) to **Expo SDK 58** (`react-native` `0.88.x`, `react` `19.3.0`) on a dedicated branch, fix every breaking change across the codebase, verify all native modules on a real Android device, and ship the second stable release (`v1.1.0`, `versionCode: 2`).

---

## Pre-Flight Snapshot & Branching

- Create a dedicated branch from clean, tagged `v1.0.0` `main`:
  ```sh
  git status -sb
  git checkout -b chore/expo-sdk-58
  ```
- Confirm local Node.js satisfies Expo SDK 58 tooling (`22.13+`, `24.3+`, or `26+`; repo targets `24.x` / `24.17.0`):
  ```sh
  node -v
  ```
- Record baseline checks before changing any dependency:
  ```sh
  npm test
  npm --prefix mobile run check
  npm --prefix mobile run check:hooks
  npm --prefix mobile run check:toolchain
  ```

---

## Phase 1 — Package & Toolchain Upgrade (`mobile/package.json`)

**Scope:** Upgrade Expo SDK, React, React Native, Expo modules, and third-party native packages, while cleaning SDK 55-specific dependency overrides.

1. **Inspect and remove SDK 55 `overrides` in `mobile/package.json`:**
   - Current lines `53–61` pin:
     - `"glob": "14.0.6"`
     - `"minimatch": "11.0.10"`
     - `"test-exclude": "8.0.0"`
     - `"chromium-edge-launcher": "2.0.1"`
     - `"@expo/cli": { "zod": "4.6.7" }`
   - Remove or temporarily stash these pins before upgrading so SDK 58's `@expo/cli`, Metro, and codegen resolve their intended dependency versions cleanly. Only re-add an override if `npx expo-doctor` or a build failure proves an explicit conflict.

2. **Upgrade Expo core & official Expo packages:**
   ```sh
   cd mobile
   npx expo install expo@^58.0.0
   npx expo install --fix
   ```
   - Verify updated versions for:
     - `expo`, `react` (`19.3.x`), `react-native` (`0.88.x`), `@types/react`, `babel-preset-expo`, `typescript`
     - `expo-blur`, `expo-build-properties`, `expo-constants`, `expo-dev-client`, `expo-font`, `expo-haptics`, `expo-linking`, `expo-network`, `expo-secure-store`, `expo-sqlite`, `expo-web-browser`
     - `react-native-reanimated`, `react-native-worklets`, `react-native-gesture-handler`, `react-native-safe-area-context`, `react-native-svg`, `react-native-webview`

3. **Check non-Expo third-party native & auth packages:**
   - **PDF & Blob stack:** Check npm/release notes for `react-native-pdf` (currently `7.0.5`), `react-native-blob-util` (currently `0.24.13`), `@config-plugins/react-native-pdf` (`13.0.0`), and `@config-plugins/react-native-blob-util` (`13.0.0`) for RN `0.88` / TurboModule compatibility; upgrade only if newer compatible versions exist.
   - **Better Auth lockstep:** Check `@better-auth/expo` & `better-auth` (currently `1.7.29` in both root `package.json` and `mobile/package.json`). If bumping `better-auth`, update **both** root and `mobile/` together and re-run `npm test` (including `test/auth.test.js`).

4. **Update `mobile/scripts/check-toolchain.cjs` if `@expo/cli` internals moved:**
   - `check-toolchain.cjs` resolves:
     - `@expo/cli/build/src/start/server/DevToolsPlugin.schema.js`
     - `@expo/cli/build/src/start/server/createMCPDevToolsExtensionSchema.js`
     - `@react-native/dev-middleware` → `chromium-edge-launcher`
     - `@react-native/codegen/lib/cli/combine/combine-js-to-schema`
   - Run `npm --prefix mobile run check:toolchain` and update any moved internal paths or obsolete checks (keep the `GlassTabBar.tsx` `__workletHash` Babel transform assertion intact).

**Phase 1 verification:**
- `cd mobile && npx expo-doctor`
- `npm --prefix mobile run check:toolchain`

---

## Phase 2 — Fix Removed RN 0.87/0.88 APIs & Strict TypeScript Issues

**Scope:** Fix every code-level breaking change from React Native `0.87`–`0.88` and React `19.3`.

1. **Replace removed `InteractionManager` in `mobile/screens/LibraryScreen.tsx` (CRITICAL):**
   - `InteractionManager` was pruned in RN `0.87`/`0.88`.
   - Currently `mobile/screens/LibraryScreen.tsx` imports `InteractionManager` (line `6`) and runs background source prefetching at lines `373–382`:
     ```ts
     const task = InteractionManager.runAfterInteractions(() => {
       if (!sourceCache.current.has('notes')) void loadSourcesOnce('notes').catch(() => {});
       if (!sourceCache.current.has('handwritten')) void loadSourcesOnce('handwritten').catch(() => {});
     });
     return () => { task.cancel(); };
     ```
   - Replace with a cancelled-safe deferred frame/timer (e.g. `requestAnimationFrame` + short `setTimeout` ~150ms, clearing both in cleanup) so initial dashboard mount stays smooth without depending on `InteractionManager`.
   - Preserve hook ordering in `LibraryContent` (verified by `mobile/scripts/check-hook-order.mjs`).

2. **Audit Strict TypeScript API & React 19.3 ref types across all `mobile/` files:**
   - Run `npm --prefix mobile run check` (`tsc --noEmit`) and fix any strict ref/import errors in:
     - `mobile/components/SkeletonList.tsx` (line `6`: `useReducedMotionFlag(): React.MutableRefObject<boolean>` — update return type to `React.RefObject<boolean>` if flagged by `@types/react` `19.3`).
     - `mobile/components/Typography.tsx` (line `71`: `forwardRef<NativeInput, TextInputProps>`).
     - `mobile/screens/ReaderScreen.tsx` (line `48`: `useRef<PdfRef>(null)`).
     - `mobile/components/result/PortalWebViewModal.tsx` (line `101`: `useRef<WebViewType | null>(null)`).
     - `mobile/screens/LibraryScreen.tsx` & `mobile/screens/ResultsScreen.tsx` (all `useRef` and `Animated` ref usages).
   - Confirm zero deep imports from `react-native/Libraries/*` exist anywhere in `mobile/`.

3. **Audit Reanimated 4 & Worklets APIs in `mobile/components/glass-tab-bar/`:**
   - Check `mobile/components/glass-tab-bar/GlassTabBar.tsx` (line `9` imports `runOnJS` from `'react-native-reanimated'`). If the upgraded Reanimated 4.x version deprecates or removes `runOnJS`, switch to `scheduleOnRN` from `'react-native-worklets'`.
   - Verify `useTabBarScroll.ts` (`useAnimatedScrollHandler`), `ActiveIndicator.tsx`, `TabItem.tsx`, `TabBarContext.tsx`, and `LibraryScreen.tsx` (`Animated.ScrollView`, `Animated.FlatList`) compile cleanly with `'worklet'` directives and `babel-preset-expo`.

4. **Check `PortalWebViewModal.tsx` native module lookup under RN 0.88:**
   - `mobile/components/result/PortalWebViewModal.tsx` (lines `36–52`) guards `require('react-native-webview')` behind `TurboModuleRegistry.get('RNCWebViewModule')`.
   - Verify on a newly built dev-client that `isInAppWebViewAvailable()` returns `true` (not silently falling back to external browser because of a changed module name or bridgeless/TurboModule registration).

**Phase 2 verification:**
- `npm --prefix mobile run check`
- `npm --prefix mobile run check:hooks`
- `npm --prefix mobile run check:toolchain`
- `npm test`

---

## Phase 3 — Native Prebuild, Android R8 / ProGuard & Config Audit

**Scope:** Regenerate native projects cleanly and verify Android release shrinking (R8), permissions, and config plugins.

1. **Bump app version metadata in `mobile/app.json`:**
   - Update `"version"` from `"1.0.0"` to `"1.1.0"` (or `"2.0.0"`).
   - Increment `"android.versionCode"` from `1` to `2` (never reuse `1`).
   - Keep `"scheme": "aktunotes"`, `"android.package": "xyz.itsansh.aktunotes"`, `"allowBackup": false`, and `blockedPermissions` intact.

2. **Audit Android R8 & ProGuard rules (`mobile/app.json` lines `55–64`):**
   - Expo SDK 58 enables Android R8 code shrinking by default in release builds (whereas `mobile/app.json` currently sets `"enableMinifyInReleaseBuilds": false` and `"enableShrinkResourcesInReleaseBuilds": false`).
   - Decide explicitly:
     - **Option A (Recommended for testing R8 first):** Test an internal `preview` or `production` build with `enableMinifyInReleaseBuilds: true` and verify all native reflection/TurboModule classes survive R8 using `extraProguardRules` (covering `react-native-pdf`, `pdfiumandroid`, `react-native-blob-util`, `react-native-gesture-handler`, `safe-area-context`, `react-native-webview`, plus add keep rules if `expo-sqlite` / `expo-secure-store` / `react-native-svg` require any).
     - **Option B (Conservative fallback):** Keep `enableMinifyInReleaseBuilds: false` and `enableShrinkResourcesInReleaseBuilds: false` if R8 strips any third-party PDF/WebView native glue, while verifying `expo-build-properties` still honors those flags in SDK 58.

3. **Clean native prebuild check:**
   - Remove any stale `mobile/android` / `mobile/ios` folders if present and run a fresh prebuild test:
     ```sh
     cd mobile
     rm -rf android ios
     npx expo prebuild --platform android --clean
     ```
   - Inspect generated `android/app/src/main/AndroidManifest.xml` and `android/app/build.gradle`:
     - Confirm `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, no unwanted storage/media/overlay permissions, and `aktunotes://` deep-link intent filter present.
     - Remove `mobile/android` again before committing if keeping CNG-managed `.gitignore` workflow.

**Phase 3 verification:**
- Clean `npx expo prebuild --platform android --clean` succeeds with zero plugin errors.
- Generated `AndroidManifest.xml` passes permission/cleartext/deep-link inspection.

---

## Phase 4 — Dev-Client & Production APK Build + Real-Device QA

**Scope:** Build fresh SDK 58 binaries via EAS and execute full end-to-end acceptance on physical hardware (Nothing Phone 3 over Wireless ADB).

1. **Build fresh SDK 58 Development Client (optional quick iteration) & Production APK:**
   ```sh
   cd mobile
   npx eas-cli build --platform android --profile development --clear-cache
   npx eas-cli build --platform android --profile production --clear-cache
   ```
   - **Never** skip `--clear-cache` on a major SDK jump (RN 0.83 → 0.88).

2. **Install production APK on Nothing Phone 3 and audit APK metadata:**
   - Confirm `adb install` succeeds over existing `v1.0.0` (`versionCode: 1` → `2`) without signature mismatch (keep same EAS keystore!).
   - Inspect installed package via `adb shell dumpsys package xyz.itsansh.aktunotes`:
     - Confirm `versionCode=2`, `DEBUGGABLE` flag is **absent**, `usesCleartextTraffic=false`, and blocked permissions are not present.
   - Verify Play Protect scan passes cleanly.

3. **Full Real-Device Regression Matrix (must pass 100%):**
   - **Launch & Fonts:** Cold start splash → `Manrope` + `JetBrainsMono` fonts load, creator toast (`ProjectInfo`) shows/dismisses smoothly.
   - **Auth Flows:**
     - Google OAuth sign-in (`aktunotes://home` redirect returns to app cleanly).
     - Email Sign-Up → 6-digit OTP verification → Log In → Forgot Password → 6-digit Reset → Sign Out.
     - Verify `SecureStore` (`auth-client.ts`, `result-dob-storage.ts`) persists and clears properly across app restart.
   - **Browse, Search & Offline PDF Reader (`LibraryScreen.tsx`, `ReaderScreen.tsx`):**
     - Deferred source prefetch works cleanly with no startup stutter or unhandled errors.
     - `GlassTabBar` tap, drag-scrub, collapse-on-scroll (`useTabBarScroll`), and TalkBack accessibility activation work without flicker or worklet crashes.
     - Open Unit 1 as guest + Unit 2+ as signed-in user; test pinch zoom, `-`/`+` zoom buttons (`0.5x`–`max`), page slider scrubbing, dark mode toggle, bookmark jump, and offline download.
     - Enable Airplane Mode → force-close app → reopen offline PDF from `Library → Downloaded` → verify offline reading and removal work.
     - Sign out → verify account-scoped SQLite (`expo-sqlite`) & `BlobUtil` files are cleared.
   - **AKTU Result Section (`ResultsScreen.tsx`, `PortalWebViewModal.tsx`, `ResultPdfModal.tsx`):**
     - Save & clear 13-digit Roll No. + DOB (`SecureStore` + `SQLite` recent rolls).
     - Tap `Open AKTU Result Portal`: verify `PortalWebViewModal` opens in-app (`isInAppWebViewAvailable() === true`), pre-fills Roll No. & DOB on `oneview.aktu.ac.in` / `erp.aktu.ac.in`, and lets user solve CAPTCHA manually.
     - If `RESULT_NODOB_PROVIDER_URL` is configured: test instant No-DOB lookup, `YearCard` expansion, `SgpaTrend`, `Download PDF` (`ResultPdfModal`), and `Share PDF` (`MediaCollection.copyToMediaStore` + `actionViewIntent`).

---

## Phase 5 — Release Rollout & In-App Update Verification (`v1.1.0`)

**Scope:** Ship the second stable release and verify `v1.0.0` → `v1.1.0` update prompt behavior.

1. **Publish GitHub Release:**
   - Merge `chore/expo-sdk-58` to `main`, tag `v1.1.0`, and push.
   - Upload the signed production APK (e.g., `AKTU-Notes-v1.1.0.apk`) to GitHub Releases.

2. **Update Render API environment & Website:**
   - On Render (`aktu-notes-api`), update:
     - `APP_LATEST_VERSION=1.1.0`
     - `APP_MIN_VERSION=1.0.0` (keep `1.0.0` supported for optional update banner, or bump to `1.1.0` only if forcing upgrade)
     - `APP_APK_URL=https://github.com/.../AKTU-Notes-v1.1.0.apk`
     - `APP_RELEASE_NOTES=Upgraded runtime to Expo SDK 58 with faster startup and stability fixes.`
   - Verify `GET https://api.aktunotes.itsansh.xyz/api/app-version` returns the new metadata.
   - Update `APK_URL` in `website/src/data/siteData.js`, run `pnpm --dir website build`, and deploy `aktu-notes-web` on Render.

3. **Verify `v1.0.0` → `v1.1.0` update flow:**
   - On a phone still running `v1.0.0`, confirm the optional update banner appears, links cleanly to the `v1.1.0` GitHub Release APK, and upgrades cleanly over `v1.0.0` without losing saved DOB/preferences.
