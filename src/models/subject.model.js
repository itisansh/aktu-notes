import { Schema } from 'mongoose';
import { labelField, curriculumProperties, modelOptions } from './curriculum.schema.js';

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

export const subjectSchema = new Schema({
  name: labelField,
  code: { ...labelField, uppercase: true },
  university: { type: String, enum: ['AKTU'], default: 'AKTU', required: true },
  programme: { type: String, enum: ['B.Tech'], default: 'B.Tech', required: true },
  ...curriculumProperties
}, { ...modelOptions, collection: SUBJECT_COLLECTION });

subjectSchema.index({ university: 1, programme: 1, code: 1, syllabusVersion: 1, semester: 1 }, { unique: true });
subjectSchema.index({ branches: 1, semester: 1, syllabusVersion: 1 });
subjectSchema.index({ name: 'text', code: 'text' });

export function getSubjectModel(connection) {
  return connection.models.Subject || connection.model('Subject', subjectSchema);
}
