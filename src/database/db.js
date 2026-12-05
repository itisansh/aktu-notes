import mongoose from 'mongoose';

/**
 * Validates and resolves MongoDB connection settings from environment variables.
 */
export function databaseConfig(env = process.env) {
  const uri = env.MONGODB_URI;
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new Error('Set a valid MONGODB_URI in your environment.');
  }
  return { uri, name: env.MONGODB_DB || 'aktu-notes-app' };
}

/**
 * Connects to MongoDB Atlas/server and verifies connectivity with a ping.
 */
export async function connectDatabase() {
  const { uri, name } = databaseConfig();
  const connection = mongoose.createConnection(uri, {
    dbName: name,
    serverSelectionTimeoutMS: 30000,
    maxPoolSize: 10,
    autoIndex: false,
    autoCreate: false
  });
  try {
    await connection.asPromise();
    await pingDatabase(connection);
    return { connection };
  } catch {
    await connection.close();
    throw new Error('Database connection failed. Check Atlas network access, credentials and cluster availability.');
  }
}

// A connection health check, separate from the application's model queries.
export async function pingDatabase(connection) {
  await connection.db.command({ ping: 1 }, { timeoutMS: 3000 });
}
