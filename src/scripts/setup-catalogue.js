import { connectDatabase } from '../database/db.js';
import { Subject } from '../models/subject.model.js';
import { Material } from '../models/material.model.js';

const { connection } = await connectDatabase();
try {
  // Add missing collections/indexes only. Existing records and database validators stay intact.
  await Subject.createCollection();
  await Material.createCollection();
  await Subject.createIndexes();
  await Material.createIndexes();
  console.log('Mongoose collections and indexes ready. Existing records were not changed.');
} finally {
  await connection.close();
}
