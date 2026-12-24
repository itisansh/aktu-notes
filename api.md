# AKTU Notes API Reference

REST API documentation for the AKTU Notes backend (`server.js` / `src/`).

- **Production Base URL:** `https://api.aktunotes.itsansh.xyz`
- **Local Development URL:** `http://localhost:3000`
- **Authentication:** Cookie-based sessions powered by Better Auth (plus `@better-auth/expo` on mobile).
- **Base URL Env:** `BETTER_AUTH_URL` (falls back to `APP_URL`, or `http://localhost:3000` locally).
- **Trusted Origins:** `BETTER_AUTH_URL` / `APP_URL`, `WEB_URL` (default `https://aktunotes.itsansh.xyz`), Expo scheme from `mobile/app.json` (`aktunotes://`, `aktunotes://*`), and optional `BETTER_AUTH_TRUSTED_ORIGINS` (`exp://`, `exp://*` outside production).
- **Proxy IP Resolution:** Express `trust proxy` (via `TRUST_PROXY`, default `1`) and `advanced.ipAddress.ipAddressHeaders` (`cf-connecting-ip`, `true-client-ip`, `x-real-ip`, `x-forwarded-for`, `x-resolved-client-ip`, plus optional `TRUSTED_PROXIES`).

---

## Error Format

Application routes return JSON errors with the following status codes:

```json
{ "error": "Human-readable error message" }
```

| Status | Meaning |
| --- | --- |
| `400` | Validation error, unknown/invalid query filter, malformed ObjectId, or invalid JSON body |
| `401` | Missing or expired session (`{ "error": "Sign in required" }`) |
| `404` | Route or published resource not found (`{ "error": "Not found" }` or `{ "error": "PDF unavailable" }`) |
| `413` | Request payload too large (`{ "error": "Request is too large" }`) |
| `429` | Per-IP rate limit exceeded on `/api/materials/:id/file`, `/export`, `/preview` (includes `Retry-After` header), or `/api/auth/*` |
| `500` | Unexpected internal error (`{ "error": "Unable to complete request" }`) |
| `503` | Database unavailable on `/health` |

Better Auth routes under `/api/auth/*` return Better Auth JSON errors (`{ "message": "...", "code": "..." }`) and rate-limit responses (`429`).

---

## Health & App Metadata

### `GET /`
Returns basic service status.

**Response `200`:**
```json
{
  "name": "AKTU Notes",
  "module": "Catalogue",
  "status": "running"
}
```

---

### `GET /health`
Pings MongoDB Atlas and reports database connectivity. Sets `Cache-Control: no-store`.

**Response `200` (healthy):**
```json
{
  "status": "ok",
  "database": "connected"
}
```

**Response `503` (unhealthy):**
```json
{
  "status": "unavailable",
  "database": "disconnected"
}
```

---

### `GET /api/app-version`
Returns public Android APK update metadata from backend environment variables (`APP_LATEST_VERSION`, `APP_MIN_VERSION`, `APP_APK_URL`, `APP_RELEASE_NOTES`). Sets `Cache-Control: no-store`.

- Returns `null` for all fields if `APP_LATEST_VERSION` or a valid `https:` `APP_APK_URL` is not configured.

**Response `200`:**
```json
{
  "latestVersion": "1.0.3",
  "minSupportedVersion": "0.1.0",
  "apkUrl": "https://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk",
  "releaseNotes": "CSE notes and previous-year question papers for all four years, updated navigation and reader controls."
}
```

---

## Authentication

### `GET /api/auth-config`
Returns which sign-in methods are currently enabled on the server.

**Response `200`:**
```json
{
  "email": true,
  "google": true
}
```

---

### `GET /api/me` *(Auth required)*
Returns the authenticated user from the active session. Sets `Cache-Control: no-store`.

**Response `200`:**
```json
{
  "user": {
    "id": "675...",
    "name": "Student Name",
    "email": "student@example.com",
    "emailVerified": true
  }
}
```

**Response `401`:**
```json
{ "error": "Sign in required" }
```

---

### Better Auth Endpoints (`/api/auth/*`)

All `/api/auth/*` endpoints are handled by Better Auth with database-backed rate limiting per resolved client IP (global limit: 120 requests per 60s, plus per-route rules below).

