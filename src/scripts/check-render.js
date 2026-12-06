import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { authSettings } from '../services/auth.service.js';
import { resolveProviderConfig } from '../services/aktu-nodob-provider.service.js';
import { databaseConfig, connectDatabase } from '../database/db.js';
import { materialDirectory } from '../services/material-files.service.js';
import { prepareMaterialStorage } from '../services/storage-startup.service.js';

/**
 * Validates production Render environment variables structurally without opening DB or disk mounts.
 */
export function verifyRenderConfig(env = process.env) {
  if (env.NODE_ENV !== 'production') {
    throw new Error('Set NODE_ENV=production for Render checks.');
  }
  databaseConfig(env);
  authSettings(env);
  materialDirectory(env);
  if (typeof env.RESULT_NODOB_PROVIDER_URL === 'string' && env.RESULT_NODOB_PROVIDER_URL.trim()) {
    if (!resolveProviderConfig(env).configured) {
      throw new Error('RESULT_NODOB_PROVIDER_URL must be a valid HTTPS URL in production.');
    }
  }
}

async function runCli() {
  const runtime = process.argv.includes('--runtime');
  let connection;
  let stage = 'production environment';
  try {
    verifyRenderConfig(process.env);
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
  } catch (error) {
    const code = error?.code || error?.name || 'Error';
    console.error(`FAIL: ${stage} (${code}). See docs/render-deployment.md. No private diagnostic was printed.`);
    process.exitCode = 1;
  } finally {
    if (connection) await connection.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runCli();
}
