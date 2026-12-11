import { connectDatabase } from '../database/db.js';
import { createDeveloperNoticeService } from '../services/developer-notices.service.js';

function readArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : undefined;
}

const removeId = readArg('--delete');
const title = readArg('--title') ?? '';
const body = readArg('--body') ?? '';
const tag = readArg('--tag') ?? 'Update';
const url = readArg('--url');

const { connection } = await connectDatabase();
try {
  const service = createDeveloperNoticeService(connection);
  if (removeId) {
    const removed = await service.remove(removeId);
    console.log(removed ? `Removed developer notice ${removeId}.` : `Notice ${removeId} not found.`);
  } else {
    const item = await service.publish({ title, body, tag, url });
    console.log(`Published developer notice ${item.id}: ${item.title}`);
  }
} finally {
  await connection.close();
}
