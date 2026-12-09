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
