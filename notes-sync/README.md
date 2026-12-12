# PDF Sync Tool (`notes-sync`)

This folder is **Git-ignored**. Your actual PDFs live in **Windows** at:
`C:\Users\anshd\Documents\aktu-notes-library` (`/mnt/c/Users/anshd/Documents/aktu-notes-library` in WSL).

## 1. Create / Update the Windows Folder Structure
From the project root in WSL:
```sh
node notes-sync/commands.mjs init
```
`init` reads `syllabus-*-year-*.json` and `subjects.json` and creates canonical `<Subject Name> (<CODE>)` folders for **all 4 years (Semesters 1–8)** safely without altering any existing folders or PDFs:
```text
aktu-notes-library/
├── Notes/
│   ├── Multi Atoms/        (1st–4th Year / Sem 1–7 / Subject (CODE) / Unit 1..5, All Units, One Shot)
│   ├── Core Concepts/      (1st–4th Year / Sem 1–7 / Subject (CODE) / Unit 1..5, All Units, One Shot)
│   └── Bitwise Learning/   (1st–4th Year / Sem 1–7 / Subject (CODE) / Unit 1..5, All Units, One Shot)
├── Handwritten/
│   ├── Multi Atoms/        (1st–4th Year / Sem 1–7 / Subject (CODE) / Unit 1..5, All Units, One Shot)
│   ├── Core Concepts/      (1st–4th Year / Sem 1–7 / Subject (CODE) / Unit 1..5, All Units, One Shot)
│   └── Bitwise Learning/   (1st–4th Year / Sem 1–7 / Subject (CODE) / Unit 1..5, All Units, One Shot)
├── One Shot/               (Optional top-level folder, synced as `notes` with "One Shot" title tag)
├── PYQs/
│   └── 1st–4th Year/       (Sem 1–7 / Subject (CODE))
└── Syllabus/
    ├── 1st Year/           (2026-27)
    ├── 2nd Year/           (2023-24)
    ├── 3rd Year/           (2024-25)
    └── 4th Year/           (2025-26)
```

## 2. Commands (Run `node notes-sync/commands.mjs` for full help)
* **Compress/optimize all local PDFs via Ghostscript (`gs`) without losing quality (`--oversized-only` for >25 MiB only):**
  ```sh
  node notes-sync/commands.mjs compress --dry-run
  node notes-sync/commands.mjs compress
  ```
* **Preview & validate without uploading:**
  ```sh
  node notes-sync/commands.mjs preview
  ```
* **Run preflight + SSH connectivity check:**
  ```sh
  node notes-sync/commands.mjs doctor
  ```
* **Upload new/edited PDFs & update MongoDB (never deletes from Render):**
  ```sh
  node notes-sync/commands.mjs upload
  ```
* **Archive & delete locally removed PDFs from Render (explicit only):**
  ```sh
  node notes-sync/commands.mjs prune-preview
  node notes-sync/commands.mjs prune
  ```
