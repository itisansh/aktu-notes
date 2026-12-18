# Render deployment and PDF storage (Google Drive / persistent disk)

The backend is configured in `render.yaml` with `STORAGE_MODE=gdrive` (primary Google Drive streaming) while retaining legacy persistent-disk support (`UPLOAD_DIR=/var/data/notes`, `PERSISTENT_DISK_PATH=/var/data`) for local-backed records and rollback. The React Native mobile app is built separately; Render runs the API and static website.

## 1. Publish the reviewed code

The repository is https://github.com/itisansh/aktu-notes. Commit and push reviewed changes before deploying; Render cannot deploy changes that exist only on this computer.

The root render.yaml describes a paid Starter Node web service in Singapore, a 1 GB disk, manual deployments, /health, and a pre-deploy catalogue-index setup. These match the approved $7.25/month base configuration; usage overages are extra. Check the service settings before creating a Blueprint.

For an existing service, apply the settings below instead of creating a second service/disk accidentally.

## 2. Render service settings

| Setting | Value |
| --- | --- |
| Service type | Web Service, Node runtime, paid instance |
| Root Directory | Repository root containing package.json and server.js |
| Build | npm ci --omit=dev && npm run test:backend |
| Pre-deploy | npm run check:render && npm run setup:catalogue |
| Start | npm run start:render |
| Health check | /health |
| Instances | 1 |
| Auto-deploy | Off initially |

Use New → Blueprint with render.yaml, or enter those settings in a Web Service manually. Leave PORT managed by Render; the server already reads it and binds to 0.0.0.0.

`render.yaml` also defines the `aktu-notes-web` static site (`rootDir: website`, `buildCommand: pnpm install && pnpm build`, `staticPublishPath: dist`, manual deploys); see [website/README.md](../website/README.md) for static-site details.

## 3. Persistent disk

On the service creation form open Advanced, or on an existing service open Disk → Add Disk:

- Name: aktu-notes-pdfs
- Mount path: /var/data
- Size: 1 GB in the prepared Blueprint, matching the approved initial budget.

Set UPLOAD_DIR=/var/data/notes and PERSISTENT_DISK_PATH=/var/data. Do not upload PDFs to the repository directory or temporary folders. The startup code creates notes, verifies the mount on Render and tests writing a temporary probe before serving requests. The probe is removed. A missing disk stops startup instead of silently writing PDFs to ephemeral storage.

Only files under the mount survive restarts/deployments. Disks require a paid compatible service, allow one instance and introduce deployment downtime. Disk access is unavailable to build/pre-deploy jobs; imports must run from the live service Shell/SSH after deployment. The pre-deploy command only prepares MongoDB indexes.

Reference: https://render.com/docs/disks

## 4. Environment variables

Enter secrets privately in Render Environment; do not put them in Git or chat.

| Variable | Required value |
| --- | --- |
| NODE_ENV | production |
| NODE_VERSION | 24.17.0 (prepared configuration) |
| MONGODB_URI | Your Atlas application connection string |
| MONGODB_DB | aktu-notes-app |
| BETTER_AUTH_SECRET | Stable random secret, at least 32 characters; Blueprint can generate it |
| BETTER_AUTH_URL | Actual HTTPS API origin, e.g. `https://api.aktunotes.itsansh.xyz` |
| APP_URL | Optional legacy fallback for scripts (defaults to `BETTER_AUTH_URL` when unset) |
| WEB_URL | Web frontend origin, e.g. `https://aktunotes.itsansh.xyz` |
| BETTER_AUTH_TRUSTED_ORIGINS | Optional comma-separated extra trusted origins for Better Auth |
| TRUST_PROXY | Reverse-proxy hop count for `X-Forwarded-For` IP resolution (default `1`) |
| TRUSTED_PROXIES | Optional comma-separated trusted proxy CIDR/IP list for Better Auth |
| GOOGLE_CLIENT_ID | Google Web OAuth client ID |
| GOOGLE_CLIENT_SECRET | Google OAuth client secret |
| RESEND_API_KEY | Sending API key |
| EMAIL_FROM | Verified sender address, e.g. noreply@aktunotes.itsansh.xyz |
| STORAGE_MODE | `gdrive` (production default in `render.yaml`) or `local` |
| GDRIVE_ROOT_FOLDER_ID | Google Drive root folder ID when `STORAGE_MODE=gdrive` |
| GDRIVE_SERVICE_ACCOUNT_JSON | Service account JSON string (or use `GDRIVE_SERVICE_ACCOUNT_EMAIL` + `GDRIVE_SERVICE_ACCOUNT_PRIVATE_KEY`) |
| GDRIVE_OAUTH_CLIENT_ID / SECRET / REFRESH_TOKEN | Optional OAuth2 user credentials for Drive access (alternative to service account) |
| DRIVE_SYNC_SECRET | Bearer token for `GET/POST /api/admin/drive-sync` (falls back to `ADMIN_SYNC_TOKEN` / `ADMIN_SECRET`) |
| DEV_NOTICE_SECRET | Optional Bearer token for `POST/DELETE /api/developer-notices` (falls back to `ADMIN_SECRET`) |
| UPLOAD_DIR | `/var/data/notes` (required for `local` mode or while legacy local records remain) |
| PERSISTENT_DISK_PATH | `/var/data` (required when mounting the Render disk) |
| RESULT_NODOB_PROVIDER_URL | Optional HTTPS URL for pluggable No-DOB AKTU result provider |
| RESULT_NODOB_PROVIDER_METHOD | Optional provider HTTP method: `POST` (default) or `GET` |
| RESULT_NODOB_PROVIDER_TIMEOUT_MS | Optional provider timeout in ms (`1000`–`30000`, default `15000`) |
| APP_LATEST_VERSION | Optional: latest mobile release semver (e.g. `1.0.2`) |
| APP_MIN_VERSION | Optional: minimum supported semver before blocking update modal |
| APP_APK_URL | Optional: HTTPS GitHub Release `.apk` asset URL |
| APP_RELEASE_NOTES | Optional: short release summary shown in the in-app update prompt |

