import { MongoClient } from 'mongodb';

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
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10 });
  try {
    await client.connect();
    const db = client.db(name);
    await db.command({ ping: 1 });
    return { client, db };
  } catch (error) {
    await client.close();
    throw error;
  }
}
