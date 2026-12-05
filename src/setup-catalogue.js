import { connectDatabase } from './db.js';

const label = { bsonType: 'string', minLength: 1, maxLength: 200 };
const common = {
  branches: { bsonType: 'array', minItems: 1, uniqueItems: true, items: { bsonType: 'string', pattern: '^[A-Z0-9 &-]+$' } },
  semester: { bsonType: ['int', 'long', 'double'], minimum: 1, maximum: 8, multipleOf: 1 },
  syllabusVersion: label
};
export const schemas = {
  subjects: { bsonType: 'object', required: ['name', 'code', 'university', 'programme', 'branches', 'semester', 'syllabusVersion'], properties: {
    name: label, code: label, university: { enum: ['AKTU'] }, programme: { enum: ['B.Tech'] }, ...common
  } },
  materials: { bsonType: 'object', required: ['title', 'subjectId', 'type', 'status', 'source', 'branches', 'semester', 'syllabusVersion', 'createdAt'], properties: {
    title: label, subjectId: { bsonType: 'objectId' }, type: { enum: ['notes', 'handwritten', 'pyq'] },
    status: { enum: ['draft', 'published', 'archived'] }, source: label, ...common,
    createdAt: { bsonType: 'date' }, filePath: label, unit: label, examSession: label
  } }
};

// Explicit setup only: never silently rewrite validators on existing collections.
const { client, db } = await connectDatabase();
try {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
  for (const [name, schema] of Object.entries(schemas)) {
    if (!existing.has(name)) {
      await db.createCollection(name, { validator: { $jsonSchema: schema }, validationLevel: 'strict', validationAction: 'error' });
      console.log(`Created ${name} collection with validation.`);
    } else {
      const info = await db.listCollections({ name }).next();
      if (JSON.stringify(info.options?.validator?.$jsonSchema) !== JSON.stringify(schema)) throw new Error(`Existing ${name} schema differs; review before migration.`);
      console.log(`${name} validation already configured.`);
    }
  }
  await db.collection('subjects').createIndex({ university: 1, programme: 1, code: 1, syllabusVersion: 1, semester: 1 }, { unique: true });
  await db.collection('subjects').createIndex({ branches: 1, semester: 1, syllabusVersion: 1 });
  await db.collection('subjects').createIndex({ name: 'text', code: 'text' });
  await db.collection('materials').createIndex({ status: 1, subjectId: 1, type: 1 });
  await db.collection('materials').createIndex({ status: 1, branches: 1, semester: 1, syllabusVersion: 1 });
  await db.collection('materials').createIndex({ title: 'text', source: 'text' });
  console.log('Catalogue indexes ready. No study material inserted.');
} finally { await client.close(); }
