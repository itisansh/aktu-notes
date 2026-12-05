import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { connectDatabase } from '../database/db.js';
import { importMaterials } from '../services/material-import.service.js';
import { InputError } from '../utils/errors.js';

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
  console.error(error instanceof InputError ? error.message : 'Import failed. Check file access, run setup:catalogue, and verify Atlas access. Earlier successful entries are safe to re-import.');
  process.exitCode = 1;
} finally {
  if (connection) await connection.close();
}
