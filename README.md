# AKTU Notes

## Static website

The public landing page is in [`website/`](website/README.md) (React + Vite + Tailwind CSS), configured in `render.yaml` as the `aktu-notes-web` Render Static Site alongside the API. It includes an interactive phone preview, app information, privacy details, and GitHub Releases links. The Android APK is marked as coming soon until a real release asset URL is set in `website/src/data/siteData.js`.

Free study materials for university students. React Native (Expo) app with a Node.js 24, Express and Mongoose backend connected to MongoDB Atlas. Owners transfer PDFs directly to a Render persistent disk and register them with a command. Catalogue, authentication, file registration, the native PDF reader and app-private offline downloads are implemented. Deployment and native device verification remain pending.

## Run

1. Run `npm ci`.
2. Copy `.env.example` to `.env` and set your Atlas URI (already configured on this computer).
3. Run `npm run check:db`, then `npm start`.
4. Open `http://localhost:3000/health`.

Run `npm test` for backend checks. Credentials stay in `.env`, which Git ignores.

Database overview: [src/database/README.md](src/database/README.md). Model fields live in `src/models/`; readable Mongoose queries live in `src/services/`.

## Render settings

- Runtime: Node 24
- Build: `npm ci`
- Start: `npm run start:render`
- Health check: `/health`
- Environment: `MONGODB_URI`, `MONGODB_DB=aktu-notes-app`
- Allow your Render service's outbound IP ranges in Atlas network access.

