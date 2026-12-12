# AKTU Notes PDF Sync Reference (`notes-sync`)

Module reference for the local-to-Render PDF sync tool in `notes-sync/` ([sync.mjs](sync.mjs), [compress.mjs](compress.mjs), [commands.mjs](commands.mjs)).

- **Git Status:** Entire `notes-sync/` directory is **Git-ignored** (`.gitignore`).
- **Local Library Path (Windows / WSL):** `C:\Users\anshd\Documents\aktu-notes-library` (`/mnt/c/Users/anshd/Documents/aktu-notes-library`)
- **Remote Render Target:** Configured in [config.json](config.json) (`sshTarget` → `/var/data/notes` and `/var/data/materials.json`)
- **Run From:** Repository root (`/home/itisansh/projects/aktu-notes`)

---

## Module Files

| File / Folder | Purpose |
| --- | --- |
| `commands.mjs` | Shortcut CLI launcher (`init`, `compress`, `preview`, `doctor`, `upload`, `full`, `prune-preview`, `prune`, `help`) that forwards flags to `sync.mjs` or `compress.mjs`. |
| `compress.mjs` | Optimizes all local PDFs in-place via Ghostscript (`gs`) using a quality-preserving ladder (`300` DPI for <=25 MiB, stepping down `200` → `150` → `120` → `96` → `72` DPI only for >25 MiB) and `pdf-lib` page-count validation. |
| `sync.mjs` | Walks local PDFs, validates PDFs (`pdf-lib`), builds manifest entries, computes SHA-256 diff against `.sync-state.json`, streams changed PDFs over `tar` + `ssh`, and runs `npm run import:materials` remotely. |
| `config.json` | SSH target, local/remote paths, allowed `educators` (`Multi Atoms`, `Core Concepts`, `Bitwise Learning`), and default metadata (`defaultStatus`, `defaultBranches`, `defaultSyllabusVersion`). |
| `syllabus-*-year-*.json` | Canonical 1st–4th year AKTU B.Tech CSE curriculum files (`1st Year 2026-27`, `2nd Year 2023-24`, `3rd Year 2024-25`, `4th Year 2025-26`) using a unified schema (`university`, `programme`, `year`, `syllabusVersion`, `scheme`, `stream`, `branches: ["CSE"]`, `sourceFile`, and `semesters`). |
| `subjects.json` | Optional custom subject overrides/additions (`{}` by default) merged on top of the `syllabus-*.json` catalogs. |
| `manifest/materials.json` | Auto-generated full manifest of all local PDFs (written on every scan, including `--dry-run`). |
| `.sync-state.json` | Tracks `lastSyncedAt` and per-file `contentHash`, `signature`, and `entry` from the last completed sync. |

---

## Commands

Run either the short alias via `commands.mjs` or pass flags directly to `sync.mjs`.

| Alias | Shortcut | Direct Command | Behavior |
| --- | --- | --- | --- |
| `help` | `node notes-sync/commands.mjs` | `node notes-sync/commands.mjs --help` | Prints all available sync aliases and descriptions. |
| `init` | `node notes-sync/commands.mjs init` | `node notes-sync/sync.mjs --init-folders` | Creates/updates the full 4-year syllabus folder tree inside `localNotesDir` from `syllabus-*.json` + `subjects.json`. Safe to re-run (`recursive: true`). |
| `compress` | `node notes-sync/commands.mjs compress` | `node notes-sync/compress.mjs` | Optimizes all local PDFs via Ghostscript (`gs`) at `300 DPI` (and steps down only when `> 25 MiB`), verifies page count & PDF integrity before replacing, and supports `--dry-run`, `--oversized-only`, `--max-mb=<n>`, and `--dir=<path>`. |
| `preview` | `node notes-sync/commands.mjs preview` | `node notes-sync/sync.mjs --dry-run` | Scans & validates every local PDF (reporting all errors at once), writes `manifest/materials.json`, and prints `ADD` / `UPDATE` / `KEEP ON RENDER` changes without touching Render or MongoDB. |
| `doctor` | `node notes-sync/commands.mjs doctor` | `node notes-sync/sync.mjs --doctor` | Runs full local PDF + syllabus JSON validation and tests non-interactive SSH connectivity (`BatchMode=yes`) to Render. |
| `upload` | `node notes-sync/commands.mjs upload` | `node notes-sync/sync.mjs` | Streams new/changed PDFs in <=40 MB tar batches to Render disk (`/var/data/notes`), imports <=750 KB manifest batches via `import:materials`, and updates `.sync-state.json`. **Never deletes remote files when removed locally.** |
| `full` | `node notes-sync/commands.mjs full` | `node notes-sync/sync.mjs --full` | Forces re-upload and re-import of **every** local PDF to Render disk and MongoDB, ignoring cached signatures. |
| `prune-preview` | `node notes-sync/commands.mjs prune-preview` | `node notes-sync/sync.mjs --prune --dry-run` | Previews which locally deleted PDFs would be marked `archived` in MongoDB and deleted from Render disk without making changes. |
| `prune` | `node notes-sync/commands.mjs prune` | `node notes-sync/sync.mjs --prune` | Syncs additions/updates **and** marks locally deleted PDFs as `status: "archived"` in MongoDB, deletes those files from Render `/var/data/notes`, and drops them from `.sync-state.json`. |

