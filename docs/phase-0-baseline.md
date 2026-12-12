# Phase 0 verification baseline

Verified on 12 December 2026 using Windows, Node.js 24.17.0 and npm 11.13.0. The clean snapshot came from commit `fd9e0babac31a466ebe7af737419f1c10fd20dea`. Both manifests and lockfiles matched the tracked files after Git line-ending normalization.

Run these commands from the root of a clean checkout of the baseline commit.

```powershell
npm.cmd ci
npm.cmd --prefix mobile ci
npm.cmd test
npm.cmd --prefix mobile run check
npm.cmd --prefix mobile run check:hooks
npm.cmd --prefix mobile run check:announcements
npm.cmd --prefix mobile run check:toolchain
Push-Location mobile
.\node_modules\.bin\expo.cmd export --platform android
Pop-Location
```

| Check | Result |
| --- | --- |
| Root test suite | 144 passed |
| Mobile TypeScript | Passed |
| Hook checks | 8 passed |
| Announcement checks | 4 passed |
| Mobile toolchain | Passed |
| Expo Android export | Produced a 4.3 MB Hermes bundle |

The initial working copy had Cheerio 0.22.0, which caused ten test files to fail to load. The clean root install used the tracked Cheerio 1.1.2. Mobile TypeScript initially reported seven unresolved imports because the local install lacked the Plus Jakarta Sans and Expo Audio packages. The clean mobile install restored both from its lockfile. The working copy's dependency and configuration edits were preserved.

## Android device checks

The available test APK reports version `0.1.0` and version code `1`. The baseline source declares version `1.0.2` and version code `3`. The Expo export verified JavaScript bundling. A native build and device run are pending.

Capture the current native build in light and dark mode on two phone sizes, with guest and signed-in sessions. Record finger-down, hold and release on the glass tab bar. Source review found that touch-down starts the scale spring when the bar is expanded, while the indicator moves to another tab when a pan starts or a tap ends. The recording should confirm the timing and show whether the raised bubble clips.
