# AKTU Notes — Master Code Cleanup, Inconsistency & Scalability Plan

**Repository:** `itisansh/aktu-notes`  
**Target Branch:** `feat/gdrive-migration` (post-`6dd0799`) -> `main`  
**Scope:** Backend (`src/`), Mobile (`mobile/`, `v1.0.2` / `versionCode: 3`), Curriculum Data (`src/data/curriculum/` & `notes-sync/`), Website (`website/`), and Docs (`docs/`, `api.md`, `README.md`)

---

## 0. Non-Negotiable Guardrails (Zero-Breakage Contract)

Every cleanup and refactor in this plan **must** preserve the following invariants:

1. **100% `v1.0.1` Android APK Backward Compatibility:**
   - Never rename, remove, or change the type of any public field returned by `/api/subjects`, `/api/sources`, `/api/materials`, `/api/materials/:id/file`, `/api/materials/:id/export`, or `/api/materials/:id/preview`.
   - Never expose internal/hidden fields (`searchText`, `driveFileId`, `drivePath`, `driveMd5Checksum`, `driveModifiedTime`) in public API JSON.
   - Preserve 100% of existing MongoDB `_id`s across all live materials and subjects so bookmarks and offline references in `v1.0.1` never break.
2. **Infrastructure & Cost Constraints ($0 Budget / Atlas M0 / Render 512 MB RAM):**
   - No `COLLSCAN` regressions on Atlas M0 (`512 MB` storage cap).
   - Constant-memory PDF streaming (`Readable.fromWeb` + `pipeline`) so Render never OOMs at `512 MB` RAM (on both $7 Starter and future Free Tier).
   - Keep Render's `/var/data` persistent disk + `UPLOAD_DIR` attached during rollout; detach both **together** only after 3–7 days of verified Drive-only traffic.
3. **Sideload & Play Protect Safety (`v1.0.2`):**
   - Never re-introduce `REQUEST_INSTALL_PACKAGES`, `MODIFY_AUDIO_SETTINGS`, `ACTION_MANAGE_UNKNOWN_APP_SOURCES`, or `application/vnd.android.package-archive`.
   - Never rotate the EAS `production` Android signing keystore.

---

## Part 1: Immediate Bugs & Inconsistencies (Fix Before Building `v1.0.2`)

These are concrete defects currently present on `feat/gdrive-migration` (`6dd0799`) that will ship to users if not fixed first.

| # | Area / File | Defect | Exact Fix (No Logic Breakage) |
| :--- | :--- | :--- | :--- |
| **1.1** | `mobile/services/static-subjects.ts` (`EXTRA_STATIC_SUBJECTS`) | `BCAI051`, `BCDS051`, and `BCDS501` still declare `branches: ['CSE']`, while the backend (`72249b8`) scoped them to `CSE-AIML` / `CSE-DS`. `appendZeroCountSubjects()` injects them as fake `0 files` cards into Sem 5 `CSE`. | Update `BCAI051` to `branches: ['CSE-AIML']` and `BCDS051` / `BCDS501` to `branches: ['CSE-DS']` to match `src/services/drive-path-parser.js`. |
| **1.2** | `mobile/screens/LibraryScreen.tsx` (`MaterialCard`) | Inside a Subject view (`inSubjectView: true`), `formatSimpleMaterialTitle()` already outputs `2025-26 (Odd) · BCS502`, and `MaterialCard`'s subtitle prints `${material.paperCode} ·` again — duplicating `BCS502` on every PYQ card. | Gate the subtitle `paperCode` prefix on `!inSubjectView` so `paperCode` renders once per card. |
| **1.3** | `package.json` (`scripts.test:backend`) | Render's `buildCommand` runs `npm run test:backend`, which omits `test/gdrive-sync.test.js`, `test/developer-notices.test.js`, `test/guest-pyq-policy.test.js`, `test/app-update.test.js`, and `test/result-calc.test.js`. Regressions in Drive sync or notices can deploy untested. | Add all five test files to `scripts.test:backend` and verify 100% pass under `npm ci --omit=dev`. |
| **1.4** | `mobile/screens/LibraryScreen.tsx` (`LibraryContent`) | `isFetchingScope` and `pullRefreshing` check `sourcesLoading` on `isFlowSelectionView`, ignoring `subjectSourcesLoading` on `browseStep === 'subject-sources'`. `handlePullRefresh` also clears `sourceCache` without clearing `subjectSourcesByKey`. | Include `subjectSourcesLoading` when `browseStep === 'subject-sources'` and reset `subjectSourcesByKey` inside `handlePullRefresh`. |
| **1.5** | `mobile/screens/LibraryScreen.tsx` (`downloadMaterial`) | `useCallback` omits `transferPyq` from its dependency array, risking stale closure behavior. | Add `transferPyq` to the `downloadMaterial` dependency array and re-run `node mobile/scripts/check-hook-order.mjs`. |
| **1.6** | `mobile/screens/ResourceWebViewScreen.tsx` | Accepts `note?: string` (passed by `ResultsScreen`, `ResourcesScreen`, `LibraryScreen`) and silently drops it. | Either render a compact subtle banner when `note` is present or remove the unused prop across all callers. |
| **1.7** | `mobile/components/ProjectInfo.tsx` | Hardcodes `v1.0.0`'s VirusTotal SHA-256 URL (`0 / 62 engines` vs `0 / 58` in `safety`), which becomes permanently stale on every new release. | Replace the hardcoded `v1.0.0` VirusTotal URL with a version-neutral GitHub Releases verification link and unify the copy. |
| **1.8** | `src/services/drive-path-parser.js` (`EXTRA_CANONICAL_SUBJECTS`) | `BOE309` and `BOE409` omit `aliases: ['EE']` (the only two entries missing their `shortName` in `aliases`). | Add `'EE'` to `BOE309` and `BOE409` aliases and update the corresponding assertions in `test/gdrive-sync.test.js`. |

