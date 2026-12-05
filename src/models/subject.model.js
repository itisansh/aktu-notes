import { labelSchema, curriculumProperties } from './curriculum.schema.js';

export const SUBJECT_COLLECTION = 'subjects';

export const subjectPublicProjection = {
  name: 1,
  code: 1,
  branches: 1,
  semester: 1,
  syllabusVersion: 1,
  university: 1,
  programme: 1
};

export const subjectSchema = {
  bsonType: 'object',
  required: ['name', 'code', 'university', 'programme', 'branches', 'semester', 'syllabusVersion'],
  properties: {
    name: labelSchema,
    code: labelSchema,
    university: { enum: ['AKTU'] },
    programme: { enum: ['B.Tech'] },
    ...curriculumProperties
  }
};

export const subjectIndexes = [
  { key: { university: 1, programme: 1, code: 1, syllabusVersion: 1, semester: 1 }, options: { unique: true } },
  { key: { branches: 1, semester: 1, syllabusVersion: 1 } },
  { key: { name: 'text', code: 'text' } }
];