Repository: [itisansh/aktu-notes](https://github.com/itisansh/aktu-notes). Deployment and domain binding are pending.

| Purpose | Production address |
| --- | --- |
| APK download, app information and privacy policy | `https://aktunotes.itsansh.xyz` |
| Render backend: `APP_URL` and mobile `EXPO_PUBLIC_API_URL` | `https://api.aktunotes.itsansh.xyz` |
| Resend `EMAIL_FROM` | `noreply@aktunotes.itsansh.xyz` |

Before the custom API domain is connected, use the actual Render `https://SERVICE.onrender.com` address for both API variables. The Google redirect must use that same backend origin plus `/api/auth/callback/google`. Change all three together when switching domains. Keep `APP_URL=http://localhost:3000` for local backend development.

## Module 2 — Catalogue

Run `npm run setup:catalogue` once per database to create missing collections and Mongoose indexes. It preserves existing records, indexes and Atlas validators. Mongoose schemas validate new application writes.

- `GET /api/subjects` — subjects, with optional `q`, `branch`, `semester`, `syllabusVersion`.
- `GET /api/materials` — published materials; also accepts `subjectId` and `type` (`notes`, `handwritten`, `pyq`).
- `GET /api/subjects/:id` and `/api/materials/:id` — individual records.
- Both lists accept `page` and `limit` (maximum 50).
- Example: `/api/subjects?branch=CSE&semester=5&syllabusVersion=2024-25`.

Run `npm run check:catalogue` to test the live database and API without writing records.

Collections start empty. Subject records require name, code, university (`AKTU`), programme (`B.Tech`), uppercase branches, semester and syllabusVersion. Materials require title, subjectId, type, status, source, the same curriculum fields and createdAt. File paths are excluded from public responses.

No HTTP upload/write endpoints are exposed. Owners register PDF metadata through the operator-only import command, which validates files and links them to subjects. Actual subject mappings must be checked against the applicable syllabus when real content is added.

Run `npm run check:models` to test Mongoose create/find/populate and validation against a separate `<database>_mongoose_test` database. Its synthetic records are removed afterwards; no production notes are created.

## Module 3 — Authentication

- Website: `https://aktunotes.itsansh.xyz`; backend: `https://api.aktunotes.itsansh.xyz` (deployment and DNS binding still pending verification).
- Login: verified email/password plus Google OAuth2/OpenID Connect using Better Auth.
- Email service: Resend, for verification and password-reset emails.
- Sender: `noreply@aktunotes.itsansh.xyz`; verify `aktunotes.itsansh.xyz` in Resend before sending. Use Resend's exact DNS records, with email link tracking disabled for authentication emails.
- Set `APP_URL=https://api.aktunotes.itsansh.xyz` in production, keeping localhost for local development.
- Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `RESEND_API_KEY` privately in `.env` and Render environment settings. Never commit them or paste them in chat.
- Create a Google **Web application** OAuth client. Local redirect: `http://localhost:3000/api/auth/callback/google`. Production redirect: `https://api.aktunotes.itsansh.xyz/api/auth/callback/google` after connecting that domain to the backend.
- Set `BETTER_AUTH_SECRET` to a random value of at least 32 characters. Production requires HTTPS and configured Google and Resend credentials.

The backend includes sessions, verification emails, password reset, session revocation and rate limits. Missing provider credentials disable that sign-in method locally. Real Google sign-in and Resend delivery still need credentials and end-to-end validation.

Run `npm run check:auth` for the integration check. It creates a temporary account in a separate `<database>_auth_test` database, captures emails locally, checks verification/reset/session behavior and removes that account afterwards.

## Module 4 — Email

- Add `RESEND_API_KEY` and `EMAIL_FROM` to the backend `.env`; `.env.example` has the proposed sender.
- Run `npm run check:email` to validate local email settings without sending mail or accessing Resend.
- Verify the exact sender domain/subdomain in Resend and disable open/click tracking for authentication links.
- Optional: `npm run check:email -- --remote` reads domain status from Resend. A sending-only key cannot read domain settings; check the dashboard instead of broadening your production key's permissions.
- `npm run check:auth` exercises the Express routes, email links and app redirects with captured test messages. Actual inbox delivery and Google sign-in still require a manual test after configuration.

The design reference is in `artifacts/`; the actual React Native app is in `mobile/`. The backend follows the shared `routes → controllers → services`, `models`, `middlewares`, `database`, `scripts` and `utils` folders.

### Mobile app

1. In `mobile`, run `npm ci`.
2. Copy `.env.example` to `.env`. Set `EXPO_PUBLIC_API_URL` to a backend URL your phone can reach; localhost on a phone points to the phone itself. Set the backend's `APP_URL` consistently. Google sign-in on a physical device needs a reachable HTTPS backend with an exact registered callback.
3. Run `npm run android` with Android SDK tooling installed, or build an iOS development app on macOS. Use a development build for authentication deep links.
4. Run `npm start` to start the development server, and `npm run check` for TypeScript checks.

Only the backend URL belongs in the mobile environment. Google client secrets, the Resend key and MongoDB credentials belong on the backend. Native device sign-in has not yet been verified.

### Module 5 — Direct Render uploads and registration

1. Attach a persistent disk at `/var/data` and set backend `UPLOAD_DIR=/var/data/notes`.
2. In the service's Shell, run `mkdir -p /var/data/notes`, then transfer PDFs into that directory with SSH/SFTP/SCP. Preserve your chosen subfolders and filenames.
3. Copy [artifacts/materials.example.json](artifacts/materials.example.json) to a private manifest and fill in real subject/material details. Each `file` is relative to `UPLOAD_DIR`. A PDF's `type` is `notes`, `handwritten` or `pyq`.
4. In the service's normal Shell, run `npm run setup:catalogue` once, then `npm run import:materials -- /var/data/materials.json --dry-run`.
5. Run `npm run import:materials -- /var/data/materials.json` to register. Entries default to `draft`; set their manifest `status` to `published` when ready, or `archived` to withdraw them, and rerun.

The importer checks every entry/PDF before writing. It uses short Mongoose transactions per subject/material pair; if a later write fails, earlier successful entries remain and rerunning is safe. The same file path updates the existing material rather than duplicating it. Original PDFs are never moved, copied or stored inside MongoDB. Use unique/versioned filenames for replacements, then register the new file before withdrawing the old one. Replacing a PDF without re-importing leaves its recorded hash/size out of date.

Only registered, published PDFs are served at `/api/materials/:id/file`, with a valid login session and byte-range support. Disk paths are hidden; size/page count and a SHA-256 content hash are available for the future reader/download manager. There is no public static PDF directory or app upload screen. Files must be unencrypted PDFs of up to 25 MB and 2000 pages. This validation is not malware scanning or DRM.

`npm run check:import` tests real Mongoose registration/transactions and authenticated file delivery in a separate `<database>_import_test` database using temporary generated PDFs. It removes its test records/files afterwards.

Production requires an absolute `UPLOAD_DIR`. Files outside a Render disk mount are temporary; a disk is limited to one service instance. [Render storage and transfer documentation](https://render.com/docs/disks).

### Module 6 — Reader and app-private offline downloads

The app now browses real subjects/materials, renders continuously scrolling PDFs with zoom, saves page position/bookmarks, and provides a Downloads section. Downloads are verified against the server's size/SHA-256 before being advertised as ready. Failed/cancelled downloads are cleaned up and can be retried; interrupted downloads restart rather than resuming partial bytes.

PDFs use account-scoped app-private directories, not Android's public Downloads/MediaStore or iOS file sharing. There are no Share/Export actions. Local SQLite holds only the download index, bookmarks and reading position; server data still uses Mongoose. Signing out asks for confirmation and removes that account's local PDFs and saved reading data. Better Auth's SecureStore cache permits offline access during an unexpired session; after expiry, sign in online again.

The PDF reader requires a development/native build, not Expo Go. Expo SDK 55-compatible PDF/blob plugins are pinned. Follow [mobile/README.md](mobile/README.md) for build and device checks. TypeScript, Android bundle generation, native prebuild configuration, and private-storage integration tests are checked; an actual APK/device test is still required. App-private storage is not DRM and cannot guarantee protection on a rooted/modified device.

References: [Resend domains](https://resend.com/docs/dashboard/domains/introduction), [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).


## About, privacy and extensible catalogue

The app now opens to a guest-browsable dashboard. Login and signup use a bottom sheet with mode tabs and Google/email options. PDF delivery still requires an authenticated account, including Unit 1; the artifact's guest Unit 1 access is not a production permission rule. Verification/reset still use real emailed links, not prototype codes.

About and Privacy & materials are available on the dashboard and Profile. A creator banner appears on app launch/foreground, disappears after five seconds, supports left/right swipe dismissal and an explicit close button, and opens About on tap. Persistent links remain after it disappears. Contact: hnkhbno@gmail.com.

Syllabus is a new `materials.type` value, backed by the existing MongoDB collection and indexes. Register a syllabus PDF with the usual material manifest, `type: "syllabus"`, a verified subject/semester/syllabusVersion and `status: "published"`. It uses `/api/materials?type=syllabus`, the same authenticated file endpoint, and existing private downloads and reader. No additional database or dependency is needed; no production records were inserted. Subject-level syllabi are supported; do not label a multi-subject syllabus as a single subject without reviewing its metadata.

The dashboard entry cards wrap on narrow layouts. About/privacy content scrolls, authentication supports keyboard avoidance, and the existing floating tab bar expands/collapses with scrolling. Native visual/device verification remains necessary: these changes bring the presentation closer to the reference but do not establish pixel-identical parity. The reference's source → year navigation remains follow-up work; the saved academic-year preference and bundled typography are described below.


### Artifact visual alignment

Dashboard/auth now bundle Manrope 400–800 and JetBrains Mono Bold for offline use. The dashboard has adjustable year/semester chips, reference-sized reading cards with SVG artwork, gradients, pages-left badges and progress bars, and two primary library entry cards. Handwritten/Syllabus remain secondary entries. Year defaults to the reference third-year view and can be changed from its chip; preferences are device/account scoped. The API now accepts year=1..4 and rejects conflicting semester selections. Deploy backend and mobile changes together.

Auth sheets use the reference 92 px offset above navigation (plus the safe-area inset), compact field/tab spacing and the Google mark; keyboard opening reduces the lower offset. Native rebuild is required for font/SVG modules. Screenshot/device verification remains pending, so pixel-identical rendering is not yet certified.
