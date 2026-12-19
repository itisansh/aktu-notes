# Final regression review · 13 December 2026

## Remaining implementation work

- T17 aligns the standalone prototype with the app's current access rules, subject flow, reader scrolling and fullscreen, account shortcuts, avatar editing and creator credit.
- T18 measures the complete Browse Library and Tools groups and scrolls them into view above the dock. The latest requested presentation uses rounded highlights, descriptions and text navigation buttons. A group taller than the usable viewport is aligned at its beginning and the visible portion is highlighted.
- T19 uses one rounded mask for both the blur and scrim. Its circular arcs match the focus border, including the corners. Expo SDK 55's masked-view version 0.3.2 is installed and linked.
- T20 explains up to two older guest-accessible PYQs per subject, free syllabus and Unit 1 reading, sign-in for other PYQs and offline note saving, and app-private note storage.
- T21 removes the superseded rectangular blur regions and duplicate arrow geometry. The prototype embeds geometry and copy generated from the mobile tutorial model. The Windows notes-sync test now compares against a platform-resolved path.

The task tracker remains untouched at the user's request. The 21 implementation items have code or evidence in the repository. Release acceptance has the open items below.

## Verification results

| Check | Result |
| --- | --- |
| Root suite with notes-sync present | 164 passed, zero failed, zero skipped |
| Mobile hook, profile, reader, loader and announcements checks | 28 passed |
| Mobile TypeScript | Passed |
| Mobile toolchain | Passed |
| Expo Doctor | 20 of 20 passed |
| Android prebuild | Passed |
| Masked-view Android autolinking | RNCMaskedViewPackage resolved |
| Android and iOS production Hermes exports | Passed |
| Prototype journeys | Passed in Chrome |
| Tutorial screenshots | All six steps in both themes at 320 × 568, 360 × 740 and 390 × 844 |

The browser journey exercises free syllabus reading, locked and free PYQs, sharing eligibility, continuous sample pages, fullscreen, subject pagination, avatar editing from Edit profile, a held profile shortcut and walkthrough navigation. It checks that the rounded mask surrounds the visible target, the tooltip stays outside it and background controls remain inert. These are prototype checks. Native pointer gestures, actual blur, PDF rendering and system share recipients require device acceptance.

Validation used the committed lockfiles in an isolated installation. The main working checkout has pre-existing local root dependency edits that are outside this batch.

The follow-up phase review removed the tutorial pointer geometry and SVG renderer. It also fixed static subject resolution to prefer the selected syllabus version when a subject code has multiple versions. Older local subject IDs remain supported. Regression checks cover both formats and prevent a cached fallback from hiding a newer syllabus published later.

## Production access policy

Read-only production checks on 13 December returned health 200. The checked PYQ metadata had no guestAccessible field. Its guest preview returned 200 and its original-PDF export returned 401.

The running backend still serves the earlier access policy. Deploy the matching backend code before distributing this app revision. Recheck the two guest-eligible papers per subject and the sign-in requirement on remaining previews and exports after deployment.

## Native and dependency acceptance

The rounded tutorial mask and the ReaderNative module require a fresh native app build. Android SDK, ADB and a physical test device are unavailable in this environment. Kotlin compilation, APK installation, fresh-install and upgrade journeys, live Google sign-in/photo delivery, real frame timing, rotation, fullscreen bars, rounded native blur and WhatsApp/ChatGPT PDF handoff remain unverified. iOS runtime acceptance also remains open.