---

## Part 2: Dead Code, Redundancy & Documentation Drift

### 2.1 Safe Code Removals & Deduplication
- **`mobile/services/app-update.ts` (`isDirectApkUrl`):** Zero production callers after `f8ef74a` removed `apk-updater.ts`. Remove `isDirectApkUrl` and its 3 dead assertions in `test/app-update.test.js`.
- **`mobile/screens/LibraryScreen.tsx` (`s.notice`):** Unused StyleSheet rule (superseded by `s.toastWrap` / `s.toastCard`). Delete.
- **Duplicate Bearer Token Auth:** `src/routes/admin.routes.js` (`verifyDriveSyncToken`) and `src/services/developer-notices.service.js` (`verifyDeveloperNoticeToken`) duplicate identical timing-safe Bearer verification. Extract a shared `src/utils/bearerAuth.js`.
- **Redundant Projection Spreads (`src/services/catalogue.service.js`):** Lines `247`, `260`, and `282` spread `{ ...subjectPublicProjection, category: 1 }` even though `category: 1` is already inside `subjectPublicProjection`. Pass `subjectPublicProjection` directly.
- **Idle Sweeper Timer (`src/server.js` & `src/services/aktu-nodob-provider.service.js`):** Keep `/api/result/*` routes intact to preserve `api.md`, delete the unused `defaultProvider` / `fetchResultByRollNo` export, and only start `startResultTempPdfSweeper()` in `server.js` when `resolveProviderConfig().configured` is `true`.
- **Drive Write Helpers (`src/services/gdrive.service.js`):** `ensureFolder`, `uploadOrUpdateFile`, and `listFolderChildren` have no callers in `src/` or `test/`, **but may be imported by gitignored `notes-sync/*.mjs`**. Audit `notes-sync/` imports first; keep them if used, or move them into a dedicated `src/services/gdrive-admin.service.js`.

### 2.2 Documentation, Prototype & Stale Copy Sync
- **`api.md`:** Document `subjectId` and `includeAll` on `GET /api/sources`; document `aliases` matching on `GET /api/subjects?q=`; document `searchText` and `isOneShot` behavior on `GET /api/materials?q=`.
- **`src/database/README.md`:** Update the `listSources` pipeline doc to match `_id: '$source'` + `$cond` and fix the missing closing backtick on the `branches` compound index line.
- **`mobile/README.md`:** Update `ResultsScreen.tsx` description to reflect the official OneView WebView implementation.
- **`README.md` & `.env.example`:** Remove `"Deployment and domain binding are pending"`, replace `APP_URL` with `BETTER_AUTH_URL` in the production table, and remove the dead `npm run migrate:drive` reference from `.env.example`.
- **`docs/aktu-notes-mobile-prototype-r2.html`:** Re-run `node mobile/scripts/update-prototype-tour.mjs` so `TUTORIAL_STEPS` and `pad = 10` match `mobile/services/tutorial-model.ts`.
- **Stale "3rd Year only" copy:**
  - `src/services/developer-notices.service.js` (`DEFAULT_WELCOME_NOTICE`): update `"Notes for 1st, 2nd & 4th years are coming soon."` to reflect all 4 years live.
  - `website/index.html` (`og:description`, `twitter:description`): replace `"All 3rd-year paid notes..."` with all-years free B.Tech notes/PYQs copy.
  - `website/src/components/PrivacyPage.jsx`: update `"PDF files are stored separately on the server"` to reflect Google Drive / cloud document storage.

