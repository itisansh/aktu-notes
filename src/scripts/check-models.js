import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { connectDatabase } from '../database/db.js';
import { getSubjectModel } from '../models/subject.model.js';
import { getMaterialModel } from '../models/material.model.js';

const { connection } = await connectDatabase();
const testConnection = connection.useDb(`${connection.name}_mongoose_test`, { useCache: true });
const Subject = getSubjectModel(testConnection);
const Material = getMaterialModel(testConnection);
let subject;
let material;
try {
  subject = await Subject.create({
    name: 'Mongoose integration check', code: `CHECK-${randomUUID()}`,
    branches: ['CSE'], semester: 1, syllabusVersion: 'test-only'
  });
  material = await Material.create({
    title: 'Synthetic draft for model checks', subjectId: subject._id,
    type: 'notes', source: 'Automated test', branches: subject.branches,
    semester: subject.semester, syllabusVersion: subject.syllabusVersion,
    filePath: `${randomUUID()}.pdf`, pageCount: 1, size: 100
  });
  assert.equal(material.status, 'draft');
  assert.equal((await Subject.findById(subject._id).lean()).code, subject.code);
  assert.equal((await Material.findById(material._id).lean()).filePath, undefined);
  assert.ok((await Material.findById(material._id).select('+filePath').lean()).filePath);
  const populated = await Material.findById(material._id).populate('subjectId').lean();
  assert.equal(populated.subjectId.code, subject.code);
  await assert.rejects(Material.findByIdAndUpdate(material._id, { status: 'invalid' }, { runValidators: true }), /validation/i);
  await assert.rejects(Subject.create({ name: 'Invalid subject', code: 'INVALID', branches: ['CSE'], semester: 9, syllabusVersion: 'test-only' }), /validation/i);
  console.log('PASS: real Mongoose create/find/populate, private file selection, defaults and validation. Only synthetic test records were used.');
} finally {
  try {
    if (material) await Material.deleteOne({ _id: material._id });
    if (subject) await Subject.deleteOne({ _id: subject._id });
  } finally { await connection.close(); }
}
