import { connectDatabase } from '../database/db.js';

try {
  const { client } = await connectDatabase();
  console.log('MongoDB connection and ping succeeded. No data changed.');
  await client.close();
} catch {
  console.error('MongoDB connection failed. Check credentials, Atlas network access and cluster availability.');
  process.exitCode = 1;
}
