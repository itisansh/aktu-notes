import { isDeepStrictEqual } from 'node:util';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDatabase } from '../database/db.js';
import { SUBJECT_COLLECTION, Subject, subjectSchema } from '../models/subject.model.js';
import { MATERIAL_COLLECTION, Material, materialSchema } from '../models/material.model.js';

function schemaEnumFields(schema) {
  const fields = [];
  schema.eachPath((pathname, schemaType) => {
    const enumValues = schemaType?.enumValues;
    if (Array.isArray(enumValues) && enumValues.length > 0) {
      fields.push([pathname, enumValues]);
    }
  });
  return fields;
}

/**
 * Compares existing MongoDB collection $jsonSchema validators against Mongoose enum definitions.
 */
export function detectValidatorDrift(collections, targets = [
  { name: SUBJECT_COLLECTION, schema: subjectSchema },
  { name: MATERIAL_COLLECTION, schema: materialSchema }
]) {
  const byName = new Map((collections || []).map(info => [info.name, info]));
  const warnings = [];
  for (const { name, schema } of targets) {
    const info = byName.get(name);
    const jsonSchema = info?.options?.validator?.$jsonSchema;
    const properties = jsonSchema?.properties;
    if (!properties || typeof properties !== 'object') continue;
    for (const [field, schemaEnums] of schemaEnumFields(schema)) {
      const prop = properties[field];
      const validatorEnums = Array.isArray(prop?.enum)
        ? prop.enum
        : Array.isArray(prop?.items?.enum) ? prop.items.enum : null;
      if (!validatorEnums) continue;
      const validatorSet = new Set(validatorEnums);
      const missingEnums = schemaEnums.filter(value => !validatorSet.has(value));
      if (missingEnums.length > 0) {
        warnings.push({ collection: name, field, missingEnums, validatorEnums, schemaEnums });
      }
    }
  }
  return warnings;
}

/**
 * Inspects collection options on db via listCollections and logs non-destructive drift warnings.
 */
export async function checkCatalogueValidators(db, warn = console.warn) {
  if (typeof db?.listCollections !== 'function') return [];
  // Avoid operator filters like { name: { $in: [...] } }; Atlas shared tiers reject non-regex name filter docs.
  const collections = await db.listCollections().toArray();
  const warnings = detectValidatorDrift(collections);
  for (const item of warnings) {
    warn(
      `Warning: collection "${item.collection}" $jsonSchema validator for "${item.field}" is missing Mongoose enum value(s): ${item.missingEnums.join(', ')} ` +
      `(validator allows [${item.validatorEnums.join(', ')}], schema expects [${item.schemaEnums.join(', ')}]). ` +
      'Existing data was left untouched; update the Atlas validator via collMod if imports fail with code 121.'
    );
  }
  return warnings;
}

/**
 * Patches any existing MongoDB Atlas $jsonSchema validators on subjects and materials
 * so Google Drive metadata fields and widened programme/university names pass validation.
 */
