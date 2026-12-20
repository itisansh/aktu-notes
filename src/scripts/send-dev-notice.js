import { connectDatabase } from '../database/db.js';
import { createDeveloperNoticeService } from '../services/developer-notices.service.js';

function readArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : undefined;
}

function resolveActions() {
  const rawActions = readArg('--actions');
  const websiteUrl = readArg('--website-url');
  const downloadUrl = readArg('--download-url');
  if (rawActions && (websiteUrl || downloadUrl)) {
    throw new Error('Use either --actions or --website-url/--download-url, not both.');
  }
  if (rawActions) {
    let parsed;
    try {
      parsed = JSON.parse(rawActions);
    } catch {
      throw new Error('Invalid JSON passed to --actions.');
    }
    if (!Array.isArray(parsed)) {
      throw new Error('--actions must be a JSON array of { label, url } objects.');
    }
    return parsed;
  }
  const actions = [];
  if (websiteUrl) {
    actions.push({ label: readArg('--website-label') ?? 'Open Website', url: websiteUrl });
  }
  if (downloadUrl) {
    actions.push({ label: readArg('--download-label') ?? 'Download APK (GitHub)', url: downloadUrl });
  }
  return actions.length ? actions : undefined;
}

const removeId = readArg('--delete');
const title = readArg('--title') ?? '';
const body = readArg('--body') ?? '';
const tag = readArg('--tag') ?? 'Update';
const url = readArg('--url');
const actions = removeId ? undefined : resolveActions();

const { connection } = await connectDatabase();
try {
  const service = createDeveloperNoticeService(connection);
  if (removeId) {
    const removed = await service.remove(removeId);
    console.log(removed ? `Removed developer notice ${removeId}.` : `Notice ${removeId} not found.`);
  } else {
    const item = await service.publish({ title, body, tag, url, ...(actions ? { actions } : {}) });
    const actionSuffix = item.actions?.length
      ? ` [actions: ${item.actions.map((action) => action.label).join(', ')}]`
      : '';
    console.log(`Published developer notice ${item.id}: ${item.title}${actionSuffix}`);
  }
} finally {
  await connection.close();
}
