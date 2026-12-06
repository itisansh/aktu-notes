import { connectDatabase } from './src/database/db.js';
import { createApp } from './src/app.js';
import { createAuth, authSettings } from './src/services/auth.service.js';
import { prepareMaterialStorage } from './src/services/storage-startup.service.js';
import { startResultTempPdfSweeper } from './src/services/result-temp-cleanup.service.js';

let stage = 'server configuration';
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
  const closeConnection = () => connection.close().catch(() => {});
  let app;
  try {
    stage = 'application initialization';
    const auth = createAuth(connection);
    app = createApp(connection, auth, { email: settings.emailReady, google: settings.googleReady });
  } catch (error) {
    await closeConnection();
    throw error;
  }

  const server = app.listen(
    port,
    '0.0.0.0',
    () => console.log(`Database connected. AKTU Notes listening on port ${port}`)
  );
  const resultSweeper = startResultTempPdfSweeper();

  server.on('error', async () => {
    console.error('Server failed to listen.');
    resultSweeper.stop();
    await closeConnection();
    process.exitCode = 1;
  });

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    resultSweeper.stop();
    const timeout = setTimeout(() => process.exit(1), 10000).unref();
    server.close(async () => {
      await closeConnection();
      clearTimeout(timeout);
    });
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
} catch {
  console.error(`Startup failed during ${stage}. No private diagnostic was printed.`);
  process.exitCode = 1;
}
