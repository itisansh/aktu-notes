import mongoose, { Schema } from 'mongoose';
import { labelField, curriculumProperties, modelOptions } from './curriculum.schema.js';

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
  createdAt: 1,
  size: 1,
  pageCount: 1,
  contentHash: 1
};

export const materialSchema = new Schema({
  title: labelField,
  subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
  type: { type: String, enum: ['notes', 'handwritten', 'pyq', 'syllabus'], required: true },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft', required: true },
  source: labelField,
  ...curriculumProperties,
  createdAt: { type: Date, default: Date.now, required: true },
  filePath: { ...labelField, required: false, select: false },
  unit: { ...labelField, required: false },
  examSession: { ...labelField, required: false },
  size: { type: Number, min: 1, max: 25 * 1024 * 1024, validate: Number.isInteger },
  pageCount: { type: Number, min: 1, max: 2000, validate: Number.isInteger },
  uploadedBy: { type: String, select: false },
  contentHash: { type: String, match: /^[a-f\d]{64}$/ }
}, { ...modelOptions, collection: MATERIAL_COLLECTION });

materialSchema.index({ status: 1, subjectId: 1, type: 1, _id: 1 });
materialSchema.index({ status: 1, type: 1, source: 1, semester: 1 });
materialSchema.index({ status: 1, branches: 1, semester: 1, syllabusVersion: 1, _id: 1 });
materialSchema.index({ title: 'text', source: 'text' });
materialSchema.index({ filePath: 1 }, { unique: true, sparse: true });

export const Material = mongoose.models.Material || mongoose.model('Material', materialSchema, MATERIAL_COLLECTION);

export function getMaterialModel(connection = mongoose.connection) {
  if (!connection || connection === mongoose.connection) return Material;
  return connection.models.Material || connection.model('Material', materialSchema, MATERIAL_COLLECTION);
}
