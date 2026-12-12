# AKTU Notes task tracker

Updated 12 December 2026.

This file tracks the new requests received after commit `2cd46bf`. T01–T11 are completed in code. T12–T21 remain pending. Native-device verification is still open where recorded below. Earlier phase completion does not establish completion of these requests.


## Completion counts

| Category | Count |
| --- | --- |
| Implementation tasks | 21 |
| Completed in code and checked with available tooling | 11 |
| Remaining implementation tasks, T12–T21 | 10 |
| Administrative tracker task, T00 | Complete |

Completion here records implementation and available automated checks. Native-device acceptance remains open where stated. The user's latest instruction requests the next five tasks in one push, so T07–T11 are delivered together.
## Tracking rules

- `[ ]` means pending. `[x]` means completed and verified.
- Record work in progress, blockers, verification results and commit references under the relevant task.
- Finish each task by reviewing its scope, implementing the change, verifying the affected flows and checking for unused or redundant code.
- Preserve existing reader capabilities while improving their presentation. Keep this batch limited to the requested changes.
- Review changes before committing. Push after every four completed tasks, per the latest instruction. Use Aditya Kumar Chaubey as the Git author and committer.

## Access requirements

The latest request replaces the earlier rule that all PYQs are guest-viewable and original PYQ downloads always require sign-in.

- Two PYQs per subject should be available for guest viewing and original-PDF download. Prefer older papers.
- Implemented interpretation is that all other PYQs require sign-in for viewing, downloading and sharing. This applies to direct API requests as well as the app controls.
- The server selects up to two published PYQs per database subject. It uses the year from examSession, then a year in the title as a fallback. Dated papers come first, oldest first. Undated papers follow, with creation time and ID breaking ties. Subjects with one or two published papers expose all of them. Drafts and archived papers are excluded.
- Syllabus viewing should be free without sign-in. A change to syllabus downloading was not requested.
- The earlier restriction on raw PDF export for non-PYQ notes still applies.
- Tutorial copy must describe the final access rules accurately, including the two guest-downloadable PYQs per subject.

## Execution order

1. Inspect the current code and establish verification baselines.
2. Implement the PYQ and syllabus access rules across the API and app.
3. Fix PDF loading and scrolling, then align reader presentation and add fullscreen.
4. Improve shared loading feedback and dashboard responsiveness.
5. Update notification placement, footer spacing and creator credit.
6. Repair account entry points and avatar behaviour.
7. Update the prototype and polish the tutorial against the settled interface.
8. Review, verify and record commits and deployment requirements.

## Tasks

- [x] T00 — Create this English task tracker.
  - Completed on 12 December 2026. No application changes are included in this task.

- [x] T01 — Inspect the affected code and record a baseline.
  - Trace guest and signed-in PYQ flows, the notes reader, syllabus access, dashboard interactions, Settings, avatars and tutorial targets.
  - Identify which screen the requested landing-page notification placement refers to by reviewing the mobile Home screen and website.
  - Record existing test results and available runtime verification before editing.

- [x] T02 — Allow two older PYQs per subject to be viewed and downloaded without sign-in.
  - Apply the selection rule on the server and expose the eligibility needed by the app.
  - Keep preview, original-file download and sharing permissions consistent across their entry points.
  - Verify subjects with zero, one, two and more papers, missing dates, repeated exam years and changes to published papers.
  - Verify guest and signed-in access, direct API requests and stale cached metadata.

- [x] T03 — Make syllabus viewing free.
  - Remove the sign-in requirement for opening and reading published syllabus PDFs.
  - Verify all four years and direct viewer access as a guest.

- [x] T04 — Show loading feedback when opening PYQ subjects and PDFs.
  - Locate the missing loading state when entering a subject from PYQs.
  - Keep the static subject grid immediate. Show feedback for the dynamic file list and PDF preparation where applicable.
  - Cover slow responses, errors, retry and navigation away during loading.

- [x] T05 — Make the PYQ PDF reader scroll continuously.
  - Match the scrolling behaviour available in the notes reader.
  - Verify multi-page PDFs, touch scrolling, page progression and opening the final page.

- [x] T06 — Give the notes reader the minimalist presentation of the PYQ reader.
  - Reuse the visual treatment of the PYQ reader for notes viewing.
  - Preserve supported reading behaviour and existing access restrictions.
  - Add only the reader features specifically requested in this list.

