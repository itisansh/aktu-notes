# AKTU Notes — Resources Module — Build Prompt (Expo + MERN)

Copy-paste this whole prompt to the executor (Antigravity / Copilot). Do NOT invent an AKTU API — there is none. Do NOT invent a URL that is not listed in §1.

## 0. Correction — what is true right now (2026-12-09)

Source checked: `https://aktu-oneview.web.app/` (homepage + `/calculator.html`, checked 2026-12-09).

- `aktu-oneview.web.app` is NOT official AKTU. It is a link hub / aggregator. It calls itself a student portal, but almost every card on it only redirects to an official domain: `aktu.ac.in`, `erp.aktu.ac.in`, or `oneview.aktu.ac.in`.
- Rule for this module: copy the *sections*, never claim the app is official AKTU, and link ONLY to the official domains listed in §1. Never link to `aktu-oneview.web.app` itself from inside the app. The app must say "AKTU Notes is not affiliated with AKTU" in the Resources footer.
- No scraping. No server-side fetch of AKTU / ERP pages in v1. Every external resource opens in an in-app WebView that the user navigates themselves, or in the system browser if they choose it.
- This module does NOT duplicate work that already exists:
  - Result screen already exists — see `files/result-section-build-prompt.md`. Resources only LINKS to it, it does not rebuild it.
  - PYQ screens already exist (PYQ Year → Subject → Papers, free for guests). Resources only LINKS to them, it does not rebuild them.
  - Notes screens already exist (Source → Year → Subject → Notes). Resources only adds a Syllabus link on the subject screen, it does not rebuild Notes.

## 1. Verified links — the ONLY URLs allowed in v1

Do not add, guess, or shorten any other URL. If a link below is dead when tested, report it as dead and leave the card disabled with "Link down — try in browser" — do not replace it with a searched alternative.

| # | Resource | URL to open | Opens as |
| --- | --- | --- | --- |
| R1 | AKTU Result — Official OneView | `https://oneview.aktu.ac.in/WebPages/AKTU/OneView.aspx` | Existing Result screen (in-app, two buttons). Do NOT open this URL directly from Resources — open the Result screen. |
| R1-fallback | AKTU Result — ERP OneView | `https://erp.aktu.ac.in/WebPages/OneView/OneView.aspx` | Fallback link inside the Result screen only, per the Result prompt. |
| R2 | SGPA / CGPA Calculator | No URL — native in-app screen, see §3 | Native screen, offline |
| R3 | ERP Login | `https://erp.aktu.ac.in` | In-app WebView |
| R4 | Admit Card | `https://erp.aktu.ac.in` | In-app WebView, with the label "Admit Card is inside ERP" — there is no separate admit-card URL |
| R5 | Pay Fees | `https://erp.aktu.ac.in` | In-app WebView |
| R6 | Circulars & Notifications | `https://aktu.ac.in` | In-app WebView to the AKTU homepage, user taps Circulars there. The exact circulars sub-path was NOT verified — do NOT guess `aktu.ac.in/circulars.html` or any other sub-path. |
| R7 | Syllabus | `https://aktu.ac.in/syllabus.html` | In-app WebView |
| R8 | Previous Year Question Papers (AKTU official list) | `https://aktu.ac.in/old-question-paper.html` | In-app WebView. This is a reference link only — the app's own PYQ section is the primary PYQ path. |
| R9 | Digital Library (NDL) | `https://ndl.iitkgp.ac.in` | In-app WebView, low priority, last section |
| R10 | Admission (UPTAC) | `https://uptac.admissions.nic.in` | In-app WebView, low priority, last section, labelled "Admission — for new applicants, not current students" |
| R11 | Contact / Grievance | Phone `05222336805` (Student Grievance Help Desk, as listed on OneView) + `https://aktu.ac.in` | Phone link (`tel:05222336805`) + WebView. No form, no email capture in v1. |

NOT included in v1 — do not add these cards:
- `https://www.pooripadhai.com` (third-party PYQ site linked from OneView) — do not link it. The app already has its own PYQ section.
- Tenders & Jobs, Career Services — not for current B.Tech students, do not add.
- Any "official" claim, any AKTU logo as if the app were AKTU, any scraped result / datesheet / circular feed.

## 2. What to build — one Resources tab

New section in the Expo app, same light UI as the rest of the app. No login wall. Every card in this module is free for guests.

Screen: check the existing app first and follow its existing routing — if the app uses `app/src/screens/` (build-pack style), create `app/src/screens/ResourcesScreen.tsx`; if it uses Expo Router file routing (`mobile/app/` style, as in the Result prompt), create `mobile/app/resources/index.tsx`. Do not introduce a second router.

Layout, top to bottom, exact order:

### Section A — Study (native, no WebView needed)
1. `SGPA / CGPA Calculator` — opens the native Calculator screen (§3). Badge: "Offline".
2. `Notes` — opens the existing Notes flow (Sources screen). Label: "Unit 1 free, Unit 2+ needs login".
3. `PYQ Papers` — opens the existing PYQ flow (PYQ Years screen). Label: "Free for everyone".
4. `Syllabus` — opens R7 in WebView (§4).

