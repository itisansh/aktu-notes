import { connectDatabase } from '../database/db.js';
import { SUBJECT_COLLECTION, subjectSchema, subjectIndexes } from '../models/subject.model.js';
import { MATERIAL_COLLECTION, materialSchema, materialIndexes } from '../models/material.model.js';

const collections = [
  { name: SUBJECT_COLLECTION, schema: subjectSchema, indexes: subjectIndexes },
  { name: MATERIAL_COLLECTION, schema: materialSchema, indexes: materialIndexes }
];

// Explicit setup only: never silently rewrite validators on existing collections.
const { client, db } = await connectDatabase();
try {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
  for (const { name, schema, indexes } of collections) {
    if (!existing.has(name)) {
      await db.createCollection(name, { validator: { $jsonSchema: schema }, validationLevel: 'strict', validationAction: 'error' });
      console.log(`Created ${name} collection with validation.`);
    } else {
      const info = await db.listCollections({ name }).next();
      if (JSON.stringify(info.options?.validator?.$jsonSchema) !== JSON.stringify(schema)) {
        throw new Error(`Existing ${name} schema differs; review before migration.`);
      }
      console.log(`${name} validation already configured.`);
    }
    for (const { key, options } of indexes) {
      await db.collection(name).createIndex(key, options ?? {});
    }
  }
  console.log('Catalogue indexes ready. No study material inserted.');
} finally {
  await client.close();
}
