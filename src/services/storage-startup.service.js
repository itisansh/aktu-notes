import { mkdir, open, readFile, realpath, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { isPathInside, materialDirectory } from './material-files.service.js';

export function assertDiskMount(mount, directory, mountInfo) {
  const cleanMount = typeof mount === 'string' ? mount.trim() : '';
  if (!isAbsolute(cleanMount) || !isPathInside(resolve(cleanMount), directory, { allowEqual: true })) {
    throw new Error('UPLOAD_DIR must be inside PERSISTENT_DISK_PATH.');
  }
  const resolvedMount = resolve(cleanMount);
  const mounted = String(mountInfo || '').split('\n').some(line => {
    const path = line.split(' ')[4]?.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)));
    return path === resolvedMount;
  });
  if (!mounted) throw new Error('Persistent disk is not mounted. Attach the Render disk before starting.');
}

/**
 * Returns whether Google Drive is configured as the primary PDF storage backend.
 */
export function isDriveStorageEnabled(env = process.env) {
  const mode = typeof env.STORAGE_MODE === 'string' ? env.STORAGE_MODE.trim().toLowerCase() : '';
  if (mode === 'gdrive') return true;
  if (mode === 'local') return false;
  return Boolean(typeof env.GDRIVE_ROOT_FOLDER_ID === 'string' && env.GDRIVE_ROOT_FOLDER_ID.trim() && !env.UPLOAD_DIR);
}

// Called at runtime only: Render disks are unavailable to build/pre-deploy jobs.
export async function prepareMaterialStorage(env = process.env) {
  if (isDriveStorageEnabled(env) && !env.UPLOAD_DIR) {
    return null;
  }
  const directory = materialDirectory(env);
  const render = env.RENDER === 'true';
  const mount = env.PERSISTENT_DISK_PATH?.trim() || '/var/data';
  if (render) {
    assertDiskMount(mount, directory, await readFile('/proc/self/mountinfo', 'utf8'));
  }
  await mkdir(directory, { recursive: true });
  if (render && !isPathInside(await realpath(mount), await realpath(directory), { allowEqual: true })) {
    throw new Error('PDF directory resolves outside the persistent disk.');
  }
  const probe = resolve(directory, `.startup-${randomUUID()}`);
  let handle;
  try {
    handle = await open(probe, 'wx', 0o600);
    await handle.writeFile('storage-check');
    await handle.sync();
  } finally {
    if (handle) {
      await handle.close().catch(() => {});
      await unlink(probe).catch(() => {});
    }
  }
  return directory;
}
