import { getSubjectModel } from '../models/subject.model.js';
import { getMaterialModel } from '../models/material.model.js';
import { inspectMaterialFile, materialDirectory } from './material-files.service.js';
import { invalidateCatalogueCache } from './catalogue.service.js';
import { InputError } from '../utils/errors.js';

const ENTRY_FIELDS = new Set(['file', 'title', 'type', 'source', 'unit', 'examSession', 'status', 'subject']);
const SUBJECT_FIELDS = new Set(['name', 'code', 'branches', 'semester', 'syllabusVersion']);
const OPTIONAL_MATERIAL_FIELDS = ['unit', 'examSession'];

function allowedFields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.has(key))) {
    throw new InputError('Unsupported fields in the material manifest');
  }
}

export async function importMaterials(connection, entries, { env = process.env, dryRun = false } = {}) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 1000) throw new InputError('Manifest must contain an array of 1–1000 materials');
  const directory = materialDirectory(env);
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);
  const files = new Set();
  const subjects = new Map();
  const prepared = [];
  // Validate every entry/file before making any database changes.
  for (const [index, entry] of entries.entries()) {
    try {
      allowedFields(entry, ENTRY_FIELDS);
      allowedFields(entry.subject, SUBJECT_FIELDS);
      if (typeof entry.file !== 'string' || entry.file.split('/').some(part => part === '.' || part === '..' || part === '') || files.has(entry.file)) throw new InputError('Use a unique relative PDF path for each entry');
      files.add(entry.file);
      const subject = new Subject({
        ...entry.subject,
        branches: Array.isArray(entry.subject.branches) ? entry.subject.branches.map(value => typeof value === 'string' ? value.trim().toUpperCase() : value).sort() : entry.subject.branches
      });
      await subject.validate();
      const subjectData = subject.toObject();
      delete subjectData._id;
      const subjectKey = JSON.stringify([subject.code, subject.semester, subject.syllabusVersion]);
      const details = JSON.stringify(subjectData);
      if (subjects.has(subjectKey) && subjects.get(subjectKey) !== details) throw new InputError('Entries for the same subject must use identical subject details');
      subjects.set(subjectKey, details);
      const fileData = await inspectMaterialFile(directory, entry.file);
      const material = new Material({
        title: entry.title, type: entry.type, source: entry.source,
        isOneShot: /(?:^|[\s_.:()\[\]-])one[\s_-]*shot(?=$|[\s_.:()\[\]-])/i.test(String(entry.title || '')),
        status: entry.status ?? 'draft', subjectId: subject._id,
        branches: subject.branches, semester: subject.semester, syllabusVersion: subject.syllabusVersion,
        filePath: entry.file, unit: entry.unit, examSession: entry.examSession, ...fileData
      });
      await material.validate();
      const materialData = material.toObject();
      delete materialData._id;
      delete materialData.createdAt;
      delete materialData.subjectId;
      for (const key of OPTIONAL_MATERIAL_FIELDS) if (materialData[key] === undefined) delete materialData[key];
      prepared.push({ subjectKey, subjectData, materialData });
    } catch (error) {
      const message = error instanceof InputError || error.status === 404 ? error.message : 'Check the subject/material fields and PDF access';
      throw new InputError(`Entry ${index + 1}: ${message}`);
    }
  }
  if (dryRun) return prepared.map(({ materialData }) => ({ title: materialData.title, status: materialData.status, pageCount: materialData.pageCount }));

  // Each subject/material pair is atomic. Re-running the manifest updates the same paths.
  // Short transactions also work for large libraries without a long-running batch transaction.
  // Cache each upserted subjectKey after its transaction commits so repeated entries skip redundant Subject upserts
  // while keeping single-entry subject+material rollback intact if the first material write fails.
  const upsertedSubjectIds = new Map();
  const results = [];
  for (const { subjectKey, subjectData, materialData } of prepared) {
    const cachedSubjectId = upsertedSubjectIds.get(subjectKey);
    let resolvedSubjectId = cachedSubjectId;
    const result = await connection.transaction(async session => {
      let subjectId = cachedSubjectId;
      if (!subjectId) {
        const subject = await Subject.findOneAndUpdate({
          university: 'AKTU', programme: 'B.Tech', code: subjectData.code,
          semester: subjectData.semester, syllabusVersion: subjectData.syllabusVersion
        }, { $set: subjectData }, { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, session }).lean();
        subjectId = subject._id;
        resolvedSubjectId = subjectId;
      }
      const unset = {};
      for (const key of OPTIONAL_MATERIAL_FIELDS) if (materialData[key] === undefined) unset[key] = '';
      const material = await Material.findOneAndUpdate({ filePath: materialData.filePath }, {
        $set: { ...materialData, subjectId },
        ...(Object.keys(unset).length ? { $unset: unset } : {})
      }, { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, session }).lean();
      return { id: material._id.toString(), title: material.title, status: material.status, pageCount: material.pageCount };
    });
    if (!cachedSubjectId && resolvedSubjectId) {
      upsertedSubjectIds.set(subjectKey, resolvedSubjectId);
    }
    results.push(result);
  }
  invalidateCatalogueCache(connection);
  return results;
}
