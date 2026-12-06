import { authSettings } from '../services/auth.service.js';
import { databaseConfig, connectDatabase } from '../database/db.js';
import { materialDirectory } from '../services/material-files.service.js';
import { prepareMaterialStorage } from '../services/storage-startup.service.js';

const runtime = process.argv.includes('--runtime');
let connection;
let stage = 'production environment';
try {
  if (process.env.NODE_ENV !== 'production') throw Error();
  databaseConfig();
  authSettings();
  materialDirectory();
  console.log('PASS: production environment is structurally valid (no secrets printed).');
  if (runtime) {
    stage = 'persistent PDF storage';
    await prepareMaterialStorage();
    console.log('PASS: PDF directory is writable; Render mount verified when RENDER=true.');
    stage = 'database connection';
    ({ connection } = await connectDatabase());
    // Read checks also detect missing catalogue text indexes.
    await connection.db.collection('subjects').find({ $text: { $search: 'deployment-check' } }).limit(1).toArray();
    await connection.db.collection('materials').find({ $text: { $search: 'deployment-check' } }).limit(1).toArray();
    console.log('PASS: database ping and catalogue text indexes. No database records changed.');
  }
  console.log('Still verify public HTTPS, actual email delivery, Google login and a signed mobile build.');
} catch {
  console.error(`FAIL: ${stage}. See docs/render-deployment.md. No private diagnostic was printed.`);
  process.exitCode = 1;
} finally {
  if (connection) await connection.close();
}