### Extra Flags
- `--dir=/path/to/library`: Overrides `localNotesDir` from `config.json` for a single run (usable with any command above, e.g. `node notes-sync/commands.mjs preview --dir=/tmp/test-notes`).
- `--oversized-only` (`compress` only): Only compresses PDFs exceeding `--max-mb` (default `25` MiB). Without this flag, `compress` optimizes all PDFs at `300 DPI` (`/printer` + `-dColorConversionStrategy=/LeaveColorUnchanged`) so quality is preserved while shrinking bloated PDFs.

### Local Compression Tool Choice
- **Ghostscript (`gs`, used by `compress.mjs`)**: Best free local CLI tool for real-world student notes/scanned PDFs because it deduplicates embedded images, compresses/subsets fonts, uses PDF 1.5 object streams, and allows an adaptive DPI ladder (`300 DPI` for normal PDFs; stepping down to `200`/`150`/`120`/`96`/`72 DPI` only when needed to fit `<= 25 MiB`).
- **Purely lossless alternatives (`qpdf` / `mutool clean -ggg -z`)**: Best only when you want zero image resampling on every file, though they cannot shrink image-heavy scanned PDFs (`> 25 MiB`) below the upload cap. `compress.mjs` keeps originals untouched whenever `300 DPI` does not produce a strictly smaller, same-page-count valid PDF.

---

## Folder Layout & Auto-Metadata Mapping

Place PDFs under `localNotesDir` using one of the four supported section layouts:

| Section Root | Material `type` | Expected Folder Path |
| --- | --- | --- |
| `Notes/` | `notes` | `Notes/<Educator>/<Year>/<Sem N>/<Subject (CODE)>/<Unit 1..5 \| All Units \| One Shot>/<file>.pdf` |
| `Handwritten/` | `handwritten` | `Handwritten/<Educator>/<Year>/<Sem N>/<Subject (CODE)>/<Unit 1..5 \| All Units \| One Shot>/<file>.pdf` |
| `One Shot/` | `notes` | `One Shot/<Educator>/<Year>/<Sem N>/<Subject (CODE)>/<file>.pdf` *(automatically tagged `"One Shot"` in title)* |
| `PYQs/` | `pyq` | `PYQs/<Year>/<Sem N>/<Subject (CODE)>/<file>.pdf` |
| `Syllabus/` | `syllabus` | `Syllabus/<Year>/<file>.pdf` *(or subject-scoped under `<Year>/<Sem N>/<Subject (CODE)>/`)* |

### How Fields Are Derived
- **Educator / `source`:** Derived directly from the `<Educator>` subfolder under `Notes/`, `Handwritten/`, and `One Shot/` and validated against `config.educators` (`Multi Atoms`, `Core Concepts`, `Bitwise Learning`). Files placed in `Notes/`, `Handwritten/`, or `One Shot/` without one of those educator folders are rejected unless explicitly overridden via `_meta.json`. `PYQs/` and `Syllabus/` default `source` to `"AKTU"`.
- **Year & Semester:** `<Year>` matches `1st Year`–`4th Year` or `Year 1`–`Year 4`; `<Sem N>` matches `Sem 1`–`Sem 8` (validated to match the year: Year `y` allows only Sem `2y-1` or `2y`).
- **Subject:** Matched from folder name `"Subject Name (CODE)"`, short alias (`MLT`), Windows-sanitized name (`Internship Assessment - Mini Project (BCC351)`), or hyphen/underscore-normalized code (`BCS-055` / `BCS_055`) across the `syllabus-*.json` catalogs and optional [subjects.json](subjects.json) overrides (always preferring the canonical `code` when matched). Year-level `Syllabus/<Year>/<file>.pdf` maps automatically to `code: "SYLLABUS-Y<year>"`, semester `2*year - 1`, and the `syllabusVersion`/`branches` from the matching `syllabus-*.json`.
- **Unit (`notes` / `handwritten`):** Extracted from filenames containing `unit-1`, `Unit 2`, `u3`, or `One Shot` / `All Units` folders (`ALL`).
- **Exam Session (`pyq` / `syllabus`):** Extracted from `20XX-XX` or `20XX-XXXX` patterns (e.g. `2023-24`).
- **Title:** Cleanly formatted from canonical subject name + unit/session/filename (stripping trailing `-v2` / `_v1` version suffixes), max 200 characters. Generic unit filenames (`unit-1.pdf`, `unit-1-notes.pdf`, `unit_1_handwritten.pdf`, `notes.pdf`) are automatically enriched with the syllabus unit title when defined in `syllabus-*.json`. PDFs inside `One Shot/` folders always preserve `"One Shot"` in the title so explicit `"one-shot"` searches match them cleanly.

