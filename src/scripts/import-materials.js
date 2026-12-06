import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDatabase } from '../database/db.js';
import { importMaterials } from '../services/material-import.service.js';
import { InputError } from '../utils/errors.js';

function summarizeSchemaValidation(errInfo) {
  const rules = errInfo?.details?.schemaRulesNotSatisfied;
  if (!Array.isArray(rules) || rules.length === 0) return '';
  const parts = [];
  for (const rule of rules) {
    if (Array.isArray(rule.missingProperties) && rule.missingProperties.length > 0) {
      parts.push(`missing: ${rule.missingProperties.join(', ')}`);
    }
    if (Array.isArray(rule.propertiesNotSatisfied)) {
      for (const prop of rule.propertiesNotSatisfied) {
        const ops = Array.isArray(prop.details)
          ? prop.details.map(d => d.operatorName).filter(Boolean)
          : [];
        if (prop.propertyName) {
          parts.push(ops.length ? `${prop.propertyName} (${ops.join(', ')})` : prop.propertyName);
        }
      }
    }
  }
  return parts.slice(0, 5).join('; ');
}

/**
 * Formats an import failure for operator CLI output without leaking credentials or raw URIs.
 */
export function formatImportError(error) {
  if (error instanceof InputError) return error.message;
  const code = error?.code ?? error?.cause?.code;
  const codeName = error?.codeName ?? error?.cause?.codeName;
  if (code === 121) {
    const details = summarizeSchemaValidation(error?.errInfo ?? error?.cause?.errInfo);
    return `Import failed due to MongoDB schema validation (code 121${details ? `: ${details}` : ''}). Run npm run setup:catalogue to check Atlas validator drift. Earlier successful entries are safe to re-import.`;
  }
  if (code === 11000) {
    const keyPattern = error?.keyPattern ?? error?.cause?.keyPattern;
    const fields = keyPattern && typeof keyPattern === 'object' ? Object.keys(keyPattern).join(', ') : '';
    return `Import failed due to a duplicate key conflict (code 11000${fields ? ` on ${fields}` : ''}). Earlier successful entries are safe to re-import.`;
  }
  if (error?.name === 'MongoServerSelectionError' || error?.name === 'MongoNetworkError' || error?.name === 'MongoNetworkTimeoutError') {
    return `Import failed due to a MongoDB connection error (${error.name}). Verify Atlas access and network allowlist. Earlier successful entries are safe to re-import.`;
  }
  if (code !== undefined) {
    const tag = codeName ? `code ${code} ${codeName}` : `code ${code}`;
    return `Import failed (${tag}). Check file access, run setup:catalogue, and verify Atlas access. Earlier successful entries are safe to re-import.`;
  }
  return 'Import failed. Check file access, run setup:catalogue, and verify Atlas access. Earlier successful entries are safe to re-import.';
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const paths = args.filter(arg => !arg.startsWith('--'));
  let connection;
  try {
    if (paths.length !== 1 || args.some(arg => arg.startsWith('--') && arg !== '--dry-run')) {
      throw new InputError('Usage: npm run import:materials -- PATH_TO_MANIFEST.json [--dry-run]');
    }
    const filename = resolve(paths[0]);
    if ((await stat(filename)).size > 1024 * 1024) throw new InputError('Manifest must be smaller than 1 MB');
    let entries;
    try { entries = JSON.parse(await readFile(filename, 'utf8')); }
    catch { throw new InputError('Cannot read valid JSON from the manifest'); }
    connection = dryRun ? mongoose.createConnection() : (await connectDatabase()).connection;
    const results = await importMaterials(connection, entries, { dryRun });
    console.log(dryRun ? 'Validation passed. No database records or files changed.' : 'Materials registered. Original PDF files were not moved or copied.');
    for (const item of results) console.log(`${item.id || 'validated'} | ${item.status} | ${item.pageCount} pages | ${item.title}`);
  } catch (error) {
    console.error(formatImportError(error));
    process.exitCode = 1;
  } finally {
    if (connection) await connection.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