Render supplies RENDER=true. Do not enable it on your local development machine. Do not rotate BETTER_AUTH_SECRET on every deploy; doing so disrupts sessions.

Both Google and Resend configuration are currently required by production startup. Credentials being present does not prove provider configuration or delivery.

In Atlas Network Access, allow the service's outbound CIDR ranges shown under Render Connect → Outbound. Ensure the database user can access the application DB and create its required collections/indexes. The importer requires transaction support, as provided by an Atlas replica-set cluster. Use a separate identity/database for integration tests if the production user is intentionally restricted.

Reference: https://render.com/docs/outbound-ip-addresses

In Google Cloud, configure this exact authorized redirect URI:

https://YOUR-SERVICE.onrender.com/api/auth/callback/google

When switching to api.aktunotes.itsansh.xyz, first bind the domain and wait for HTTPS, then update `BETTER_AUTH_URL`, the Google callback and the mobile API URL together. Verify the sending domain and disable authentication-email tracking in Resend.

## 5. After the first deploy

Open the service Shell and run:

```sh
npm run check:render -- --runtime
```

It checks production configuration (including Drive credentials when `STORAGE_MODE=gdrive`, and HTTPS `RESULT_NODOB_PROVIDER_URL` if set), writable PDF storage (skipped only when Drive mode is enabled and `UPLOAD_DIR` is unset), database connectivity and text indexes. It creates/removes only its storage probe; it does not insert database records. If index checks fail, run `npm run setup:catalogue` and retry; it reconciles changed index definitions and merges missing schema fields/enums into existing Atlas `$jsonSchema` validators via `collMod`.

Check the public API:

- GET /health → HTTP 200 and database connected.
- GET /api/auth-config → email and google true.
- GET /api/subjects and /api/materials → HTTP 200 (an empty catalogue is valid).
- GET /api/materials/VALID_ID/file without a session → HTTP 401.

## 6. Sync Google Drive PDFs (or upload to legacy disk)

### Google Drive (`STORAGE_MODE=gdrive`)

After uploading PDFs into the Drive folder referenced by `GDRIVE_ROOT_FOLDER_ID` and sharing it with the service account, trigger a dry-run sync first:

```sh
curl -H "Authorization: Bearer $DRIVE_SYNC_SECRET" https://api.aktunotes.itsansh.xyz/api/admin/drive-sync/status
curl -X POST -H "Authorization: Bearer $DRIVE_SYNC_SECRET" "https://api.aktunotes.itsansh.xyz/api/admin/drive-sync?dryRun=true&prune=false&limit=50"
```

Review the dry-run report before running without `dryRun=true`. Keep `prune=false` until you explicitly verify removed paths. See [api.md](../api.md) for all parameters and [docs/v1.0.2-cleanup.md](v1.0.2-cleanup.md) for the rollout checklist.

### Legacy persistent disk (`STORAGE_MODE=local`)

Add your SSH public key to Render Account Settings → SSH Public Keys. Use the service's Connect → SSH command to obtain its exact SSH username/host. Paid web services support SSH/Shell.

In Render Shell:

```sh
mkdir -p /var/data/notes/subject-code
```

From your computer, replace USER and SSH_HOST with the service connection values:

```sh
scp ./unit-1.pdf USER@SSH_HOST:/var/data/notes/subject-code/unit-1.pdf
scp ./materials.json USER@SSH_HOST:/var/data/materials.json
```

Use artifacts/materials.example.json as the manifest shape. The file field must be relative to UPLOAD_DIR: subject-code/unit-1.pdf. Fill in actual subject/code, uppercase branch values, semester, syllabusVersion, source and title. Valid types are notes, handwritten, pyq and syllabus. Start with status draft.

Then in the live Render Shell:

```sh
npm run import:materials -- /var/data/materials.json --dry-run
npm run import:materials -- /var/data/materials.json
```

After verifying the material and distribution permissions, change its manifest status to published, upload the updated manifest and rerun the import. Drafts are hidden. Reimporting the same file path updates its record. To withdraw it, set archived and reimport. Use versioned filenames when replacing PDFs. Files must be valid unencrypted PDFs, up to 25 MB and 2,000 pages.

The disk holds PDF bytes; Atlas holds metadata/accounts. Uploading a PDF alone does not add a catalogue entry. There is no public upload screen.

References: https://render.com/docs/disks and https://render.com/docs/ssh

## 7. Connect and test the mobile app

Set EXPO_PUBLIC_API_URL to the exact HTTPS API origin in the mobile build environment (or mobile/.env for local builds). Rebuild the mobile application after changing this value. Verify a signed APK on a real phone: Google login, email verification/reset links, PDF reading, downloads, offline restart and sign-out.

This backend setup does not resolve the previously reported mobile dependency advisories, account-deletion workflow, accessibility activation or real-device testing gaps. A live healthy API is one release gate, not proof of full app production readiness.

## 8. Afterwards: persistence and recovery

Upload/register a small permitted test PDF, restart/redeploy, and confirm that it still opens after sign-in. Monitor disk usage. Keep an independent versioned PDF backup and back up Atlas separately; coordinate restores so catalogue paths match files. Test restoring both. Render disk snapshots do not back up your external Atlas database.

Deployment configuration alone does not create a Render service or paid disk. Verify the deployed commit and live checks before declaring a release ready.