---

## Configuration & Per-Folder Overrides

### `config.json`
```json
{
  "sshTarget": "srv-...@ssh.singapore.render.com",
  "localNotesDir": "/mnt/c/Users/anshd/Documents/aktu-notes-library",
  "remoteAppDir": "~/project/src",
  "remoteNotesDir": "/var/data/notes",
  "remoteManifestPath": "/var/data/materials.json",
  "defaultStatus": "published",
  "educators": ["Multi Atoms", "Core Concepts", "Bitwise Learning"],
  "defaultBranches": ["CSE"],
  "defaultSyllabusVersion": "2024-25"
}
```

### Optional `_meta.json`
Drop a `_meta.json` inside any folder to override metadata for that subtree or specific files (nested folders inherit parent `_meta.json` values):

```json
{
  "source": "Department Notes",
  "status": "draft",
  "branches": ["CSE", "IT"],
  "syllabusVersion": "2024-25",
  "overrides": {
    "unit-1.pdf": {
      "title": "DBMS Unit 1 — ER Model",
      "unit": "1",
      "status": "published"
    }
  }
}
```

---

## Validation & Sync Pipeline

1. **Local PDF Inspection (`inspectPdf`)**
   - Relative POSIX path length `<= 200` characters, no `\`, `..`, or newlines.
   - File size between `1 byte` and `25 MB` (`26,214,400` bytes).
   - Starts with `%PDF-`, parses cleanly via `pdf-lib`, is **unencrypted**, and has `1–2000` pages.
   - Computes SHA-256 `contentHash` + entry signature (`sha256({ entry, contentHash })`).

2. **Change Classification**
   - `[ADD]` — New file not in `.sync-state.json` (or `--full`).
   - `[UPDATE]` — Existing file whose metadata or `contentHash` changed (only streams PDF bytes if `contentHash` changed or `--full` is set).
   - `[KEEP ON RENDER]` — Present in `.sync-state.json` but missing locally; preserved on Render and in `.sync-state.json` unless `--prune` is passed.
   - `[ARCHIVE+DELETE]` (`--prune` only) — Missing locally; imported with `status: "archived"` and removed via `rm -f` from `/var/data/notes`.

3. **Remote Execution (on Render)**
   - Streams changed PDFs in chunked batches (`<= 40 MB` / `<= 100` files) using `tar --null -T - -czf -` piped to `ssh -o UpdateHostKeys=no <sshTarget> "{ mkdir -p /var/data/notes && tar -xzf - -C /var/data/notes; } 2>&1"`.
   - Uploads each delta manifest batch (`<= 400` entries and `<= 750 KB` JSON to stay safely under `import-materials.js`'s 1 MB limit) to `remoteManifestPath` (`/var/data/materials.json`), runs `npm run import:materials -- /var/data/materials.json --dry-run`, and runs `npm run import:materials -- /var/data/materials.json` inside `remoteAppDir` (`~/project/src`) in a single SSH session (`{ ...; } 2>&1`).
   - Writes updated `.sync-state.json` only after remote import (and optional prune) succeeds.

---

## Common Errors

| Error | Cause & Fix |
| --- | --- |
| `Local notes folder not found` | Run `node notes-sync/commands.mjs init` first, or verify `localNotesDir` in `config.json`. |
| `Cannot determine subject code for "..."` | Rename the subject folder to `"Subject Name (BCS501)"` or add an override entry in `subjects.json`. |
| `Semester X does not belong to Year Y` | Move the folder under the matching year (`Year 1` → Sem 1–2, `Year 2` → Sem 3–4, `Year 3` → Sem 5–6, `Year 4` → Sem 7–8). |
| `PDF must be valid, unencrypted, and 1–2000 pages` | File is corrupted, password-protected, or exceeds 2000 pages. |
| `SSH upload failed` | Check your Render SSH key in Render Account Settings and confirm `sshTarget` in `config.json`. |