### Section B — Exams (highest use during exam season)
5. `AKTU Result` — opens the existing Result screen (two buttons: VIEW RESULT / VIEW RESULT WITHOUT DOB). Do NOT rebuild it here.
6. `Admit Card` — opens R4 in WebView. Sub-label: "Download from ERP".
7. `Datesheet & Circulars` — opens R6 in WebView. Sub-label: "Check aktu.ac.in — verify before trusting forwards".
8. `ERP Login` — opens R3 in WebView.

### Section C — Fees & Help
9. `Pay Fees` — opens R5 in WebView. Sub-label: "Pay only on erp.aktu.ac.in".
10. `Digital Library` — opens R9 in WebView.
11. `Admission (UPTAC)` — opens R10 in WebView.
12. `Contact AKTU` — opens R11. Shows the grievance phone number as a tappable row, plus a "Visit aktu.ac.in" row.

Footer on the screen, exact copy: "AKTU Notes is not affiliated with AKTU. Results, admit cards, fees and circulars open on AKTU's own sites."

Home entry: add one `Resources` card on Home (next to the existing Notes + AKTU PYQs entry cards), and add `Resources` to the bottom navigation if the existing navigation has room — if it does not, Home card only, do not redesign the bottom bar. Do not remove any existing tab to make room.

## 3. Calculator — native SGPA / CGPA (the only new native tool in this module)

File: `app/src/screens/CalculatorScreen.tsx` (or `mobile/app/resources/calculator.tsx` if the app uses file routing — check first, follow the existing pattern).

File: `app/src/lib/calculator.ts` (or `mobile/lib/calculator.ts`) — pure functions only, no network, no percentage function. Unit-testable.

Rules:
- AKTU 10-point scale only: O=10, A+=9, A=8, B+=7, B=6, C=5, P=4, F=0. This is the scale shown on OneView's calculator page.
- SGPA tab: user enters subjects (1–15). Each row: credits + grade picker (O / A+ / A / B+ / B / C / P / F). SGPA = sum(credits × gradePoint) / sum(credits). Show the worked sum: total credits, total grade points, then SGPA to 2 decimals. Example to test against: 4 credits A (8) + 3 credits A+ (9) + 2 credits B+ (7) = 73 / 9 = 8.11.
- CGPA tab: user enters completed semesters (1–10). Each row: SGPA of that semester + total credits of that semester. CGPA = sum(SGPA × credits) / sum(credits). Show the worked sum to 2 decimals. Example to test against: Sem 1: 8.2 × 25, Sem 2: 7.8 × 24, Sem 3: 8.5 × 26 = 613.2 / 75 = 8.18.
- NO PERCENTAGE anywhere. Do NOT calculate percentage, do NOT show percentage, do NOT include a percentage field, button, or conversion. This matches the Result rule — no percentage in this app.
- Do NOT build the foreign 4.0 GPA calculator that OneView also shows. AKTU 10-point only.
- History: save each calculation locally on the phone only (AsyncStorage), max 10 entries, clearable with one "Clear history" button. No history on the server, no MongoDB collection for calculator data.
- Pre-fill (nice to have, not required for v1): if the user came from a Result detail screen, pre-fill the CGPA tab with that result's SGPA + credits if those values are known. If they are not known, leave the tab blank — never invent credits or SGPA.

## 4. WebView — one shared screen for all external links

File: `app/src/screens/ResourceWebViewScreen.tsx` (or `mobile/app/resources/webview.tsx` if file routing).

Implementation:
- Reuse `react-native-webview`, already in the app for the PDF reader — do not add a second WebView library.
- Props: `title`, `url` (one of the URLs in §1 only — reject any other URL), `note` (the sub-label from §2).
- JavaScript on, DOM storage on. No injected JS. No auto-fill of roll number, DOB, ERP username, ERP password, or payment details. No reading, logging, or storing of anything the user types inside the WebView — including DOB, passwords, and card details.
- Native toolbar above the WebView, always visible: Back (inside WebView history), Reload, `Open in Browser` (opens the same URL externally). A loading spinner while the page loads, and a plain error state if the page fails: "Page did not load. Check your connection, or tap Open in Browser." plus a retry button.
- Fees / payment pages: show a one-line warning above the WebView before the page loads: "You are on AKTU's ERP site. AKTU Notes never sees or stores your payment details." Do not add any payment SDK, do not store card details, do not screenshot payment pages.
- If a URL in §1 returns a dead page / 404 in testing, disable that card in the app with the label "Link down — try in browser" and keep the `Open in Browser` action. Do not substitute a different URL.

## 5. Syllabus on the subject screen (small addition, not a new screen)