| Method & Path | Rate Limit | Request Body / Notes |
| --- | --- | --- |
| `POST /api/auth/sign-up/email` | 20 / 60s | `{ name, email, password, callbackURL? }` — `password` must be **8–128 characters**. Sends a single 6-digit verification OTP to `email` via Resend (10-minute expiry). |
| `POST /api/auth/sign-in/email` | 20 / 60s | `{ email, password }` — Requires `emailVerified: true`; unverified accounts trigger a fresh 6-digit OTP (`403`). |
| `POST /api/auth/email-otp/verify-email` | 20 / 60s | `{ email, otp }` — Verifies the 6-digit OTP (max 5 attempts) and automatically creates a session (`autoSignInAfterVerification: true`). |
| `POST /api/auth/email-otp/send-verification-otp` | 10 / 60s | `{ email, type }` — Sends a new 6-digit OTP (`"email-verification"`, `"forget-password"`, or `"sign-in"`) and invalidates the previous code. |
| `POST /api/auth/email-otp/check-verification-otp` | 3 / 60s | `{ email, type, otp }` — Validates an OTP without consuming it. |
| `POST /api/auth/email-otp/request-password-reset` | 10 / 60s | `{ email }` — Sends a 6-digit reset OTP via Resend if the account exists. |
| `POST /api/auth/email-otp/reset-password` | 15 / 60s | `{ email, otp, password }` — Updates password (`8–128` chars) and revokes existing sessions. |
| `POST /api/auth/request-password-reset` | 10 / 60s | `{ email, redirectTo }` — Link-based password reset fallback. |
| `POST /api/auth/reset-password` | 15 / 60s | `{ newPassword, token }` — Link-based password reset completion (`8–128` chars). |
| `POST /api/auth/sign-in/social` | 20 / 60s | `{ provider: "google", callbackURL: "aktunotes://home" }` — Initiates Google OAuth flow. |
| `GET /api/auth/callback/google` | — | Google OAuth redirect callback (`BETTER_AUTH_URL + /api/auth/callback/google`). |
| `GET /api/auth/get-session` | 120 / 60s | Returns `{ session, user }` or `null`. |
| `POST /api/auth/sign-out` | 120 / 60s | Revokes the current session. |

---

## Catalogue & Study Materials

Public read-only catalogue JSON endpoints (`GET /api/sources`, `GET /api/labs`, `GET /api/subjects`, `GET /api/subjects/:id`, `GET /api/materials`, `GET /api/materials/:id`) return `Cache-Control: public, max-age=60, stale-while-revalidate=120`. File streaming, export, and preview endpoints remain `Cache-Control: no-store`.

### `GET /api/sources`
Lists published educators/sources with overall and per-year (`1`–`4`) material and subject counts. Unknown query keys return `400`.

**Query Parameters:**
| Param | Type / Constraints | Description |
| --- | --- | --- |
| `type` | `notes` \| `handwritten` \| `pyq` \| `syllabus` | Filter by category; comma-separated combinations such as `notes,handwritten` are supported |
| `branch` | string (1–100 chars) | Uppercased branch filter |
| `year` | integer `1–4` | Maps to semesters `[year*2 - 1, year*2]` |
| `semester` | integer `1–8` | Must match `year` if both are supplied |
| `subjectId` | 24-hex ObjectId | Filter sources to those with published materials for a specific subject (also disables minimum source eligibility thresholds) |
| `includeAll` | boolean (`true`/`1` \| `false`/`0`) | When `true`, disables minimum material/subject eligibility thresholds and returns all matching non-lab sources |
| `syllabusVersion` | string (1–100 chars) | e.g. `2024-25` |

---

### `GET /api/labs`
Lists published materials belonging to lab subjects matching the supplied curriculum filters (`branch`, `year`, `semester`, `syllabusVersion`, `q`, `limit` up to `50`). Returns `{ "items": [...] }`, with each material augmented with `subjectName` and `subjectCode`.

---

### `GET /api/subjects`
Lists subjects with optional curriculum filters and pagination. Unknown query keys return `400`.

**Query Parameters:**
| Param | Type / Constraints | Description |
| --- | --- | --- |
| `q` | string (1–120 chars) | Full-text search on `name`, `code`, and `aliases` (style keywords such as `one-shot` or `handwritten` also scope to subjects with matching published materials) |
| `branch` | string (1–100 chars) | Uppercased branch filter (e.g. `CSE`) |
| `year` | integer `1–4` | Maps to semesters `[year*2 - 1, year*2]` |
| `semester` | integer `1–8` | Must match `year` if both are supplied |
| `syllabusVersion` | string (1–100 chars) | e.g. `2024-25` |
| `type` | `notes` \| `handwritten` \| `pyq` \| `syllabus` | Scope subjects to those with matching published materials (also attaches `materialCount`) |
| `source` | string (1–200 chars) | Scope subjects to a specific educator/source (also attaches `materialCount`) |
| `page` | integer `1–1000` (default `1`) | Page number |
| `limit` | integer `1–50` (default `20`) | Page size |

