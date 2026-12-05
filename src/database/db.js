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
  try {
    await mongoose.connect(uri, {
      dbName: name,
      serverSelectionTimeoutMS: 30000,
      maxPoolSize: 10,
      autoIndex: false,
      autoCreate: false
    });
    await pingDatabase(mongoose.connection);
    return { connection: mongoose.connection };
  } catch {
    await mongoose.connection.close().catch(() => {});
    throw new Error('Database connection failed. Check Atlas network access, credentials and cluster availability.');
  }
}

// A connection health check, separate from the application's model queries.
export async function pingDatabase(connection = mongoose.connection) {
  await connection.db.command({ ping: 1 }, { timeoutMS: 3000 });
}