- [x] T07 — Add fullscreen PDF viewing.
  - Provide a minimal way to enter and leave fullscreen in the relevant PDF viewers.
  - Verify Android Back, portrait and landscape rotation, system bars and restoration on close.

- [x] T08 — Add direct sharing to the installed ChatGPT app where supported.
  - Investigate whether Android and the installed ChatGPT app support receiving the PDF through a direct share action.
  - Add the minimal action only if supported. Preserve the existing system share flow.
  - Respect the final PYQ access rules and handle ChatGPT being absent or unable to accept the PDF.
  - Record the feasibility result and native verification here.

- [x] T09 — Add a minimalist default loading animation.
  - Review current loading indicators and reuse a consistent lightweight treatment for asynchronous states.
  - Avoid introducing loading delays into static content.
  - Verify readable feedback in both themes and appropriate reduced-motion behaviour.

- [x] T10 — Diagnose and reduce dashboard interaction lag.
  - Measure or reproduce slow taps, tab changes, scrolling and held-tab interactions.
  - Review render work, animations, list updates and avoidable requests.
  - Optimize the demonstrated causes while preserving navigation and touch behaviour.
  - Record before-and-after evidence and any unavailable device measurements.

- [x] T11 — Place the landing/Home notification bell on the right.
  - Identify the intended surface during scope review, then move its bell to the right side.
  - Verify both themes, safe areas, tap target and tutorial registration.

- [ ] T12 — Update the creator line and compress footer spacing.
  - Replace the existing “Made with Love by Ansh and Aditya” line with “Made by Ansh Vishwakarma and Aarti”.
  - Reduce excessive gaps between the approximately five footer links, including Privacy Policy and About.
  - Verify wrapping on small screens and retain usable link hit areas.

- [ ] T13 — Restore the guest account entry point.
  - Tapping Profile/Settings while signed out should open the login/create-account card.
  - Verify dismissal, sign-in completion and returning from another tab.

- [ ] T14 — Open the avatar picker from the profile avatar and Edit profile.
  - Tapping the profile avatar should show the available avatar options.
  - Include an avatar edit action inside Edit profile, following the familiar profile-photo editing interaction requested by the user.
  - Verify persistence, account switching and guest behaviour.

- [ ] T15 — Add a small account menu on double tap or hold of the profile dock option.
  - Signed-out users should see Create account / Log in.
  - Signed-in users should see Log out / Forgot password.
  - Resolve gesture handling alongside the dock hold animation so the menu opens once and ordinary tab navigation remains reliable.
  - Verify press, release, cancellation, double tap and menu dismissal.

- [ ] T16 — Use the Google profile photo as the default avatar after Google sign-in.
  - Read the authenticated Google profile image through the existing account/session data.
  - Preserve a user-selected avatar and provide a fallback for missing or failed images.
  - Verify first Google sign-in, existing accounts, account switching and avatar edits.

- [ ] T17 — Bring the prototype into agreement with the updated app.
  - Update the affected account, footer, reader and access-rule demonstrations.
  - Check matched viewport sizes and both themes before finalizing tutorial positions.

- [ ] T18 — Correct tutorial arrows, target measurement and scrolling.
  - Point arrows to the requested bottom edge of the focused button or control.
  - Measure actual target positions after layout and scroll the target into view before presenting the step.
  - Highlight the complete Browse Notes and AKTU Tools parent cards, including their contents.
  - Verify small screens, both themes, large text, rotation, replay and layout changes.

- [ ] T19 — Match tutorial cutouts to rounded target shapes.
  - Correct the square corners visible inside the rounded focus border.
  - Align the clear area, blur, mask and focus border with the real control or card geometry.
  - Verify circles, rounded buttons and large parent cards on a native build.

- [ ] T20 — Explain free access and sign-in requirements in the tutorial.
  - Explain that two selected older PYQs per subject can be viewed and downloaded as a guest.
  - Explain free syllabus viewing and when sign-in is required under the final implemented rules.
  - Keep copy brief and verify it against the server-enforced permissions.

