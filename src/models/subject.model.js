import mongoose, { Schema } from 'mongoose';
import { labelField, curriculumProperties, modelOptions } from './curriculum.schema.js';

export const SUBJECT_COLLECTION = 'subjects';

export const subjectPublicProjection = {
  name: 1,
  code: 1,
  category: 1,
  branches: 1,
  semester: 1,
  syllabusVersion: 1,
  university: 1,
  programme: 1
};

export const subjectSchema = new Schema({
  name: labelField,
  code: { ...labelField, uppercase: true },
  university: { ...labelField, default: 'AKTU' },
  programme: { ...labelField, default: 'B.Tech' },
  category: { type: String, required: false, trim: true, maxlength: 120 },
  aliases: { type: [String], required: false, default: undefined },
  ...curriculumProperties
}, { ...modelOptions, collection: SUBJECT_COLLECTION });

subjectSchema.index({ university: 1, programme: 1, code: 1, syllabusVersion: 1, semester: 1 }, { unique: true });
subjectSchema.index({ programme: 1, branches: 1, semester: 1 });
subjectSchema.index({ branches: 1, semester: 1, syllabusVersion: 1 });
subjectSchema.index({ name: 'text', code: 'text', aliases: 'text' });

export const Subject = mongoose.models.Subject || mongoose.model('Subject', subjectSchema, SUBJECT_COLLECTION);

export function getSubjectModel(connection = mongoose.connection) {
  if (!connection || connection === mongoose.connection) return Subject;
  return connection.models.Subject || connection.model('Subject', subjectSchema, SUBJECT_COLLECTION);
}
