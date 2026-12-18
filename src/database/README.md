# Database: what goes where

MongoDB Atlas stores the data. Mongoose defines the fields and queries.

| File | Job |
| --- | --- |
| `database/db.js` | Open and close the Mongoose connection |
| `models/subject.model.js` | Subject schema → existing `subjects` collection |
| `models/material.model.js` | PDF metadata schema → existing `materials` collection |
| `services/catalogue.service.js` | Find subjects, labs and published materials via indexed queries and `Material.aggregate` pipelines |
| `services/gdrive.service.js` | Google Drive API client (service account or OAuth2) for tree scans and Range-capable PDF streaming |
| `services/drive-sync.service.js` | Sync Drive PDF folders/metadata into MongoDB with `bulkWrite` batching and dry-run/prune modes |
| `services/drive-path-parser.js` | Parse Drive folder paths and resolve curriculum subjects from `src/data/curriculum/` |
| `services/storage-startup.service.js` | Choose `STORAGE_MODE` (`gdrive` vs `local`) and verify Render persistent disk mounts at startup |
| `services/material-import.service.js` | Legacy local-disk importer: register PDFs already on disk and create/update subject/material metadata |
| `services/material-files.service.js` | Shared PDF validation, SHA-256 hashing, page bounds (≤ 25 MiB, ≤ 2000 pages) and safe path resolution |
| `services/announcements.service.js` | Sync and read cached AKTU circulars in `announcementFeed` |
| `services/developer-notices.service.js` | Store and serve developer notification bell items |
| `services/auth.service.js` | Configure Better Auth, sharing Mongoose's connection |
| `scripts/setup-catalogue.js` | Create missing collections/indexes, reconcile changed indexes, and merge Atlas `$jsonSchema` validators without rewriting documents |

**Subject:** name, code, optional `shortName`, `category`, `aliases`, branches, semester, syllabus version, university and programme.

**Material:** title, subjectId, type (`notes`, `handwritten`, `pyq`, `syllabus`), source, curriculum, status (`draft`, `published`, `archived`), `storageProvider` (`local` or `gdrive`), `isOneShot`, optional `unit`, `examSession`, `paperCode`, `examParity`, and creation date. Registered PDFs also store private fields (`filePath` for local disk, or `driveFileId`, `drivePath`, `driveMd5Checksum`, `driveModifiedTime` for Google Drive), `searchText`, page count, size and SHA-256 `contentHash`. `subjectId` links a material to its subject. PDF bytes stay on Google Drive or disk, never in MongoDB.

Catalogue queries and indexes:

- `subjects` indexes: unique `{ university: 1, programme: 1, code: 1, syllabusVersion: 1, semester: 1 }`, `{ programme: 1, branches: 1, semester: 1 }`, `{ branches: 1, semester: 1, syllabusVersion: 1 }`, and text index `{ name: 'text', code: 'text', aliases: 'text' }`.
- `materials` indexes: `{ status: 1, subjectId: 1, type: 1, unit: 1 }`, `{ status: 1, type: 1, source: 1, subjectId: 1 }`, `{ status: 1, subjectId: 1, type: 1, examSession: -1 }`, `{ status: 1, type: 1, isOneShot: 1, _id: -1 }`, `{ status: 1, branches: 1, semester: 1, syllabusVersion: 1, _id: 1 }`, `{ contentHash: 1, status: 1 }`, weighted text index `{ title: 'text', source: 'text', searchText: 'text' }` (`10 / 5 / 3`), and partial unique string indexes on `{ filePath: 1 }` and `{ driveFileId: 1 }`.
- `listSources` runs a single-pass `Material.aggregate` (`$match` -> `$group` by `_id: '$source'` with `$cond` per-year `y1`–`y4` material/subject buckets using `$$REMOVE` -> `$project` -> `$sort`) and applies scope-aware eligibility thresholds in JS instead of loading raw material documents into Node.
- Scoped `listSubjects` (when `type` or `source` is set) runs `Material.aggregate` (`$match` via `subjectMaterialScope` -> `$group` by `$subjectId`) with bounded `$in` page lookups on `Subject` and preserves `$text` search on `Subject`.
- `paginate()` skips `countDocuments` on partial pages (`items.length < limit` on page 1 or any page with `items.length > 0`).

```js
await Subject.find({ semester: 5 }).sort({ _id: 1 }).lean();
await Material.find({ status: 'published' }).sort({ _id: 1 }).lean();
await Material.aggregate([
  { $match: { status: 'published', source: { $ne: 'AKTU Lab' } } },
  {
    $group: {
      _id: '$source',
      materialCount: { $sum: 1 },
      subjectIds: { $addToSet: '$subjectId' },
      y1Materials: { $sum: { $cond: [{ $in: ['$semester', [1, 2]] }, 1, 0] } },
      y1Subjects: { $addToSet: { $cond: [{ $in: ['$semester', [1, 2]] }, '$subjectId', '$$REMOVE'] } }
      // ... y2–y4 buckets computed identically in the same pass
    }
  }
]);
```

Schemas reject invalid semesters, material types, missing required fields and unknown fields. Mongoose's `lean()` returns plain data for API responses. File paths are excluded from normal queries.

Better Auth manages login accounts, password hashes, sessions and verification/reset records in its own collections (`user`, `account`, `session`, etc.). Its official MongoDB adapter uses the client opened by Mongoose; the app's subject and material queries use Mongoose models.

Existing records and collection names are preserved. `npm run setup:catalogue` creates missing collections/indexes, drops and recreates superseded index specs via `reconcileCollectionIndexes`, and merges missing catalogue fields/enums into existing Atlas `$jsonSchema` validators via `collMod` (preserving sibling validator rules and legacy enum values, and skipping `collMod` when unchanged). `npm run check:models` and `npm run check:auth` use separate test databases and remove their synthetic accounts/records afterwards.