**Response `200`:**
```json
{
  "items": [
    {
      "_id": "675...",
      "name": "Database Management System",
      "code": "BCS501",
      "shortName": "DBMS",
      "category": "Core",
      "aliases": ["DBMS"],
      "branches": ["CSE"],
      "semester": 5,
      "syllabusVersion": "2024-25",
      "university": "AKTU",
      "programme": "B.Tech"
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 20
}
```

---

### `GET /api/subjects/:id`
Fetches a single subject by 24-character hex MongoDB ObjectId.

- Returns `400` for an invalid ID, `404` if not found.

---

### `GET /api/materials`
Catalogue list endpoints accept comma-separated types; Notes uses `type=notes,handwritten` to include both categories.

Lists **published** study materials only (`draft` and `archived` items are always excluded). Private fields (`filePath`, `uploadedBy`, `searchText`, `driveFileId`, `drivePath`, `driveMd5Checksum`, `driveModifiedTime`) are never returned.

**Query Parameters:**
Supports all `GET /api/subjects` parameters plus:
| Param | Type / Constraints | Description |
| --- | --- | --- |
| `q` | string (1–120 chars) | Weighted full-text search across `title` (weight `10`), `source` (weight `5`), and private `searchText` (weight `3`). Explicit `one-shot` keywords filter by `isOneShot: true` (plus `$text` on any remaining terms) to avoid hyphen negation or false positives on `"one"`. Exact `handwritten` queries `{ type: 'handwritten' }` directly via index (no regex fallback). |
| `noteStyle` | `one-shot` \| `handwritten` | Optional note-style filter applied before pagination (`one-shot` filters by `isOneShot: true`; `handwritten` queries `{ type: 'handwritten' }` directly via index with no regex fallback); omit it to include all styles |
| `subjectId` | 24-hex ObjectId | Filter materials belonging to a subject |
| `type` | `notes` \| `handwritten` \| `pyq` \| `syllabus` | Filter by material category |
| `source` | string (1–200 chars) | Filter by exact educator/source name |

**Response `200`:**
```json
{
  "items": [
    {
      "_id": "675...",
      "title": "DBMS Unit 1 Notes",
      "subjectId": "675...",
      "type": "notes",
      "branches": ["CSE"],
      "semester": 5,
      "syllabusVersion": "2024-25",
      "source": "Department Notes",
      "unit": "1",
      "examSession": "2024-25",
      "paperCode": "BCS501",
      "examParity": "Odd",
      "createdAt": "2026-12-06T00:00:00.000Z",
      "size": 1048576,
      "pageCount": 24,
      "contentHash": "e3b0c442..."
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 20
}
```

---

### `GET /api/materials/:id`
Fetches metadata for a single **published** material by 24-hex ObjectId (`400` if invalid, `404` if missing or not published).

---

### `GET /api/materials/:id/file`
Streams a published file from Google Drive (`STORAGE_MODE=gdrive`) or the configured local disk (`UPLOAD_DIR`) for the app reader and app-private offline storage. Supports HTTP byte ranges (`Accept-Ranges: bytes`). Syllabus PDFs, regular notes and handwritten notes for Units 1 and 2 are guest-readable. Up to two older published PYQs per subject are also guest-readable. Their metadata contains `guestAccessible: true`. Other PYQs and remaining notes require sign-in.

**Response Headers (`200` / `206`):**
- `Content-Type: application/pdf`
- `Content-Disposition: inline; filename="study-material.pdf"`
- `X-Content-Type-Options: nosniff`
- `Cache-Control: no-store`
- `Content-Security-Policy: sandbox`
- `Accept-Ranges: bytes` (Drive-backed streams)
- `Content-Range` / `Content-Length` (when provided by Drive or known size)
- `ETag: "<sha256>"` (when `contentHash` is present)

**Error Responses:**
- `401` if not signed in and the material is not guest-accessible
- `400` if `:id` is invalid
- `404` (`{ "error": "PDF unavailable" }`) if unpublished or missing from storage
- `429` if the per-IP rate limit is exceeded (`40` requests / `60s` per IP; includes `Retry-After`)
- `503` if a Drive-backed material is requested while Google Drive is not configured

### `GET /api/materials/:id/preview/:version/:page`
Returns one rendered PNG page of a published PYQ. Guests can read the server-selected papers with `guestAccessible: true`. Other papers require sign-in and return `401` to guests. Responses use `Cache-Control: no-store`. Rate-limited per IP (`60` requests / `60s`; returns `429` with `Retry-After`). Use the material's `contentHash` as `:version` and a one-based page number within `pageCount`. Missing materials, stale hashes and out-of-range pages return `404`. A busy renderer may return `503`, which the app lets a reader retry.