export async function syncCatalogueValidators(db, log = console.log) {
  if (typeof db?.listCollections !== 'function' || typeof db?.command !== 'function') return [];
  const collections = await db.listCollections().toArray();
  const byName = new Map((collections || []).map(info => [info.name, info]));
  const updated = [];

  const patchCollection = async (name, patchProps) => {
    const info = byName.get(name);
    const jsonSchema = info?.options?.validator?.$jsonSchema;
    if (!jsonSchema || typeof jsonSchema !== 'object') return;
    const nextSchema = { ...jsonSchema, properties: { ...jsonSchema.properties } };
    if (name === MATERIAL_COLLECTION && Array.isArray(nextSchema.required)) {
      nextSchema.required = nextSchema.required.filter(field => field !== 'filePath');
    }
    for (const [field, rule] of Object.entries(patchProps)) {
      const previous = nextSchema.properties[field];
      const merged = { ...previous, ...rule };
      if (Array.isArray(previous?.enum) && rule.enum) {
        merged.enum = [...new Set([...previous.enum, ...rule.enum])];
      }
      // Multi-programme subjects must no longer be restricted to B.Tech.
      if (name === SUBJECT_COLLECTION && field === 'programme') delete merged.enum;
      nextSchema.properties[field] = merged;
    }
    if (isDeepStrictEqual(nextSchema, jsonSchema)) return;
    await db.command({ collMod: name, validator: { ...info.options.validator, $jsonSchema: nextSchema } });
    updated.push(name);
    log(`Updated $jsonSchema validator on "${name}" for Google Drive & multi-programme fields.`);
  };

  await patchCollection(SUBJECT_COLLECTION, {
    shortName: { bsonType: 'string', minLength: 1, maxLength: 24 },
    university: { bsonType: 'string', minLength: 1, maxLength: 200 },
    programme: { bsonType: 'string', minLength: 1, maxLength: 200 },
    category: { bsonType: 'string', maxLength: 120 },
    aliases: { bsonType: 'array', items: { bsonType: 'string' } }
  });

  await patchCollection(MATERIAL_COLLECTION, {
    type: { bsonType: 'string', enum: ['notes', 'handwritten', 'pyq', 'syllabus'] },
    status: { bsonType: 'string', enum: ['draft', 'published', 'archived'] },
    storageProvider: { bsonType: 'string', enum: ['local', 'gdrive'] },
    driveFileId: { bsonType: 'string', minLength: 1, maxLength: 200 },
    drivePath: { bsonType: 'string', minLength: 1, maxLength: 1000 },
    driveMd5Checksum: { bsonType: 'string', pattern: '^[a-fA-F0-9]{32}$' },
    driveModifiedTime: { bsonType: 'date' },
    isOneShot: { bsonType: 'bool' },
    paperCode: { bsonType: 'string', minLength: 1, maxLength: 24 },
    examParity: { bsonType: 'string', enum: ['Odd', 'Even'] },
    size: { bsonType: ['int', 'long', 'double'], minimum: 1, maximum: 26214400 },
    pageCount: { bsonType: ['int', 'long', 'double'], minimum: 1, maximum: 2000 },
    contentHash: { bsonType: 'string', pattern: '^[a-fA-F0-9]{64}$' },
    searchText: { bsonType: 'string', maxLength: 1000 }
  });

  return updated;
}

/**
 * Drops superseded sparse/text indexes whose options or key specs changed so createIndexes() can recreate them cleanly.
 */
export async function reconcileCollectionIndexes(model, log = console.log) {
  if (typeof model?.collection?.indexes !== 'function') return [];
  const existing = await model.collection.indexes();
  const dropped = [];
  for (const idx of existing) {
    if (idx.name === '_id_') continue;
    const keys = Object.keys(idx.key || {});
    const singlePartialCandidate = keys.length === 1 && (keys[0] === 'filePath' || keys[0] === 'driveFileId');
    const isStaleSparse = singlePartialCandidate && idx.sparse && !idx.partialFilterExpression;
    const isLegacySubjectText = model.collection.collectionName === SUBJECT_COLLECTION &&
      idx.textIndexVersion && idx.weights && !idx.weights.aliases;
    const isLegacyMaterialText = model.collection.collectionName === MATERIAL_COLLECTION &&
      idx.textIndexVersion && idx.weights && !idx.weights.searchText;
    const isLegacyMaterialCompound = model.collection.collectionName === MATERIAL_COLLECTION &&
      ((keys.length === 4 && keys[3] === '_id' && keys[1] === 'subjectId') ||
       (keys.length === 3 && keys[0] === 'status' && keys[1] === 'subjectId' && keys[2] === 'type') ||
       (keys.length === 4 && keys[0] === 'status' && keys[1] === 'branches' && keys[2] === 'semester' && keys[3] === 'syllabusVersion') ||
       (keys.length === 4 && keys[0] === 'status' && keys[1] === 'type' && keys[2] === 'source' && keys[3] === 'semester') ||
       (keys.length === 2 && keys[0] === 'status' && keys[1] === 'contentHash'));
    if (isStaleSparse || isLegacySubjectText || isLegacyMaterialText || isLegacyMaterialCompound) {
      await model.collection.dropIndex(idx.name);
      dropped.push(idx.name);
      log(`Dropped stale index "${idx.name}" on "${model.collection.collectionName}".`);
    }
  }
  return dropped;
}

async function main() {
  const { connection } = await connectDatabase();
  try {
    // Reconcile indexes and validators without rewriting existing documents.
    await Subject.createCollection();
    await Material.createCollection();
    await reconcileCollectionIndexes(Subject);
    await reconcileCollectionIndexes(Material);
    await Subject.createIndexes();
    await Material.createIndexes();
    await syncCatalogueValidators(connection.db);
    await checkCatalogueValidators(connection.db);
    console.log('Mongoose collections and indexes ready. Existing records were not changed.');
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
