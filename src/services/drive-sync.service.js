import { createHash } from 'node:crypto';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { getSubjectModel } from '../models/subject.model.js';
import { getMaterialModel } from '../models/material.model.js';
import { invalidateCatalogueCache } from './catalogue.service.js';
import { loadCurriculumCatalog, parseDrivePath } from './drive-path-parser.js';
import { InputError } from '../utils/errors.js';

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const BULK_METADATA_BATCH_SIZE = 150;
const OPTIONAL_FIELDS = ['unit', 'examSession', 'paperCode', 'examParity', 'searchText'];

async function inspectPdfBytes(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > MAX_PDF_BYTES) {
    throw new InputError('PDF must be between 1 byte and 25 MiB');
  }
  if (bytes.subarray(0, 5).toString() !== '%PDF-') {
    throw new InputError('File is not a valid PDF');
  }
  let pageCount;
  try {
    const pdf = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
    pageCount = pdf.getPageCount();
    if (pdf.isEncrypted || pageCount < 1 || pageCount > 2000) {
      throw new Error('Invalid PDF page count or encrypted');
    }
  } catch {
    throw new InputError('Use an unencrypted PDF with 1–2000 pages');
  }
  return {
    size: bytes.length,
    pageCount,
    contentHash: createHash('sha256').update(bytes).digest('hex')
  };
}

function sameStringArray(a, b) {
  const left = [...(a || [])].sort();
  const right = [...(b || [])].sort();
  return left.length === right.length && left.every((val, idx) => val === right[idx]);
}

function subjectNeedsRefresh(existingSubject, nextSubject) {
  if (!existingSubject?._id) return true;
  if ((existingSubject.shortName || undefined) !== (nextSubject.shortName || undefined)) return true;
  if (nextSubject.category && existingSubject.category !== nextSubject.category) return true;
  if (nextSubject.aliases?.length && !sameStringArray(existingSubject.aliases, nextSubject.aliases)) return true;
  if (!sameStringArray(existingSubject.branches, nextSubject.branches)) return true;
  return false;
}

function metadataChanged(existing, next) {
  if (!existing) return true;
  if (existing.title !== next.title || existing.type !== next.type || existing.source !== next.source) return true;
  if (existing.status !== next.status || existing.storageProvider !== 'gdrive') return true;
  if ((existing.isOneShot ?? null) !== Boolean(next.isOneShot)) return true;
  if (String(existing.subjectId) !== String(next.subjectId)) return true;
  if (existing.semester !== next.semester || existing.syllabusVersion !== next.syllabusVersion) return true;
  if (!sameStringArray(existing.branches, next.branches)) return true;
  if ((existing.unit || undefined) !== (next.unit || undefined)) return true;
  if ((existing.examSession || undefined) !== (next.examSession || undefined)) return true;
  if ((existing.paperCode || undefined) !== (next.paperCode || undefined)) return true;
  if ((existing.examParity || undefined) !== (next.examParity || undefined)) return true;
  if ((existing.drivePath || undefined) !== (next.drivePath || undefined)) return true;
  if ((existing.searchText || undefined) !== (next.searchText || undefined)) return true;
  return false;
}

function buildSearchText(subjectData) {
  return [
    subjectData.name,
    subjectData.code,
    ...(subjectData.aliases || []),
    subjectData.shortName
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 1000);
}

function buildMaterialSet({ parsed, subjectId, subjectData, file, pdfInfo, searchText }) {
  return {
    title: parsed.title,
    subjectId,
    type: parsed.type,
    status: parsed.status || 'published',
    source: parsed.source,
    isOneShot: Boolean(parsed.isOneShot),
    branches: subjectData.branches,
    semester: subjectData.semester,
    syllabusVersion: subjectData.syllabusVersion,
    storageProvider: 'gdrive',
    driveFileId: file.driveFileId,
    drivePath: file.drivePath,
    ...(file.md5Checksum ? { driveMd5Checksum: file.md5Checksum } : {}),
    ...(file.modifiedTime ? { driveModifiedTime: file.modifiedTime } : {}),
    size: pdfInfo.size,
    pageCount: pdfInfo.pageCount,
    contentHash: pdfInfo.contentHash,
    ...(searchText ? { searchText } : {}),
    ...(parsed.unit ? { unit: parsed.unit } : {}),
    ...(parsed.examSession ? { examSession: parsed.examSession } : {}),
    ...(parsed.paperCode ? { paperCode: parsed.paperCode } : {}),
    ...(parsed.examParity ? { examParity: parsed.examParity } : {})
  };
}