- [ ] T21 — Complete regression review and delivery verification.
  - Run the relevant API, mobile, navigation, access and storage checks after cleanup.
  - Exercise guest access, Google sign-in, profile gestures, avatar editing, PDF scrolling, fullscreen, sharing and tutorial replay.
  - Review redundant code and remove only code proven unused within the changed scope.
  - Record test evidence, native device gaps, commit IDs, push status and backend deployment requirements.

## Progress log

| Date | Task | Status | Evidence or remaining work |
| --- | --- | --- | --- |
| 12 December 2026 | T00 | Complete | Created the tracker. |
| 12 December 2026 | T01 | Complete | Reviewed scope and reproduced the baseline with committed dependencies. |
| 12 December 2026 | T02 | Complete | Server-enforced guest PYQ selection and app export actions verified. |

## Commit and deployment log

The first implementation batch contains T01 and T02. Commit and push verification will be recorded here after publishing. Backend deployment and native-device verification remain outstanding.

## First batch results · 12 December 2026

### T01 scope review

- The shared Browse UI and actions are in mobile/screens/LibraryScreen.tsx. Static CSE subjects come from mobile/services/static-subjects.ts, and notes load through mobile/services/browse-catalogue.ts.
- PYQ guest rendering is in mobile/screens/GuestPyqPreview.tsx. It displays a single rendered page with arrow navigation. Notes and signed-in PDFs use mobile/screens/ReaderScreen.tsx. Continuous PYQ scrolling and reader presentation are reserved for T05 and T06.
- File delivery and preview permissions are controlled by src/routes/catalogue.routes.js, src/controllers/catalogue.controller.js and src/services/catalogue.service.js. PDF export is in mobile/services/pyq-export.ts.
- At baseline, syllabus viewing required sign-in. T03 is now completed in the second batch.
- Account and avatar entry points are in mobile/App.tsx and LibraryScreen.tsx. Tutorial registration is in LibraryScreen.tsx and mobile/components/OnboardingTutorial.tsx. The future UI changes precede tutorial work.
- The mobile Home header owns the live notification bell. The website also contains a simulated phone preview. Verify the intended surface when implementing T11.
- The original working checkout baseline reported 103 passes and 11 failures. Its locally edited Cheerio dependency breaks server imports. The notes-sync compression test also expects /tmp/notes where Windows resolves C:\tmp\notes. These findings predate this batch.
- The unchanged committed baseline with isolated dependencies reported 157 passes and one Windows path assertion failure. Verification uses the committed dependency lockfile in an isolated checkout. With notes-sync present, the candidate suite reported 159 passes, zero skips and the single existing Windows path assertion failure. The access-policy and mobile storage checks passed. The missing notes-sync folder is no longer a reason to skip its checks.
- Mobile TypeScript and all 11 hook checks passed in the isolated installation. Physical phone testing is unavailable in this session.

### T02 implementation and verification

- API metadata exposes guestAccessible for PYQs. Eligibility is computed across all published papers for the subject, independent of client filters and pagination.
- Guest requests to the original-file, export and rendered-preview endpoints use the same server policy. Signed-in users retain access to the remaining published papers.
- Preview responses use no-store so a cached response does not bypass a later eligibility change. Downloaded or already shared PDF files remain available to their recipients.
- The app fails closed when PYQ eligibility metadata is missing, prompts for sign-in on locked papers, and permits PDF downloads and system sharing for eligible papers. The guest viewer includes the download action.
- Tests cover oldest-paper selection, ties, absent dates, small subject catalogues, drafts and archives, filtered pages, changed eligibility, direct guest requests and authenticated access.
- T12–T21 are pending. The native share sheet, actual phone downloads and viewer interaction remain unverified. The matching backend must be deployed before distributing this app revision.

T01–T02 commit bf6a2dc was authored and committed by Aditya Kumar Chaubey. Its push was paused when the user changed the delivery cadence. It will be pushed with the T03–T06 batch.

## Second batch results · 12 December 2026

The user changed the push cadence to every four completed tasks and requested T03–T06 as the next batch. The pending T01–T02 commit is included in this batch's push.

