import { mkdir, open, readFile, realpath, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { isPathInside, materialDirectory } from './material-files.service.js';

export function assertDiskMount(mount, directory, mountInfo) {
  if (!isAbsolute(mount) || !isPathInside(resolve(mount), directory, { allowEqual: true })) {
    throw new Error('UPLOAD_DIR must be inside PERSISTENT_DISK_PATH.');
  }
  const mounted = mountInfo.split('\n').some(line => {
    const path = line.split(' ')[4]?.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)));
    return path === resolve(mount);
  });
  if (!mounted) throw new Error('Persistent disk is not mounted. Attach the Render disk before starting.');
}

// Called at runtime only: Render disks are unavailable to build/pre-deploy jobs.
export async function prepareMaterialStorage(env = process.env) {
  const directory = materialDirectory(env);
  const render = env.RENDER === 'true';
  const mount = env.PERSISTENT_DISK_PATH || '/var/data';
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
    if (handle) { await handle.close(); await unlink(probe); }
  }
  return directory;
}
