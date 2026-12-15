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
  paperCode: 1,
  examParity: 1,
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
  storageProvider: { type: String, enum: ['local', 'gdrive'], default: 'local', required: true },
  filePath: { ...labelField, required: false, select: false },
  driveFileId: { ...labelField, required: false, select: false },
  drivePath: { ...labelField, maxlength: 1000, required: false, select: false },
  driveMd5Checksum: { type: String, match: /^[a-f\d]{32}$/i, required: false, select: false },
  driveModifiedTime: { type: Date, required: false, select: false },
  isOneShot: { type: Boolean, default: false, required: true },
  unit: { ...labelField, required: false },
  examSession: { ...labelField, required: false },
  paperCode: { type: String, required: false, trim: true, uppercase: true, maxlength: 24 },
  examParity: { type: String, enum: ['Odd', 'Even'], required: false },
  size: { type: Number, min: 1, max: 25 * 1024 * 1024, validate: Number.isInteger },
  pageCount: { type: Number, min: 1, max: 2000, validate: Number.isInteger },
  uploadedBy: { type: String, select: false },
  contentHash: { type: String, match: /^[a-f\d]{64}$/ },
  searchText: { type: String, required: false, select: false, maxlength: 1000 }
}, { ...modelOptions, collection: MATERIAL_COLLECTION });

materialSchema.index({ status: 1, subjectId: 1, type: 1, unit: 1 });
materialSchema.index({ status: 1, type: 1, source: 1, subjectId: 1 });
materialSchema.index({ status: 1, subjectId: 1, type: 1, examSession: -1 });
materialSchema.index({ status: 1, type: 1, isOneShot: 1, _id: -1 });
materialSchema.index({ status: 1, branches: 1, semester: 1, syllabusVersion: 1, _id: 1 });
materialSchema.index({ contentHash: 1, status: 1 });
materialSchema.index({ title: 'text', source: 'text', searchText: 'text' }, { weights: { title: 10, source: 5, searchText: 3 } });
materialSchema.index({ filePath: 1 }, { unique: true, partialFilterExpression: { filePath: { $type: 'string' } } });
materialSchema.index({ driveFileId: 1 }, { unique: true, partialFilterExpression: { driveFileId: { $type: 'string' } } });

export const Material = mongoose.models.Material || mongoose.model('Material', materialSchema, MATERIAL_COLLECTION);

export function getMaterialModel(connection = mongoose.connection) {
  if (!connection || connection === mongoose.connection) return Material;
  return connection.models.Material || connection.model('Material', materialSchema, MATERIAL_COLLECTION);
}
