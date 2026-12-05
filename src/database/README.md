# Database: what goes where

MongoDB Atlas stores the data. Mongoose defines the fields and queries.

| File | Job |
| --- | --- |
| `database/db.js` | Open and close the Mongoose connection |
| `models/subject.model.js` | Subject schema → existing `subjects` collection |
| `models/material.model.js` | PDF metadata schema → existing `materials` collection |
| `services/catalogue.service.js` | Find subjects and published materials |
| `services/material-import.service.js` | Register PDFs already on the Render disk; create/update subject and material metadata |
| `services/material-files.service.js` | Validate PDFs and keep file access inside the configured directory |
| `services/auth.service.js` | Configure Better Auth, sharing Mongoose's connection |
| `scripts/setup-catalogue.js` | Add missing collections/indexes without deleting data |

**Subject:** name, code, branches, semester, syllabus version, university and programme.

**Material:** title, subjectId, type, source, curriculum, status and creation date. Registered PDFs also have a private file path, page count, size and content hash. `subjectId` links a material to its subject. PDF bytes stay on disk, not in MongoDB.

Queries now read like this:

```js
await Subject.find({ semester: 5 }).lean();
await Material.find({ status: 'published' }).lean();
await Material.findById(id).populate('subjectId').lean();
```

Schemas reject invalid semesters, material types, missing required fields and unknown fields. Mongoose's `lean()` returns plain data for API responses. File paths are excluded from normal queries.

Better Auth manages login accounts, password hashes, sessions and verification/reset records in its own collections (`user`, `account`, `session`, etc.). Its official MongoDB adapter uses the client opened by Mongoose; the app's subject and material queries use Mongoose models.

Existing records, collection names and Atlas validators are preserved. No new cluster or data import is needed. `npm run check:models` and `npm run check:auth` use separate test databases and remove their synthetic accounts/records afterwards.
