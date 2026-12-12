# Mobile prototype verification

The current reference is [AKTU Notes mobile prototype, revision 2](./aktu-notes-mobile-prototype-r2.html). It uses simulated login, files, notices and tools. Its guest starts with empty reading history. Use Settings → App walkthrough & guide to exercise the same six targets as the app.

| Walkthrough target | Native component and label | Scroll container or prerequisite |
| --- | --- | --- |
| Notifications | `NotificationCenter`, Notifications button with Official and Developer tabs | Main header on Home. The selected feed controls what is marked read. |
| Appearance | `ThemeModeSwitch`, theme switch | Home header. Appearance also exists in Settings. |
| Search | `LibraryScreen`, Search subjects, notes, one-shot, handwritten, and PYQs | Home scroll view. Browse has its own search field. |
| Browse Library | `LibraryScreen`, complete Browse Library group | Home scroll view. The group includes the heading and four destination cards. |
| Tools | `LibraryScreen`, complete AKTU Tools & Circulars group | Home scroll view. The group includes the heading and tool cards. |
| Settings | `GlassTabBar`, Settings tab | Bottom dock. The same slot remains available when the dock is compact. |

The prototype includes saved and downloaded states, avatar editing, account shortcuts, continuous PDF pages, fullscreen and both themes. It demonstrates guest reading and export for up to two older PYQs per subject, free syllabus and Unit 1 reading, and sign-in for the remaining papers. The viewport switch simulates rotation. The installed app follows device orientation and exposes direct ChatGPT sharing only when supported on Android.

The HTML embeds the same walkthrough geometry and copy as the mobile app. Regenerate that block with `node mobile/scripts/update-prototype-tour.mjs` after editing `mobile/services/tutorial-model.ts`. Rounded masks and focus borders use matching circular arcs. Arrows end at the bottom of the measured control. Oversized groups scroll to their beginning and highlight the portion visible above the dock.

The browser walkthrough passed at 390 × 844 and 360 × 740. Each cutout covered its target, each tooltip cleared its cutout, and single taps, Finish and Skip worked with the background interaction disabled.

Native sign-off remains open. Capture small- and large-phone screenshots in both themes, then verify the live walkthrough targets and blur, held and cancelled dock gestures, short-page scrolling, page arrows above the dock, keyboard behaviour, rotation and the actual system PDF share sheet.