---

## Part 3: Intensive Scalability & Architecture Replacement Plan

The items below work at today's scale (~1,269 PDFs, ~138 subjects, 1 primary branch `CSE`), **but their underlying design will cause bugs, memory pressure, or maintenance drag as the app scales.** Replace them incrementally without breaking existing contracts.

### 3.1 Replace 5x Duplicated Subject/Curriculum Tables with a Single Source of Truth

**Current Problem (Not Scalable):**
Subject codes, names, `shortName`s, `aliases`, and `branches` are duplicated across **5 separate locations**:
1. `src/data/curriculum/*.json`
2. `src/services/drive-path-parser.js` (`EXTRA_CANONICAL_SUBJECTS`, `SUBJECT_EXTRA_META`)
3. `mobile/services/syllabus-catalog.ts` (`SYLLABUS_SUBJECTS`)
4. `mobile/services/static-subjects.ts` (`STATIC_SUBJECT_SHORT_NAMES`, `EXTRA_STATIC_SUBJECTS`)
5. `mobile/services/material-labels.ts` (`NOTE_SUBJECT_SHORT_NAMES`) — plus a drifting 6th copy inside gitignored `notes-sync/`.

This duplication already caused the `BCAI051`/`BCDS*` branch leak and the `QPA` alias mismatch between `src/data/curriculum/syllabus-1st-year-2026-27.json` and `mobile/services/syllabus-catalog.ts`. Adding new branches (`ECE`, `ME`, `IT`, `CSE-DS`) will multiply this drift.

**Target Replacement Architecture:**
1. **Canonical Data Layer (`src/data/curriculum/`):**
   - Move `EXTRA_CANONICAL_SUBJECTS` and `SUBJECT_EXTRA_META` out of `drive-path-parser.js` into `src/data/curriculum/extra-subjects.json` (validated by a JSON schema test).
   - Every subject entry owns its exact `{ code, name, shortName, aliases, branches, strictBranches, semester, syllabusVersion, category }`.
2. **Deterministic Code Generator (`scripts/generate-mobile-curriculum.mjs`):**
   - Reads `src/data/curriculum/*.json` and outputs `mobile/services/generated-curriculum.ts` (typed, read-only, zero manual edits).
   - `mobile/services/syllabus-catalog.ts` and `mobile/services/static-subjects.ts` import from `generated-curriculum.ts`.
   - `mobile/services/material-labels.ts` trims `NOTE_SUBJECT_SHORT_NAMES` strictly to legacy/non-catalog string fallbacks.
3. **Unify `notes-sync/`:**
   - Update `notes-sync/sync.mjs` to read directly from `src/data/curriculum/` instead of maintaining duplicate JSONs.
   - Point `test/syllabus-naming.test.js` at `src/data/curriculum/` so CI enforces 1-to-1 parity between backend and mobile even when `notes-sync/` is absent.
4. **CI Drift Gate:** Add `npm run check:curriculum-sync` to verify `generated-curriculum.ts` is up to date with `src/data/curriculum/*.json`.

---

### 3.2 Database & Query Scalability on MongoDB Atlas M0

**Current Problems:**
1. **`getDriveSyncStatus()` (`src/services/drive-sync.service.js`):** Runs `Material.find({})` and loads every document into Node RAM just to count statuses/providers. At 5,000–10,000 PDFs, this risks RAM spikes and slow admin responses.
2. **`HANDWRITTEN_TITLE_RE` (`src/utils/catalogueQuery.js`):** Still attaches a regex `$or` branch on `noteStyle=handwritten` / `q=handwritten`, preventing a pure `IXSCAN` even though Drive sync guarantees `type: 'handwritten'`.
3. **Multi-Branch Scaling (`CSE-DS`, `CSE-AIML`, `IT`, `ECE`):** Currently, shared core CSE subjects only list `branches: ['CSE']`, so enabling a `CSE-DS` branch picker would show 0 core notes for DS students.