The mobile production dependency audit reports three moderate findings in the react-native-svg → css-select → css-what chain. The available SVG release inspected during this review still depends on the affected CSS parser chain. These advisories remain open because the automatic remedy proposes a major SVG downgrade. [Selector scope advisory](https://github.com/advisories/GHSA-4x64-245j-54h4), [nested selector advisory](https://github.com/advisories/GHSA-2xp8-p559-r942).

Regenerate the prototype's shared walkthrough code with node mobile/scripts/update-prototype-tour.mjs. Run node --test mobile/scripts/check-profile.mjs mobile/scripts/check-reader-actions.mjs mobile/scripts/check-reader.mjs for the additional interaction regressions after npm ci in mobile.

## Prior verification records

# Final phase verification

## 12 December 2026 · Phases 9–10

### Automated and browser checks

- Clean installs from the root and mobile lockfiles. The root suite passed 152 of 155 tests, with three skips for the private notes-sync files. The backend subset passed all 67 tests.
- Mobile TypeScript passed, including unused locals and parameters. The hook suite passed 11 tests, the announcements suite passed five, and the toolchain check passed. Android autolinking found Expo Blur, Screen Orientation and Sharing.
- Production Hermes exports succeeded for Android and iOS. The Android bytecode grew by about 1.5% versus the Phase 0 export. This comparison measures the JavaScript bundle across the full set of phases. No signed install, frame timing or native memory measurement was available.
- Chrome exercised all six walkthrough steps in both themes at 360 × 740 and 390 × 844. Each spotlight surrounded the live prototype target, tooltips stayed clear of it, ordinary taps advanced once, and only Skip could end the tour early. The prototype kept the underlying controls inert. Native coordinates and device gestures require the checks below.
- Cleanup removed the proxy target, fixed scroll offsets and waits, stale tutorial steps, premature completion write and three unused imports. The review found no reason to delete tracked files or change dependency manifests.

### Issue register

| ID | Expected result | Evidence for this revision | Native check still open |
| --- | --- | --- | --- |
| 01 | Separate rightmost Save from offline download | Material actions and bookmark/offline persistence checks | Button placement and Save through an app restart |
| 02 | Current prototype and an accurately aligned, tap-through walkthrough | Chrome on both viewport sizes and themes, five model checks and first-run persistence check | Real target tracking, blur, large text, Android Back and Settings replay |
| 03 | The held dashboard bubble clears the top edge in both themes | Dock layout and clipping review | Hold and cancel in each theme |
| 04 | A new guest starts with no Continue Reading entries | Guest session, delayed setup, cleanup and cold restart checks | Fresh install and upgrade with retained account files |
| 05 | One bell with Official and Developer feeds and no Sound action | Notification launchers reviewed, five announcements checks | Open both feeds and confirm badges |
| 06 | Only one Forgot password entry | Account UI source and recovery checks | Navigate to recovery and receive a real code |
| 07 | Centered login card and SVG password visibility control | Account layout and accessible icon review | Show and hide password with the keyboard open |
| 08 | Syllabus opens directly to all four years | Browse route and syllabus catalogue checks | Scroll all four years and open each PDF |
| 09 | Bottom SVG arrows on short Browse results | Page-boundary checks and Browse layout review | Verify short and tall result pages with the dock |
| 10 | Unambiguous actions use icons with accessible labels | Shared icon and call-site review | Touch targets and screen-reader labels |
| 11 | Tighter Subject and Educator spacing | Browse UI review | Confirm at small width and large text sizes |
| 12 | Selecting a nested dashboard option compacts the dock | Navigation and compaction checks | Tap nested destinations and unwind with Back |
| 13 | Settings retains account and app essentials | Settings route and current prototype review | Verify guest and signed-in Settings |
| 14 | Lightweight avatar choices persist per user | Avatar selector and storage checks | Change avatar, restart and switch accounts |
| 15 | Reader follows device orientation | Rotation lifecycle and toolchain checks | Rotate both ways in each PDF reader and then close it |
| 16 | Short pages stay stationary while swipes can compact the dock | Overflow and stationary gesture checks | Swipe short and long lists without accidental navigation |
| 17 | Dock bubble lifts on contact and selects on a valid release | Hook check for press-in, cancelled gestures and release | Slow holds and interrupted gestures |
| 18 | Icon controls are circular and labelled actions use pills where appropriate | Shared control and prototype review | Verify hit areas and appearance in both themes |

### PYQ policy and production backend

Candidate API integration checks passed for guest rendered PYQ pages, rejection of guest original-PDF requests, signed-in PYQ export and rejection of raw export for other materials. The earlier offline journey also exercised app-private downloads and reopening. The native share sheet still needs to be exercised with WhatsApp and ChatGPT installed.

Read-only production checks returned 200 for health, announcements, the one-shot and handwritten filters, and the public PYQ metadata. An unsigned original-file request returned 401 as expected. The new PYQ preview and export routes returned 404. Deploy the matching backend before distributing this mobile revision, then check both routes and the authenticated share flow.

The signed Android build, native smoke test and iOS runtime walkthrough remain pending. The private notes-sync JSON audit remains deferred with the user's approval.

<details>
<summary>Historical verification from 9 December 2026</summary>


# Final phase verification — 9 December 2026

## Automated checks

- `npm test`: 135 tests passed.
- `npm --prefix mobile run check`: TypeScript passed.
- `npm --prefix mobile run check:hooks`: 8 checks passed.
- `npm --prefix mobile run check:announcements`: 3 checks passed.
- `npm --prefix mobile run check:toolchain`: passed.
- From `mobile/`, `npx expo install --check`: dependencies match SDK 55.
- From `mobile/`, `npx expo-doctor@latest`: 20/20 checks passed.
- Android production export with the production API URL: Metro bundled 1,380 modules and generated the Hermes bundle successfully.

The final journey test now connects the mobile catalogue loader to a local HTTP API, imports temporary PDFs, and uses real temporary SQLite and filesystem storage. It checks both note styles together, each optional style filter, compact recommendations' query, original filenames, page labels, PDF access rules, downloads, offline reopening, and guest restart cleanup without losing signed-in downloads or reading positions. It also checks the official Results viewer configuration and parses the cached announcements HTTP response using the mobile parser.

Authentication in that journey is mocked; announcements use an official-format fixture. Separate authentication and announcements service tests also pass. These checks do not establish phone gesture behaviour, Google OAuth delivery, or live AKTU scraping.

## Deployment gap found

Read-only checks against `https://api.aktunotes.itsansh.xyz` returned:

| Request | Observed result |
| --- | --- |
| `/health` | 200, database connected |
| `/api/announcements` | 404 |
| `/api/materials?type=notes,handwritten&noteStyle=one-shot&limit=1` | 400 |

Deploy the current backend commit to the existing Render service. Keep its existing secrets, database and persistent disk. Then check that announcements return 200 with a populated `lastUpdated`, and that both `noteStyle=one-shot` and `noteStyle=handwritten` return 200. Check the service logs if the announcement collector cannot reach AKTU; an empty or stale feed does not verify successful collection.

## APK and phone acceptance

The existing EAS `production` profile targets an APK for `xyz.itsansh.aktunotes`, using the production API URL. Native generated directories and signing files are ignored by Git; use the app config and existing EAS signing credentials.

From `mobile/`, after signing into the Expo account that owns the configured project:

```sh
npx --yes eas-cli@latest whoami
npx --yes eas-cli@latest build --platform android --profile production --clear-cache --freeze-credentials --non-interactive
```

A successful JavaScript export is not a successful native APK build. Record the EAS build result separately and test that exact APK on a phone:

- Launch, wait, reopen and move between Home, Browse, Library, Profile and AKTU Tools; verify Back returns to Home before exiting.
- Check announcements online and after going offline; open an official notice.
- Verify Google/email sign-in and verification, then open Check AKTU Result without an app-level roll-number/DOB card.
- Browse educators with and without a saved year; check all notes, each style, pagination, search and Relevant View all.
- Long-press a shortened note title; open, pinch, use zoom buttons and the page slider, download and reopen offline.
- Read as a guest, close/relaunch the process and confirm guest history resets. Confirm signed-in reading data survives guest cleanup.

No unrelated app behaviour, dependency versions or backend routes were changed during this final verification pass. Native runtime acceptance remains pending until the APK is built and exercised on a phone.

</details>
