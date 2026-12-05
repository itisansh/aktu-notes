# AKTU Notes

Free study materials for university students. React Native (Expo) app with a Node.js 24, Express and MongoDB Atlas backend. Catalogue and authentication are implemented; admin uploads and the PDF reader are still pending.

## Run

1. Run `npm ci`.
2. Copy `.env.example` to `.env` and set your Atlas URI (already configured on this computer).
3. Run `npm run check:db`, then `npm start`.
4. Open `http://localhost:3000/health`.

Run `npm test` for backend checks. Credentials stay in `.env`, which Git ignores.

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

Run `npm run setup:catalogue` once per database to create validated collections and indexes. Existing incompatible collections are left unchanged and reported for review.

- `GET /api/subjects` — subjects, with optional `q`, `branch`, `semester`, `syllabusVersion`.
- `GET /api/materials` — published materials; also accepts `subjectId` and `type` (`notes`, `handwritten`, `pyq`).
- `GET /api/subjects/:id` and `/api/materials/:id` — individual records.
- Both lists accept `page` and `limit` (maximum 50).
- Example: `/api/subjects?branch=CSE&semester=5&syllabusVersion=2024-25`.

Run `npm run check:catalogue` to test the live database and API without writing records.

Collections start empty. Subject records require name, code, university (`AKTU`), programme (`B.Tech`), uppercase branches, semester and syllabusVersion. Materials require title, subjectId, type, status, source, the same curriculum fields and createdAt. File paths are excluded from public responses.

No public write endpoints are exposed. Admin editing, file validation and subject-reference checks belong to the authenticated upload module; do not manually publish incomplete records. Actual subject mappings must be checked against the applicable syllabus when real content is added.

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

References: [Resend domains](https://resend.com/docs/dashboard/domains/introduction), [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).
