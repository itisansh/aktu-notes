# Mobile prototype verification

The current reference is [AKTU Notes mobile prototype, revision 2](./aktu-notes-mobile-prototype-r2.html). It uses simulated login, files, notices and tools. Its guest starts with empty reading history. Use it to compare controls and routes with a native build before updating the walkthrough.

| Walkthrough target | Native component and label | Scroll container or prerequisite |
| --- | --- | --- |
| Notifications | `NotificationCenter`, Notifications button with Official and Developer tabs | Main header on Home. The selected feed controls what is marked read. |
| Appearance | `ThemeModeSwitch`, theme switch | Home header. Appearance also exists in Settings. |
| Search | `LibraryScreen`, Search subjects, notes, one-shot, handwritten, and PYQs | Home scroll view. Browse has its own search field. |
| Browse Library | `LibraryScreen`, Browse Library section | Home scroll view. Open Notes for Browse by Subject or educator, or Syllabus for the direct list. |
| Tools | `LibraryScreen`, AKTU Tools & Circulars | Home scroll view, below the relevant files. |
| Settings | `GlassTabBar`, Settings tab | Bottom dock. The same slot remains available when the dock is compact. |

The prototype includes saved and downloaded states, the avatar selector, the guest PYQ preview, the signed-in export controls, and light and dark layouts. The prototype viewport switch simulates the aspect ratio change in the reader. The app follows the physical device's rotation.

Native sign-off remains open. Capture small- and large-phone screenshots in both themes, then verify held and cancelled dock gestures, short-page scrolling, page arrows above the dock, keyboard behaviour, rotation and the actual system PDF share sheet. The HTML reference cannot verify those native behaviours.
