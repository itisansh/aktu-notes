import { labelSchema, curriculumProperties } from './curriculum.schema.js';

export const MATERIAL_COLLECTION = 'materials';

export const materialPublicProjection = {
  title: 1,
  subjectId: 1,
  type: 1,
  branches: 1,
  semester: 1,
  syllabusVersion: 1,
  source: 1,
  unit: 1,
  examSession: 1,
  createdAt: 1
};

export const materialSchema = {
  bsonType: 'object',
  required: ['title', 'subjectId', 'type', 'status', 'source', 'branches', 'semester', 'syllabusVersion', 'createdAt'],
  properties: {
    title: labelSchema,
    subjectId: { bsonType: 'objectId' },
    type: { enum: ['notes', 'handwritten', 'pyq'] },
    status: { enum: ['draft', 'published', 'archived'] },
    source: labelSchema,
    ...curriculumProperties,
    createdAt: { bsonType: 'date' },
    filePath: labelSchema,
    unit: labelSchema,
    examSession: labelSchema
  }
};

export const materialIndexes = [
  { key: { status: 1, subjectId: 1, type: 1 } },
  { key: { status: 1, branches: 1, semester: 1, syllabusVersion: 1 } },
  { key: { title: 'text', source: 'text' } }
];