function buildUpdateQuery(materialSet) {
  const unset = {};
  for (const field of OPTIONAL_FIELDS) {
    if (materialSet[field] === undefined) unset[field] = '';
  }
  return {
    $set: materialSet,
    ...(Object.keys(unset).length ? { $unset: unset } : {})
  };
}

/**
 * Returns a lightweight summary of Google Drive vs local legacy materials in MongoDB.
 */
export async function getDriveSyncStatus(connection) {
  const Material = getMaterialModel(connection);
  const Subject = getSubjectModel(connection);
  const [totalSubjects, docs] = await Promise.all([
    Subject.countDocuments({}),
    Material.find({})
      .select({ status: 1, storageProvider: 1, driveFileId: 1, driveModifiedTime: 1, createdAt: 1 })
      .lean()
  ]);

  let published = 0;
  let archived = 0;
  let draft = 0;
  let gdrive = 0;
  let local = 0;
  let latestDriveModifiedAt = null;

  for (const doc of docs) {
    if (doc.status === 'published') published++;
    else if (doc.status === 'archived') archived++;
    else draft++;
    if (doc.storageProvider === 'gdrive' || doc.driveFileId) gdrive++;
    else local++;
    if (doc.driveModifiedTime) {
      const ts = new Date(doc.driveModifiedTime).getTime();
      if (!Number.isNaN(ts) && (!latestDriveModifiedAt || ts > latestDriveModifiedAt)) {
        latestDriveModifiedAt = ts;
      }
    }
  }

  return {
    subjects: totalSubjects,
    materials: {
      total: docs.length,
      published,
      archived,
      draft,
      gdrive,
      local
    },
    latestDriveModifiedAt: latestDriveModifiedAt ? new Date(latestDriveModifiedAt).toISOString() : null
  };
}

/**
 * Syncs PDFs from Google Drive into MongoDB subjects & materials without duplicating existing _ids.
 */
