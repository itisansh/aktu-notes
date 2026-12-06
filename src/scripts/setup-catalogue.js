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

async function main() {
  const { connection } = await connectDatabase();
  try {
    // Add missing collections/indexes only. Existing records and database validators stay intact.
    await Subject.createCollection();
    await Material.createCollection();
    await Subject.createIndexes();
    await Material.createIndexes();
    await checkCatalogueValidators(connection.db);
    console.log('Mongoose collections and indexes ready. Existing records were not changed.');
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
