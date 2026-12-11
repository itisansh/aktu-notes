import { connectDatabase } from '../database/db.js';
import { createAnnouncementService } from '../services/announcements.service.js';

let connection;
try {
  ({ connection } = await connectDatabase());
  const service = createAnnouncementService(connection);
  const ok = await service.refresh();
  if (!ok) {
    console.error('Announcement sync failed; existing cached feed retained.');
    process.exitCode = 1;
  } else {
    const feed = await service.read();
    console.log(`Synced ${feed.items.length} AKTU announcements (lastUpdated=${feed.lastUpdated}).`);
  }
} catch (error) {
  console.error('Announcement sync error:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  if (connection) await connection.close();
}