| Task | Status | Evidence and remaining checks |
| --- | --- | --- |
| T03 | Completed in code | Guests can read published syllabus PDFs through the existing private reader. API integration tests cover guest access and rejection of raw syllabus export. Native reading remains unverified. |
| T04 | Completed in code | PYQ subject file lists show a labelled spinner during requests. PDF preparation shows loading feedback and retains cancellation. The native reader and rendered PYQ pages show loading feedback until ready. Device timing and slow-network behaviour remain unverified. |
| T05 | Completed in code | The guest PYQ reader uses a continuous vertical FlatList with nearby-page rendering, per-page loading and retry, horizontal panning when zoomed, previous/next controls and reading-position persistence. Signed-in PDFs retain continuous native scrolling. Native scrolling, zoom and rotation remain unverified. |
| T06 | Completed in code | Notes and PYQ readers share ReaderHeader and ReaderToolbar. Notes retain their existing reading, zoom, theme, bookmark, page-bar and app-private offline controls. Native visual acceptance remains unverified. |

TypeScript passed. All 11 hook checks and both new reading-position regression checks passed. The full isolated suite reported 159 passes and the same pre-existing Windows path assertion failure in notes-sync. No tests were skipped.

Android and iOS production Hermes exports passed. The final commit and push status are recorded in the local task tracker after publishing. These exports do not establish a signed native build or device acceptance.

T07 fullscreen, T08 direct ChatGPT sharing, T09 the app-wide default loading animation, T10 dashboard performance, and T11–T21 remain pending.

T03–T06 were committed together as 215c77f, authored and committed by Aditya Kumar Chaubey. Both commits were pushed successfully on 12 December 2026. GitHub main was verified at 215c77f0d86778c15b0c7d9a5c9e45dfeda50bab.

## Third batch results · 12 December 2026

| Task | Status | Implementation and verification |
| --- | --- | --- |
| T07 | Completed in code | Both readers have explicit fullscreen and exit actions. Android Back exits fullscreen first. Android system bars use a local Expo module and restore when leaving or backgrounding. iOS hides reader controls and the status bar. Lifecycle regression checks pass. Native system bars and rotation require a phone test. |
| T08 | Completed in code, conditional on device support | Android checks whether the installed com.openai.chatgpt app resolves an application/pdf share intent. The direct action appears only when supported. Files pass the existing server access checks and hash validation, then are shared through a read-only content URI restricted to the export cache. Ordinary system sharing remains available. The receiving ChatGPT version must be tested on a phone. |
| T09 | Completed in code | The app uses a shared minimal ring loader across startup, auth, notifications, lists, readers, web content, tutorial and icon buttons. It animates on the native driver, does not hold an interaction handle, respects reduced motion and stops on unmount. The loader lifecycle regression check passes. |
| T10 | Completed in code, device acceptance open | Dock measurements now read and update shared animation values on the UI thread. Duplicate unchanged measurements are ignored, incomplete tab measurements do not set the slot width, and the dock is memoized. The measurement replay reduced synchronous JavaScript shared-value reads from 1,000 to zero over 500 layout callbacks. This is code-level evidence. Phone frame timing and the user's reported interaction lag still need runtime acceptance. |
| T11 | Completed in code | The live Home notification bell is the rightmost header utility. Its real tutorial ref remains attached. The HTML prototype matches. The website's simulated phone already places its notification icon on the right. Browser checks passed for both themes at 360 × 740 and 390 × 844. |

A local Android Expo module, mobile/modules/reader-native, implements fullscreen system bars and the conditional ChatGPT PDF handoff. Expo autolinking resolves its Kotlin module, and Android prebuild passes. This module requires a fresh native build. A JavaScript update alone cannot add it to an installed APK. Android SDK, ADB and a test phone are unavailable here, so Kotlin compilation and device acceptance have not been verified.

TypeScript, including unused locals and parameters, passed. All 11 hook checks, both reader-position checks and five new reader-action, loader and dock checks passed. The isolated root suite remains at 159 passes and one previously reproduced Windows path assertion failure in notes-sync. No tests were skipped.

Android and iOS production Hermes exports passed. Commit references and push status are recorded in the local tracker after publishing. T12–T21 remain pending.

The implementation follows [Expo local modules](https://docs.expo.dev/modules/get-started/), [Android immersive mode](https://developer.android.com/develop/ui/views/layout/immersive) and [Android file sharing](https://developer.android.com/training/secure-file-sharing/share-file).
