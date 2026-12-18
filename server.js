import { startAnnouncementCollector } from './src/services/announcements.service.js';
import { connectDatabase } from './src/database/db.js';
import { createApp } from './src/app.js';
import { createAuth, authSettings } from './src/services/auth.service.js';
import { prepareMaterialStorage } from './src/services/storage-startup.service.js';
import { startResultTempPdfSweeper } from './src/services/result-temp-cleanup.service.js';
import { resolveProviderConfig } from './src/services/aktu-nodob-provider.service.js';

let stage = 'server configuration';
let server;
let resultSweeper;
let announcementCollector;
let closeConnection = async () => {};

try {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be between 1 and 65535.');
  }
  stage = 'authentication configuration';
  const settings = authSettings();
  stage = 'PDF storage (check the persistent disk mount and UPLOAD_DIR)';
  await prepareMaterialStorage();
  stage = 'database connection';
  const { connection } = await connectDatabase();
  closeConnection = () => connection.close().catch(() => {});

  stage = 'application initialization';
  const auth = createAuth(connection);
  const app = createApp(connection, auth, { email: settings.emailReady, google: settings.googleReady });
  if (resolveProviderConfig().configured) {
    resultSweeper = startResultTempPdfSweeper();
  }

  stage = 'HTTP listener';
  server = app.listen(
    port,
    '0.0.0.0',
    () => {
      console.log(`Database connected. AKTU Notes listening on port ${port}`);
      announcementCollector = startAnnouncementCollector(app.locals.announcements);
    }
  );

  let stopping = false;
  const shutdown = ({ exitCode } = {}) => {
    if (stopping) return;
    stopping = true;
    announcementCollector?.stop();
    resultSweeper?.stop();
    if (exitCode !== undefined) process.exitCode = exitCode;
    const timeout = setTimeout(() => process.exit(1), 10000).unref();
    server.close(async () => {
      await closeConnection();
      clearTimeout(timeout);
    });
    server.closeIdleConnections?.();
  };

  server.on('error', error => {
    const code = error?.code || error?.name || 'UNKNOWN';
    console.error(`Server failed to listen (${code}).`);
    shutdown({ exitCode: 1 });
  });

  process.on('SIGTERM', () => shutdown());
  process.on('SIGINT', () => shutdown());
} catch (error) {
  announcementCollector?.stop();
  resultSweeper?.stop();
  await new Promise(resolve => (server ? server.close(resolve) : resolve()));
  await closeConnection();
  const code = error?.code || error?.name || 'Error';
  console.error(`Startup failed during ${stage} (${code}). No private diagnostic was printed.`);
  process.exitCode = 1;
}
