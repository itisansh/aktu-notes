# Database: what goes where

MongoDB Atlas stores the data. Mongoose defines the fields and queries.

| File | Job |
| --- | --- |
| `database/db.js` | Open and close the Mongoose connection |
| `models/subject.model.js` | Subject schema → existing `subjects` collection |
| `models/material.model.js` | PDF metadata schema → existing `materials` collection |
| `services/catalogue.service.js` | Find subjects and published materials via indexed queries and `Material.aggregate` pipelines |
| `services/material-import.service.js` | Register PDFs already on the Render disk; create/update subject and material metadata |
| `services/material-files.service.js` | Validate PDFs and keep file access inside the configured directory |
| `services/auth.service.js` | Configure Better Auth, sharing Mongoose's connection |
| `scripts/setup-catalogue.js` | Add missing collections/indexes and warn on Atlas `$jsonSchema` enum validator drift without deleting data |

**Subject:** name, code, branches, semester, syllabus version, university and programme.

**Material:** title, subjectId, type, source, curriculum, status and creation date. Registered PDFs also have a private file path, page count, size and content hash. `subjectId` links a material to its subject. PDF bytes stay on disk, not in MongoDB.

Catalogue queries and indexes:

- `materials` compound indexes append `_id: 1` (`{ status: 1, subjectId: 1, type: 1, _id: 1 }` and `{ status: 1, branches: 1, semester: 1, syllabusVersion: 1, _id: 1 }`) so paginated `.sort({ _id: 1 })` queries stay index-backed, alongside `{ status: 1, type: 1, source: 1, semester: 1 }` for educator/source aggregations, `{ title: 'text', source: 'text' }` for search, and unique sparse `{ filePath: 1 }`.
- `listSources` runs `Material.aggregate` (`$match` -> `$group` by `{ source, semester }` with `$addToSet: '$subjectId'`) instead of loading raw material documents into Node.
- Scoped `listSubjects` (when `type` or `source` is set) runs `Material.aggregate` (`$match` via `subjectMaterialScope` -> `$group` by `$subjectId`) with bounded `$in` page lookups on `Subject` and preserves `$text` search on `Subject`.
- `paginate()` skips `countDocuments` on partial pages (`items.length < limit` on page 1 or any page with `items.length > 0`).

```js
await Subject.find({ semester: 5 }).sort({ _id: 1 }).lean();
await Material.find({ status: 'published' }).sort({ _id: 1 }).lean();
await Material.aggregate([
  { $match: { status: 'published' } },
  { $group: { _id: { source: '$source', semester: '$semester' }, materialCount: { $sum: 1 }, subjectIds: { $addToSet: '$subjectId' } } }
]);
```

Schemas reject invalid semesters, material types, missing required fields and unknown fields. Mongoose's `lean()` returns plain data for API responses. File paths are excluded from normal queries.

Better Auth manages login accounts, password hashes, sessions and verification/reset records in its own collections (`user`, `account`, `session`, etc.). Its official MongoDB adapter uses the client opened by Mongoose; the app's subject and material queries use Mongoose models.

Existing records, collection names and Atlas validators are preserved. `npm run setup:catalogue` creates missing collections/indexes and inspects `listCollections` options to warn if an Atlas `$jsonSchema` validator is missing Mongoose enum values (for example `syllabus`) without dropping or altering data. No new cluster or data import is needed. `npm run check:models` and `npm run check:auth` use separate test databases and remove their synthetic accounts/records afterwards.
