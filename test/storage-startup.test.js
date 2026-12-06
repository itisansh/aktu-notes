import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { assertDiskMount, prepareMaterialStorage } from '../src/services/storage-startup.service.js';
import { verifyRenderConfig } from '../src/scripts/check-render.js';

test('Render storage rejects missing mounts and sibling paths', () => {
  const mount = resolve(tmpdir(), 'render-disk');
  const info = `1 0 0:1 / ${mount.replace(/ /g, '\\040')} rw - ext4 /dev/disk rw`;
  assert.doesNotThrow(() => assertDiskMount(mount, join(mount, 'notes'), info));
  assert.doesNotThrow(() => assertDiskMount(`${mount}/`, join(mount, 'notes'), info));
  assert.throws(() => assertDiskMount(mount, join(mount, 'notes'), ''), /not mounted/);
  assert.throws(() => assertDiskMount(mount, `${mount}-other/notes`, info), /inside/);
});

test('verifyRenderConfig validates required production config and RESULT_NODOB_PROVIDER_URL', () => {
  const validEnv = {
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb+srv://user:pass@cluster.example/aktu-notes-app',
    BETTER_AUTH_SECRET: '0123456789abcdef0123456789abcdef',
    BETTER_AUTH_URL: 'https://api.aktunotes.itsansh.xyz',
    RESEND_API_KEY: 're_test_key',
    EMAIL_FROM: 'AKTU Notes <noreply@aktunotes.itsansh.xyz>',
    GOOGLE_CLIENT_ID: 'google-client-id',
    GOOGLE_CLIENT_SECRET: 'google-client-secret',
    UPLOAD_DIR: '/var/data/notes'
  };
  assert.doesNotThrow(() => verifyRenderConfig(validEnv));
  assert.doesNotThrow(() => verifyRenderConfig({
    ...validEnv,
    RESULT_NODOB_PROVIDER_URL: 'https://provider.example/result'
  }));
  assert.throws(
    () => verifyRenderConfig({ ...validEnv, NODE_ENV: 'development' }),
    /NODE_ENV=production/
  );
  assert.throws(
    () => verifyRenderConfig({ ...validEnv, RESULT_NODOB_PROVIDER_URL: 'http://insecure.example/result' }),
    /RESULT_NODOB_PROVIDER_URL/
  );
});

test('storage startup creates PDF directory, preserves files and removes its probe', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aktu-storage-test-'));
  try {
    const directory = join(root, 'notes');
    await prepareMaterialStorage({ NODE_ENV: 'production', UPLOAD_DIR: directory });
    await writeFile(join(directory, 'keep.pdf'), 'existing-file');
    await prepareMaterialStorage({ NODE_ENV: 'production', UPLOAD_DIR: directory });
    assert.deepEqual(await readdir(directory), ['keep.pdf']);
    await assert.rejects(prepareMaterialStorage({ NODE_ENV: 'production', UPLOAD_DIR: join(directory, 'keep.pdf', 'nested') }));
    await assert.rejects(prepareMaterialStorage({ NODE_ENV: 'production', UPLOAD_DIR: './uploads' }));
  } finally {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert.ok(basename(root).startsWith('aktu-storage-test-'));
    await rm(root, { recursive: true, force: true });
  }
});