**Target Replacement Architecture:**
1. **Replace `getDriveSyncStatus()` with Aggregation:**
   - Use a single `Material.aggregate([{ $group: { _id: { status: '$status', storageProvider: '$storageProvider' }, count: { $sum: 1 } } }])` + `Subject.countDocuments({})`. Constant O(1) memory regardless of catalogue size.
2. **Eliminate `HANDWRITTEN_TITLE_RE` Regex `$or`:**
   - Run a one-time Atlas check confirming `0` published docs have `type: 'notes'` matching `/handwritten/i`.
   - Simplify `noteStyle=handwritten` / `q=handwritten` in `catalogueQuery.js` to pure `{ type: 'handwritten' }` so MongoDB executes a pure `IXSCAN` (matching the `isOneShot` optimization from `329b3cf`).
3. **Single-Pass `listSources` Aggregation:**
   - Keep **one** `$match` + `$group` aggregation in MongoDB, and apply scope-aware thresholds + empty-result fallback in JS over the ~33–50 grouped source buckets (zero 2x fallback queries on sparse branches).
4. **Scalable Branch Inheritance Model (Before Exposing New Branches in UI):**
   - Keep `strictBranches: true` for branch-exclusive electives (`BCDS*`, `BCAI*`, `BCAM*`).
   - For shared core subjects (1st-year common + shared CSE/IT/DS/AIML core), support branch groups in `src/data/curriculum/` (e.g., `branchGroup: 'CSE_FAMILY'` expanding to `['CSE', 'CSE-AIML', 'CSE-DS', 'IT']`) during sync so Atlas `branches` arrays stay flat and `IXSCAN`-friendly without manual copy-paste.

---

### 3.3 Render 512 MB RAM & Future Free-Tier Resilience

**Current Problems:**
1. **Cache Eviction & Concurrency in `/tmp/aktu-gdrive-cache` (`src/services/gdrive.service.js`):** Cache eviction is FIFO unless `mtime` is touched on hit; concurrent writes to the same temp path must be atomic to prevent serving truncated PDFs.
2. **In-Memory `catalogueCacheStore` (`src/services/catalogue.service.js`):** Works well on a single Render instance, but unbounded free-text `q=` queries can churn the 256-entry `Map` and evict hot `/api/subjects` and `/api/sources` keys.
3. **Full Metadata Sync Speed:** Sequential per-doc transactions hit Render's 100s HTTP proxy timeout on large re-syncs.

**Target Replacement Architecture:**
1. **Atomic True-LRU Disk Cache:**
   - Write downloaded preview PDFs to `${target}.${randomUUID()}.tmp` and `rename()` atomically into place.
   - Touch `utimes(target, now, now).catch(() => {})` on cache hit so eviction removes least-recently-used files.
   - Keep `signal: AbortSignal.timeout(60_000)` on `fetchFileBuffer` / `downloadToTempFile` while keeping `streamDrivePdf` untimed for slow mobile connections and strictly bound to `res.on('close')` (never `req.on('close')`).
2. **Cache Partitioning:**
   - Bypass `withCache` whenever `query?.q` is present (already planned/applied) so hot directory endpoints (`/api/sources`, `/api/subjects`) maintain near-100% cache hit rates.
3. **Batched `bulkWrite` Sync Engine:**
   - Batch `sameDriveBytes` metadata-only updates in chunks of `100–200` via `Material.bulkWrite` after `doc.validate()`, keeping 1,269-doc metadata re-syncs under 10 seconds.

---

### 3.4 Mobile State & Cache Architecture (`LibraryScreen.tsx`)

**Current Problem (Not Scalable):**
`LibraryScreen.tsx` manages multiple parallel caches (`sourcesBySection`, `subjectSourcesByKey`, `subjects`, `materials`) and loading flags (`sourcesLoading`, `subjectSourcesLoading`, `pullRefreshing`) inline inside one large screen component. Whenever a new browse step (`subject-sources`) or filter (`activeEducatorYear`) is added, pull-to-refresh and loading states easily fall out of sync (as seen in Bug 1.4).