Edit the existing Subjects / Notes screen only (check the existing file name first — `SubjectsScreen.tsx` in build-pack style):
- Add one row under the subject name: `Syllabus — aktu.ac.in` which opens R7 in the shared WebView (§4).
- Do NOT fetch or store syllabus PDFs. Do NOT parse the syllabus into units. The link is the feature in v1.
- Do NOT change the Source → Year → Subject → Notes flow, the semester chips, the search input, or the guest gate. Do NOT touch auth, notes, PDF reader, or guest-rule code.

## 6. Data — static config, no backend in v1

File: `app/src/data/resources.json` (or `mobile/src/data/resources.json` — put it next to the existing catalogue file if one exists, and follow that location).
- One array of resource objects: `{ id, section: "study" | "exams" | "help", title, subtitle, type: "native" | "webview" | "phone" | "result" | "notes" | "pyq", url: string | null, target: "calculator" | "result" | "notes" | "pyq" | null }`.
- Only the URLs in §1 may appear in this file. `url` is `null` for native targets (Calculator, Result, Notes, PYQ).
- No server route, no MongoDB collection, no admin panel for resources in v1. To change a link, edit this file and ship an app update — say so in the report, do not build a CMS.
- The Resources screen renders ONLY from this file — no hardcoded cards in the screen component. Adding a card in v1 means adding one object to this file.

## 7. Files to create / edit — exact list

Check the existing folder names first and adapt the paths below if the app uses a different layout — do not create a parallel `app/` and `mobile/` tree. The Result prompt's paths and the build-pack's paths differ; follow whichever tree actually exists in the repo.

Create:
- `app/src/screens/ResourcesScreen.tsx` — NEW, the screen in §2
- `app/src/screens/CalculatorScreen.tsx` — NEW, §3
- `app/src/screens/ResourceWebViewScreen.tsx` — NEW, §4
- `app/src/components/ResourceCard.tsx` — NEW, one card row: icon, title, subtitle, chevron, disabled state
- `app/src/components/ResourceSection.tsx` — NEW, section header ("Study", "Exams", "Fees & Help")
- `app/src/data/resources.json` — NEW, §6, the only place URLs live
- `app/src/lib/calculator.ts` — NEW, pure SGPA / CGPA functions, no percentage function, no network

Edit:
- `app/src/screens/HomeScreen.tsx` — EDIT only to add the `Resources` entry card next to Notes + PYQ cards. Nothing else on Home changes.
- `app/src/screens/SubjectsScreen.tsx` (or the actual subject-list file) — EDIT only to add the Syllabus row in §5. Nothing else on that screen changes.
- Bottom navigation file (only if it has room) — EDIT only to add a Resources tab. If it does not have room, skip this edit and say so in the report — do not redesign the bar.

Do NOT edit auth, notes, PDF reader, PYQ, Result, or guest-rule code. Do NOT store results, DOBs, ERP passwords, or payment details anywhere. Do NOT add a new Render service. Do NOT add a scraper, a cron, or a push-notification service in this module — Circulars alerts are a later module, not this one.

## 8. Tests the executor must run before saying done

1. Every URL in §1 opens in the shared WebView (or, for R1, opens the existing Result screen). Record which ones loaded and which ones were dead — dead ones must show the disabled state, not a blank screen.
2. Calculator: SGPA test from §3 gives 8.11. CGPA test from §3 gives 8.18. Grade F (0) in one subject lowers the SGPA correctly. Search the whole app for the word "percentage" in UI, JSON, and code — zero matches in this module.
3. Calculator history: calculate, close the app, reopen — history is still there (local only). Tap "Clear history" — history is empty. Confirm no calculator data exists in MongoDB.
4. Guest test: open Resources as a guest (no login) — every card opens. Tap Notes Unit 2+ from Resources — the lock sheet still appears (guest gate unchanged). Tap PYQ from Resources — it opens free.
5. WebView test: open ERP, type nothing — confirm nothing is auto-filled, nothing is logged. Tap Back / Reload / Open in Browser — all three work. Turn off the internet, open a resource — the error state appears with Retry.
6. Fees test: open Pay Fees — the payment warning line is visible above the WebView.
7. Syllabus row: open any subject — the Syllabus row is there, opens `aktu.ac.in/syllabus.html` in the WebView.
8. Footer test: Resources screen shows "AKTU Notes is not affiliated with AKTU." No screen in this module says "official AKTU app" or uses AKTU branding as if it were official.
9. `npx tsc --noEmit` in the app — zero TypeScript errors. Full tap-through on a real Android phone, guest and logged-in.

## 9. What is still unknown — do not guess

- The exact Circulars sub-path on `aktu.ac.in`. V1 opens the homepage and lets the user tap through. Do not guess a sub-path.
- Whether AKTU changes its ERP / OneView URLs. The URLs live in one file (`resources.json`), so a change is a one-line edit — that is the whole point of §6.
- Whether a Circulars push-alert feed is wanted. It is NOT in this module. If Ansh asks for it later, it needs a server poller + a decision on what counts as "new" — do not build it speculatively now.

Deliverable: the Resources tab working in Expo Go, plus the native Calculator, plus the shared WebView, plus the Syllabus row — with every link coming from `resources.json` and no other URL in the code. Nothing else in this prompt.
