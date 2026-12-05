import { connectDatabase } from '../database/db.js';

try {
  const { connection } = await connectDatabase();
  console.log('Mongoose connection and database ping succeeded. No data changed.');
  await connection.close();
} catch {
  console.error('MongoDB connection failed. Check credentials, Atlas network access and cluster availability.');
  process.exitCode = 1;
}