### `GET /api/materials/:id/export`
Returns the original PDF attachment for a published PYQ. Guests can export up to two older papers per subject, selected independently of client filters and pagination. Other PYQs return `401` to guests. Non-PYQ exports are rejected. Rate-limited per IP (`40` requests / `60s`; returns `429` with `Retry-After`). The app uses this endpoint for public PDF downloads and sharing.

The selection uses the exam year, falling back to a year in the title. Dated papers come first, oldest first. Creation time and ID break ties, and undated papers follow dated papers. Subjects with fewer than two published papers expose all of them. Eligibility is recomputed when metadata, files or previews are requested, so cached client metadata cannot authorize a file request.

---

## AKTU Results

### `GET /api/result/health`
Reports whether the optional No-DOB result endpoint (`RESULT_NODOB_PROVIDER_URL`) is configured and healthy. Sets `Cache-Control: no-store`.

**Response `200`:**
```json
{
  "official": "unknown",
  "noDobProvider": "not-configured",
  "providerUrlConfigured": false
}
```

---

### `POST /api/result/no-dob`
Validates the `rollNo` JSON body (strictly 13 digits) and returns normalized semester/subject result JSON when configured. Sets `Cache-Control: no-store`.

**Response `400` (`INVALID_ROLL`):**
```json
{
  "error": "INVALID_ROLL",
  "message": "Enter 13-digit university roll number"
}
```

**Response `502` (`PROVIDER_DOWN`):**
Returned when `RESULT_NODOB_PROVIDER_URL` is unconfigured or unreachable.

---

### `GET /api/result/no-dob/pdf?rollNo=<13-digit>`
Returns either `{ "directUrl": "https://oneview.aktu.ac.in/..." }` or an ephemeral generated `application/pdf` marksheet with `X-Temp-File-Expires-At`. Sets `Cache-Control: no-store`.

---

## Announcements & Developer Notices

### `GET /api/announcements`
Public cached snapshot of recent AKTU circulars synced from MongoDB's `announcementFeed` collection (up to 200 notices). Sets `Cache-Control: public, max-age=60`. Returns `{ items, lastUpdated, stale, source }`. See [docs/announcements.md](docs/announcements.md).

---

### `GET /api/developer-notices`
Public list of developer notices shown in the in-app notification bell. Sets `Cache-Control: public, max-age=30`.

### `POST /api/developer-notices` *(Bearer auth)*
Publishes a new notice (max 50 retained). Requires `Authorization: Bearer <DEV_NOTICE_SECRET>` (falls back to `ADMIN_SECRET`). Sets `Cache-Control: no-store`. Request body (max `16kb`):
```json
{
  "title": "Short title (1–140 chars)",
  "body": "Message body (1–2000 chars)",
  "tag": "Update",
  "url": "https://aktunotes.itsansh.xyz"
}
```
Allowed `tag` values: `Update`, `Notes`, `Fix`, `Alert`. Returns `201` with `{ item }`. Returns `503` if no secret is configured, `401` on invalid/missing token, or `400` on validation errors.

### `DELETE /api/developer-notices/:id` *(Bearer auth)*
Deletes a developer notice by ID using the same Bearer token. Returns `{ "deleted": true }` or `404` if not found.

---

## Admin Google Drive Sync

All `/api/admin/*` endpoints require `Authorization: Bearer <DRIVE_SYNC_SECRET>` (falls back to `ADMIN_SYNC_TOKEN`, then `ADMIN_SECRET`) and set `Cache-Control: no-store`. Returns `503` if unconfigured or `401` on invalid/missing token.

### `GET /api/admin/drive-sync/status`
Returns current Drive sync metadata from MongoDB plus `driveConfigured` and `syncRunning` flags.

### `POST /api/admin/drive-sync`
Triggers a Google Drive → MongoDB catalogue sync (accepts options via query string or JSON body, max `16kb`):

| Param | Default | Description |
| --- | --- | --- |
| `dryRun` | `false` | Inspect Drive and report planned changes without writing to MongoDB |
| `prune` | `false` | Archive Drive-backed materials missing from the scanned Drive tree |
| `folderId` | `GDRIVE_ROOT_FOLDER_ID` | Optional Drive folder ID override |
| `limit` | `50` | Integer `1–500` bounding processed items per run |

Returns `409` if another sync is already running, or `503` if Drive credentials / `GDRIVE_ROOT_FOLDER_ID` are not configured.
