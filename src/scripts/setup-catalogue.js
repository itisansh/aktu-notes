import { connectDatabase } from '../database/db.js';
import { getSubjectModel } from '../models/subject.model.js';
import { getMaterialModel } from '../models/material.model.js';

const { connection } = await connectDatabase();
try {
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);
  // Add missing collections/indexes only. Existing records and database validators stay intact.
  await Subject.createCollection();
  await Material.createCollection();
  await Subject.createIndexes();
  await Material.createIndexes();
  console.log('Mongoose collections and indexes ready. Existing records were not changed.');
} finally {
  await connection.close();
}
