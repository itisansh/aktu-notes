import { connectDatabase } from './src/database/db.js';
import { createApp } from './src/app.js';
import { createAuth, authSettings } from './src/services/auth.service.js';

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be between 1 and 65535.');
}

try {
  const { connection } = await connectDatabase();
  let app;
  try {
    const auth = createAuth(connection);
    const { emailReady, googleReady } = authSettings();
    app = createApp(connection, auth, { email: emailReady, google: googleReady });
  } catch (error) {
    await connection.close();
    throw error;
  }

  const server = app.listen(
    port,
    '0.0.0.0',
    () => console.log(`Database connected. AKTU Notes listening on port ${port}`)
  );

  server.on('error', async () => {
    console.error('Server failed to listen.');
    await connection.close();
    process.exitCode = 1;
  });

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    const timeout = setTimeout(() => process.exit(1), 10000).unref();
    server.close(async () => {
      await connection.close();
      clearTimeout(timeout);
    });
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
} catch {
  console.error('Startup failed: check database access, authentication settings and UPLOAD_DIR.');
  process.exitCode = 1;
}