**Target Replacement Architecture (Post-`v1.0.2` or Clean Refactor Pass):**
1. **Extract `useCatalogueBrowser` Hook (`mobile/hooks/useCatalogueBrowser.ts`):**
   - Centralize `activeEducatorYear`, scoped cache keys (`${section}:${year ?? 'all'}` and `${section}:${subjectId}`), `AbortController` lifecycle, and a single `refreshActiveView()` function that invalidates **all** caches relevant to the current `browseStep`.
2. **Unified `isLoading` Selector:**
   - Compute `isCurrentStepLoading` from a single `switch (browseStep)` statement instead of ad-hoc boolean combinations (`isFlowSelectionView && sourcesLoading`), making future browse steps impossible to forget.
3. **Zero UI/Behavior Change:** Keep all existing screen layouts, animations, and navigation params identical.

---

## Part 4: Phased Rollout & Verification Checklist

### Phase 1 — Pre-`v1.0.2` Bug Fixes & Test Gate (Required Before APK Build)
- [ ] Apply all 8 fixes in **Part 1** (`1.1`–`1.8`).
- [ ] Apply **Part 2.2** doc, prototype (`update-prototype-tour.mjs`), and stale "3rd Year only" copy updates.
- [ ] Run full verification:
  - `npm test` (including all newly added `test:backend` suites)
  - `cd mobile && npx tsc --noEmit --noUnusedLocals --noUnusedParameters`
  - `cd mobile && node scripts/check-hook-order.mjs`
  - `pnpm --dir website build`

### Phase 2 — Low-Risk Cleanup & Curriculum Unification
- [ ] Apply **Part 2.1** dead-code removals (`isDirectApkUrl`, `s.notice`, `bearerAuth.js`, `category: 1` spread cleanup, `startResultTempPdfSweeper` gating).
- [ ] Implement **Part 3.1** (`src/data/curriculum/extra-subjects.json` + `scripts/generate-mobile-curriculum.mjs` + `notes-sync/` unification) and verify `test/syllabus-naming.test.js` passes with zero relaxed assertions.
- [ ] Apply **Part 3.2** (`getDriveSyncStatus` `$group` aggregation + `HANDWRITTEN_TITLE_RE` removal after Atlas verification).

### Phase 3 — Merge, Tag Hygiene, Render Deploy & `v1.0.2` APK Release
- [ ] Merge `feat/gdrive-migration` -> `main` (fast-forward) and move/re-create the `v1.0.2` tag on the final verified `main` commit.
- [ ] Deploy `main` to Render (retaining `/var/data` + `UPLOAD_DIR` for rollback) and run `npm run check:render -- --runtime`.
- [ ] Smoke-test live production:
  - `GET /health`
  - `GET /api/sources?type=notes,handwritten` (global `v1.0.1` view)
  - `GET /api/sources?type=notes,handwritten&year=4` (dynamic `v1.0.2` view)
  - `GET /api/materials?q=Chemistry` & `GET /api/materials?q=Human%20Being`
  - Live Drive PDF stream + `Range: bytes=0-4`
- [ ] Build `v1.0.2` (`versionCode: 3`) via `cd mobile && eas build --platform android --profile production` (same keystore) and audit via Android CLI:
  - `aapt2 dump permissions` -> 0 occurrences of `REQUEST_INSTALL_PACKAGES` / `MODIFY_AUDIO_SETTINGS`
  - DEX string grep -> 0 occurrences of `MANAGE_UNKNOWN_APP_SOURCES` / `package-archive`
  - `apksigner verify --print-certs` -> matches `v1.0.1` cert SHA-256
- [ ] Sideload via Chrome over `v1.0.1` on a real device, verify Play Protect scan + bookmarks/offline PDFs + notification sound, then publish to GitHub Releases, update `website/src/data/siteData.js`, deploy `aktu-notes-web`, and bump `APP_LATEST_VERSION=1.0.2` on Render.

### Phase 4 — Post-Release Scalability & Disk Decommission (3–7 Days Later)
- [ ] Confirm `local === 0` in `/api/admin/drive-sync/status`, then remove `disk:`, `UPLOAD_DIR`, and `PERSISTENT_DISK_PATH` from `render.yaml` and Render Dashboard **in the same step**.
- [ ] Execute **Part 3.4** (`useCatalogueBrowser` hook extraction) on a clean post-`v1.0.2` branch.