export async function syncDriveLibrary(connection, options = {}) {
  const {
    driveClient,
    rootFolderId,
    folderId,
    dryRun = false,
    prune = false,
    limit = 50,
    catalog = loadCurriculumCatalog()
  } = options;

  if (!driveClient) throw new InputError('Google Drive client is required.');
  const scanFolderId = folderId || rootFolderId;
  if (!scanFolderId) throw new InputError('Set GDRIVE_ROOT_FOLDER_ID or pass folderId.');

  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const { files } = await driveClient.listDriveTree(scanFolderId);
  const [existingSubjects, existingMaterials] = await Promise.all([
    Subject.find({}).lean(),
    Material.find({})
      .select({
        title: 1, subjectId: 1, type: 1, status: 1, source: 1, isOneShot: 1,
        branches: 1, semester: 1, syllabusVersion: 1, unit: 1, examSession: 1,
        paperCode: 1, examParity: 1, searchText: 1,
        size: 1, pageCount: 1, contentHash: 1, storageProvider: 1,
        driveFileId: 1, drivePath: 1, driveMd5Checksum: 1, driveModifiedTime: 1, filePath: 1
      })
      .lean()
  ]);

  const subjectByKey = new Map();
  for (const subj of existingSubjects) {
    const key = JSON.stringify([subj.university || 'AKTU', subj.programme || 'B.Tech', subj.code, subj.semester, subj.syllabusVersion]);
    subjectByKey.set(key, subj);
  }

  const parsedCache = new Map();
  const driveSubjectTypeBaseSet = new Set();
  for (const file of files) {
    try {
      const p = parseDrivePath(file.drivePath, catalog);
      parsedCache.set(file.driveFileId, p);
      const s = p.subject;
      const sk = JSON.stringify(['AKTU', s.programme || 'B.Tech', s.code, s.semester, s.syllabusVersion]);
      driveSubjectTypeBaseSet.add(`${sk}:${p.type}:${path.posix.basename(file.drivePath).toLowerCase()}`);
    } catch {
      // Leave unparsed files to be reported in the main loop.
    }
  }
  const byDriveId = new Map();
  const unlinkedActive = [];
  for (const mat of existingMaterials) {
    if (mat.driveFileId) byDriveId.set(mat.driveFileId, mat);
    else if (mat.status !== 'archived') unlinkedActive.push(mat);
  }

  const unlinkedByHashSubjectType = new Map();
  const unlinkedByHashCounts = new Map();
  const unlinkedByHash = new Map();
  const unlinkedByBaseSubjectTypeCounts = new Map();
  const unlinkedByBaseSubjectType = new Map();
  const unlinkedByTupleCounts = new Map();
  const unlinkedByTuple = new Map();

  for (const mat of unlinkedActive) {
    if (mat.contentHash) {
      const hKey = `${mat.contentHash}:${String(mat.subjectId)}:${mat.type}`;
      if (!unlinkedByHashSubjectType.has(hKey)) unlinkedByHashSubjectType.set(hKey, mat);
      unlinkedByHashCounts.set(mat.contentHash, (unlinkedByHashCounts.get(mat.contentHash) || 0) + 1);
      unlinkedByHash.set(mat.contentHash, mat);
    }
    if (mat.filePath) {
      const bKey = `${String(mat.subjectId)}:${mat.type}:${path.posix.basename(mat.filePath).toLowerCase()}`;
      unlinkedByBaseSubjectTypeCounts.set(bKey, (unlinkedByBaseSubjectTypeCounts.get(bKey) || 0) + 1);
      unlinkedByBaseSubjectType.set(bKey, mat);
    }
    const tupleKey = JSON.stringify([String(mat.subjectId), mat.source, mat.type, mat.unit || '', mat.examSession || '']);
    unlinkedByTupleCounts.set(tupleKey, (unlinkedByTupleCounts.get(tupleKey) || 0) + 1);
    unlinkedByTuple.set(tupleKey, mat);
  }

  const summary = {
    dryRun: Boolean(dryRun),
    scanned: files.length,
    added: 0,
    updated: 0,
    skipped: 0,
    archived: 0,
    remaining: 0,
    errors: [],
    changes: []
  };

  const seenDriveIds = new Set();
  const matchedUnlinkedIds = new Set();
  const bulkMetadataOps = [];
  let downloadsUsed = 0;
  const maxDownloads = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Number(limit) : Infinity;

  async function ensureSubject(subjectData, session) {
    const key = JSON.stringify([subjectData.university, subjectData.programme, subjectData.code, subjectData.semester, subjectData.syllabusVersion]);
    const cached = subjectByKey.get(key);
    if (cached?._id && !subjectNeedsRefresh(cached, subjectData)) {
      return { id: cached._id, key: null, doc: null };
    }
    const upserted = await Subject.findOneAndUpdate(
      {
        university: subjectData.university,
        programme: subjectData.programme,
        code: subjectData.code,
        semester: subjectData.semester,
        syllabusVersion: subjectData.syllabusVersion
      },
      { $set: subjectData },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, ...(session ? { session } : {}) }
    ).lean();
    if (!session && upserted) {
      subjectByKey.set(key, upserted);
    }
    return { id: upserted._id, key, doc: upserted };
  }

  const canUseBulkWrite =
    typeof Material.bulkWrite === 'function' &&
    (Object.hasOwn(Material, 'bulkWrite') || typeof connection?.db?.collection === 'function');

  async function flushBulkMetadataOps() {
    if (bulkMetadataOps.length === 0) return;
    const batch = bulkMetadataOps.splice(0, bulkMetadataOps.length);
    const ops = batch.map(entry => entry.op);
    if (canUseBulkWrite) {
      await Material.bulkWrite(ops, { ordered: false });
    } else {
      for (const op of ops) {
        await Material.findOneAndUpdate(
          op.updateOne.filter,
          op.updateOne.update,
          { returnDocument: 'after' }
        ).lean();
      }
    }
    for (const entry of batch) {
      summary.updated++;
      summary.changes.push(entry.change);
    }
  }

  for (const file of files) {
    seenDriveIds.add(file.driveFileId);
    let parsed = parsedCache.get(file.driveFileId);
    if (!parsed) {
      try {
        parsed = parseDrivePath(file.drivePath, catalog);
      } catch (err) {
        summary.errors.push({ driveFileId: file.driveFileId, drivePath: file.drivePath, message: err.message });
        continue;
      }
    }

    if (file.size !== undefined && (file.size < 1 || file.size > MAX_PDF_BYTES)) {
      summary.errors.push({
        driveFileId: file.driveFileId,
        drivePath: file.drivePath,
        message: `PDF size (${file.size} bytes) must be 1 byte–25 MiB`
      });
      continue;
    }

    const subj = parsed.subject;
    const subjectData = {
      university: 'AKTU',
      programme: subj.programme || 'B.Tech',
      name: subj.name,
      code: subj.code,
      ...(subj.shortName ? { shortName: subj.shortName } : {}),
      ...(subj.category ? { category: subj.category } : {}),
      ...(subj.aliases?.length ? { aliases: subj.aliases } : {}),
      branches: [...subj.branches].sort(),
      semester: subj.semester,
      syllabusVersion: subj.syllabusVersion
    };
    const subjectKey = JSON.stringify([subjectData.university, subjectData.programme, subjectData.code, subjectData.semester, subjectData.syllabusVersion]);
    const knownSubject = subjectByKey.get(subjectKey);
    const searchText = buildSearchText(subjectData);

    const existingByDrive = byDriveId.get(file.driveFileId);
    const sameDriveBytes = Boolean(
      existingByDrive &&
      existingByDrive.contentHash &&
      existingByDrive.size &&
      existingByDrive.pageCount &&
      (!file.md5Checksum || existingByDrive.driveMd5Checksum === file.md5Checksum)
    );

    if (sameDriveBytes) {
      const nextPreview = {
        ...parsed,
        status: parsed.status || 'published',
        subjectId: knownSubject?._id || existingByDrive.subjectId,
        branches: subjectData.branches,
        semester: subjectData.semester,
        syllabusVersion: subjectData.syllabusVersion,
        drivePath: file.drivePath,
        ...(searchText ? { searchText } : {})
      };
      if (knownSubject && !subjectNeedsRefresh(knownSubject, subjectData) && !metadataChanged(existingByDrive, nextPreview)) {
        summary.skipped++;
        continue;
      }
    }

    let pdfInfo;
    if (sameDriveBytes) {
      pdfInfo = {
        size: existingByDrive.size,
        pageCount: existingByDrive.pageCount,
        contentHash: existingByDrive.contentHash
      };
    } else {
      if (downloadsUsed >= maxDownloads) {
        summary.remaining++;
        continue;
      }
      downloadsUsed++;
      try {
        const bytes = await driveClient.fetchFileBuffer(file.driveFileId, MAX_PDF_BYTES);
        pdfInfo = await inspectPdfBytes(bytes);
      } catch (err) {
        summary.errors.push({ driveFileId: file.driveFileId, drivePath: file.drivePath, message: err.message });
        continue;
      }
    }

    const fileBase = path.posix.basename(file.drivePath).toLowerCase();
    let matched = existingByDrive || null;
    let matchTier = matched ? 'tier1DriveId' : 'new';
    if (!matched && knownSubject?._id) {
      const hKey = `${pdfInfo.contentHash}:${String(knownSubject._id)}:${parsed.type}`;
      const cand1 = unlinkedByHashSubjectType.get(hKey);
      if (cand1 && !matchedUnlinkedIds.has(String(cand1._id))) {
        matched = cand1;
        matchTier = 'tier2HashSubjectType';
      }
    }
    if (!matched && unlinkedByHashCounts.get(pdfInfo.contentHash) === 1) {
      const cand2 = unlinkedByHash.get(pdfInfo.contentHash);
      if (cand2 && !matchedUnlinkedIds.has(String(cand2._id))) {
        matched = cand2;
        matchTier = 'tier2HashUnique';
      }
    }
    if (!matched && knownSubject?._id) {
      const bKey = `${String(knownSubject._id)}:${parsed.type}:${fileBase}`;
      if (unlinkedByBaseSubjectTypeCounts.get(bKey) === 1) {
        const candBase = unlinkedByBaseSubjectType.get(bKey);
        if (candBase && !matchedUnlinkedIds.has(String(candBase._id))) {
          matched = candBase;
          matchTier = 'tier3BasenameUnique';
        }
      }
    }
    if (!matched && knownSubject?._id) {
      const tKey = JSON.stringify([String(knownSubject._id), parsed.source, parsed.type, parsed.unit || '', parsed.examSession || '']);
      if (unlinkedByTupleCounts.get(tKey) === 1) {
        const cand3 = unlinkedByTuple.get(tKey);
        const cand3Base = cand3?.filePath ? path.posix.basename(cand3.filePath).toLowerCase() : '';
        const reservedForExactDriveFile = Boolean(
          cand3Base &&
          driveSubjectTypeBaseSet.has(`${subjectKey}:${parsed.type}:${cand3Base}`) &&
          cand3Base !== fileBase
        );
        if (cand3 && !reservedForExactDriveFile && !matchedUnlinkedIds.has(String(cand3._id))) {
          matched = cand3;
          matchTier = 'tier3TupleUnique';
        }
      }
    }
    if (matched && !existingByDrive) {
      matchedUnlinkedIds.add(String(matched._id));
    }

    const action = matched ? 'update' : 'add';
    if (dryRun) {
      summary[action === 'add' ? 'added' : 'updated']++;
      summary.changes.push({
        action,
        matchTier,
        driveFileId: file.driveFileId,
        drivePath: file.drivePath,
        title: parsed.title,
        matchedId: matched?._id ? String(matched._id) : undefined
      });
      continue;
    }

    if (sameDriveBytes && matched) {
      let subjectId = knownSubject?._id;
      if (!subjectId || subjectNeedsRefresh(knownSubject, subjectData)) {
        const ensured = await ensureSubject(subjectData);
        subjectId = ensured.id;
      }
      const materialSet = buildMaterialSet({
        parsed,
        subjectId,
        subjectData,
        file,
        pdfInfo,
        searchText
      });
      await new Material(materialSet).validate();
      const updateQuery = buildUpdateQuery(materialSet);
      bulkMetadataOps.push({
        op: {
          updateOne: {
            filter: { _id: matched._id },
            update: updateQuery
          }
        },
        change: {
          action,
          id: String(matched._id),
          driveFileId: file.driveFileId,
          drivePath: file.drivePath,
          title: parsed.title
        }
      });
      if (bulkMetadataOps.length >= BULK_METADATA_BATCH_SIZE) {
        await flushBulkMetadataOps();
      }
      continue;
    }

    let subjectToCache = null;
    const record = await connection.transaction(async (session) => {
      subjectToCache = null;
      const ensured = await ensureSubject(subjectData, session);
      if (ensured.doc) subjectToCache = { key: ensured.key, doc: ensured.doc };
      const subjectId = ensured.id;
      const materialSet = buildMaterialSet({
        parsed,
        subjectId,
        subjectData,
        file,
        pdfInfo,
        searchText
      });

      const doc = new Material(materialSet);
      await doc.validate();

      const updateQuery = buildUpdateQuery(materialSet);

      const saved = matched
        ? await Material.findOneAndUpdate({ _id: matched._id }, updateQuery, { returnDocument: 'after', session }).lean()
        : await Material.findOneAndUpdate(
          { driveFileId: file.driveFileId },
          updateQuery,
          { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, session }
        ).lean();
      return saved;
    });
    if (subjectToCache) {
      subjectByKey.set(subjectToCache.key, subjectToCache.doc);
    }

    if (action === 'add') summary.added++;
    else summary.updated++;
    summary.changes.push({
      action,
      id: String(record._id),
      driveFileId: file.driveFileId,
      drivePath: file.drivePath,
      title: parsed.title
    });
  }

  await flushBulkMetadataOps();

  // Soft-archive missing Drive files ONLY on full tree scan with prune=true and zero errors/remaining.
  if (prune && !folderId && summary.remaining === 0 && summary.errors.length === 0) {
    for (const mat of existingMaterials) {
      if (mat.storageProvider === 'gdrive' && mat.driveFileId && mat.status !== 'archived' && !seenDriveIds.has(mat.driveFileId)) {
        summary.archived++;
        summary.changes.push({
          action: 'archive',
          id: String(mat._id),
          driveFileId: mat.driveFileId,
          drivePath: mat.drivePath,
          title: mat.title
        });
        if (!dryRun) {
          await Material.findOneAndUpdate({ _id: mat._id }, { $set: { status: 'archived' } }, { returnDocument: 'after' }).lean();
        }
      }
    }
  }

  if (!dryRun && (summary.added > 0 || summary.updated > 0 || summary.archived > 0)) {
    invalidateCatalogueCache(connection);
  }

  return summary;
}
