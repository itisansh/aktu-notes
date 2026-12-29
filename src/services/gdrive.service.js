import { createHash, createSign, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MAX_PDF_BYTES } from './material-files.service.js';
import { HttpError } from '../utils/errors.js';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_READ_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const PDF_MIME = 'application/pdf';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const TEMP_CACHE_MAX_BYTES = 96 * 1024 * 1024;
const TRANSIENT_DRIVE_STATUSES = new Set([429, 500, 502, 503, 504]);
const TOKEN_TIMEOUT_MS = 15_000;
const MEDIA_HEADER_TIMEOUT_MS = 30_000;

function sleepWithSignal(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason || new Error('Aborted'));
    };
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function createTimeoutError() {
  return new DOMException('The operation was aborted due to timeout', 'TimeoutError');
}

async function fetchWithMediaHeaderTimeout(fetchImpl, url, init, headers, timeoutMs) {
  if (!init.signal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(createTimeoutError()), timeoutMs);
    try {
      return await fetchImpl(url, { ...init, headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  // Preserve exact init.signal reference equality when the caller supplies a signal,
  // while still bounding header wait and clearing the timer before body streaming.
  let timer;
  let timedOut = false;
  const fetchPromise = Promise.resolve().then(() => fetchImpl(url, { ...init, headers, signal: init.signal }));
  try {
    return await Promise.race([
      fetchPromise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(createTimeoutError());
        }, timeoutMs);
      })
    ]);
  } catch (err) {
    if (timedOut) {
      fetchPromise
        .then(lateRes => lateRes?.body?.cancel?.().catch(() => {}))
        .catch(() => {});
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function base64Url(input) {
  return Buffer.from(input).toString('base64url');
}

export function parseServiceAccount(env = process.env) {
  const rawJson = typeof env.GDRIVE_SERVICE_ACCOUNT_JSON === 'string' ? env.GDRIVE_SERVICE_ACCOUNT_JSON.trim() : '';
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{') ? rawJson : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded);
      if (parsed?.client_email && parsed?.private_key) {
        return {
          clientEmail: String(parsed.client_email).trim(),
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n')
        };
      }
    } catch {
      return null;
    }
  }
  const clientEmail = typeof env.GDRIVE_SERVICE_ACCOUNT_EMAIL === 'string' ? env.GDRIVE_SERVICE_ACCOUNT_EMAIL.trim() : '';
  const privateKey = typeof env.GDRIVE_SERVICE_ACCOUNT_PRIVATE_KEY === 'string'
    ? env.GDRIVE_SERVICE_ACCOUNT_PRIVATE_KEY.replace(/\\n/g, '\n').trim()
    : '';
  if (clientEmail && privateKey) {
    return { clientEmail, privateKey };
  }
  return null;
}

function parseOAuthCredentials(env = process.env) {
  const clientId = typeof env.GDRIVE_OAUTH_CLIENT_ID === 'string' ? env.GDRIVE_OAUTH_CLIENT_ID.trim() : '';
  const clientSecret = typeof env.GDRIVE_OAUTH_CLIENT_SECRET === 'string' ? env.GDRIVE_OAUTH_CLIENT_SECRET.trim() : '';
  const refreshToken = typeof env.GDRIVE_OAUTH_REFRESH_TOKEN === 'string' ? env.GDRIVE_OAUTH_REFRESH_TOKEN.trim() : '';
  if (clientId && clientSecret && refreshToken) {
    return { clientId, clientSecret, refreshToken };
  }
  return null;
}

/**
 * Returns whether Google Drive credentials and root folder ID are configured.
 */
export function isDriveConfigured(env = process.env) {
  const hasRoot = Boolean(typeof env.GDRIVE_ROOT_FOLDER_ID === 'string' && env.GDRIVE_ROOT_FOLDER_ID.trim());
  return Boolean((hasRoot || env.STORAGE_MODE === 'gdrive') && (parseServiceAccount(env) || parseOAuthCredentials(env)));
}

function buildServiceAccountJwt(sa, scope = DRIVE_READ_SCOPE) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(JSON.stringify({
    iss: sa.clientEmail,
    scope,
    aud: OAUTH_TOKEN_URL,
    iat: now,
    exp: now + 3600
  }));
  const unsigned = `${header}.${claim}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer.sign(sa.privateKey).toString('base64url');
  return `${unsigned}.${signature}`;
}

/**
 * Creates a lightweight Google Drive API v3 client using Node built-in crypto and fetch.
 */
export function createDriveClient(env = process.env, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const serviceAccount = options.serviceAccount ?? parseServiceAccount(env);
  const oauth = options.oauth ?? parseOAuthCredentials(env);
  const preferOAuth = Boolean(options.preferOAuth);
  const scope = options.scope || DRIVE_READ_SCOPE;
  const tempRoot = options.tempDir || join(tmpdir(), 'aktu-gdrive-cache');

  let cachedToken = null;
  let tokenExpiresAt = 0;
  let inflightToken = null;
  const inflightDownloads = new Map();

  async function exchangeToken() {
    let body;
    if ((preferOAuth || !serviceAccount) && oauth) {
      body = new URLSearchParams({
        client_id: oauth.clientId,
        client_secret: oauth.clientSecret,
        refresh_token: oauth.refreshToken,
        grant_type: 'refresh_token'
      });
    } else if (serviceAccount) {
      body = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: buildServiceAccountJwt(serviceAccount, scope)
      });
    } else {
      throw new HttpError(503, 'Google Drive credentials are not configured.');
    }

    const res = await fetchImpl(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.access_token) {
      throw new HttpError(503, 'Google Drive authentication failed.');
    }
    const expiresIn = Math.max(60, Number(data.expires_in) || 3600);
    cachedToken = data.access_token;
    tokenExpiresAt = Date.now() + (expiresIn - 60) * 1000;
    return cachedToken;
  }

  async function getAccessToken() {
    if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;
    if (!inflightToken) {
      inflightToken = exchangeToken().finally(() => { inflightToken = null; });
    }
    return inflightToken;
  }

  async function driveFetch(url, init = {}) {
    const method = String(init.method || 'GET').toUpperCase();
    const isMedia = String(url).includes('alt=media');
    const isUpload = String(url).includes('uploadType=');
    const timeoutMs = isUpload ? 120_000 : isMedia ? MEDIA_HEADER_TIMEOUT_MS : 25_000;
    const maxAttempts = method === 'GET' ? 3 : 1;

    const attemptOnce = async () => {
      const headers = new Headers(init.headers || {});
      headers.set('Authorization', 'Bearer ' + (await getAccessToken()));
      if (isMedia) {
        return fetchWithMediaHeaderTimeout(fetchImpl, url, init, headers, timeoutMs);
      }
      const signal = init.signal || AbortSignal.timeout(timeoutMs);
      return fetchImpl(url, { ...init, headers, signal });
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let res = await attemptOnce();
      if (res.status === 401) {
        await res.body?.cancel?.().catch(() => {});
        cachedToken = null;
        tokenExpiresAt = 0;
        res = await attemptOnce();
      }
      if (TRANSIENT_DRIVE_STATUSES.has(res.status) && attempt < maxAttempts) {
        await res.body?.cancel?.().catch(() => {});
        const backoffMs = Math.min(2_000, 250 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 150);
        await sleepWithSignal(backoffMs, init.signal);
        continue;
      }
      return res;
    }
  }

  async function listFolderChildren(folderId) {
    const items = await listByQuery(
      `'${String(folderId).replace(/'/g, "\\'")}' in parents and trashed = false`,
      'nextPageToken,files(id,name,mimeType,size,md5Checksum,modifiedTime,parents)'
    );
    return items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }

  async function listByQuery(q, fields) {
    const items = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({
        q,
        fields,
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true'
      });
      if (pageToken) params.set('pageToken', pageToken);
      const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`);
      if (!res.ok) {
        throw new HttpError(502, `Could not list Google Drive files (${res.status}).`);
      }
      const data = await res.json();
      if (Array.isArray(data.files)) items.push(...data.files);
      pageToken = data.nextPageToken || '';
    } while (pageToken);
    return items;
  }

  async function listDriveTree(rootFolderId, { ignoreFolders = ['_sync-brain', '_staging'] } = {}) {
    const ignoreSet = new Set(ignoreFolders.map(name => String(name).toLowerCase()));
    const [rawFolders, rawPdfs] = await Promise.all([
      listByQuery(
        `mimeType = '${FOLDER_MIME}' and trashed = false`,
        'nextPageToken,files(id,name,parents)'
      ),
      listByQuery(
        `mimeType = '${PDF_MIME}' and trashed = false`,
        'nextPageToken,files(id,name,parents,size,md5Checksum,modifiedTime)'
      )
    ]);

    // Build parent -> children map scoped strictly to descendants of rootFolderId in memory.
    const childrenByParent = new Map();
    for (const folder of rawFolders) {
      const name = String(folder.name || '').trim();
      if (!name || name.startsWith('.') || name.startsWith('~$') || name.startsWith('_') || ignoreSet.has(name.toLowerCase())) {
        continue;
      }
      for (const parentId of folder.parents || []) {
        if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, []);
        childrenByParent.get(parentId).push({ id: folder.id, name });
      }
    }

    const pathByFolderId = new Map([[rootFolderId, []]]);
    const folders = [];
    const queue = [rootFolderId];
    for (let head = 0; head < queue.length; head++) {
      const currentId = queue[head];
      const prefixParts = pathByFolderId.get(currentId);
      const children = (childrenByParent.get(currentId) || []).sort((a, b) => a.name.localeCompare(b.name));
      for (const child of children) {
        if (pathByFolderId.has(child.id)) continue;
        const nextParts = [...prefixParts, child.name];
        pathByFolderId.set(child.id, nextParts);
        folders.push({ id: child.id, path: nextParts.join('/') });
        queue.push(child.id);
      }
    }

    const files = [];
    for (const item of rawPdfs) {
      const name = String(item.name || '').trim();
      if (!name || name.startsWith('.') || name.startsWith('~$')) continue;
      const parentParts = (item.parents || []).map(pid => pathByFolderId.get(pid)).find(Boolean);
      if (!parentParts) continue;
      files.push({
        driveFileId: item.id,
        name,
        drivePath: [...parentParts, name].join('/'),
        size: item.size !== undefined ? Number(item.size) : undefined,
        md5Checksum: item.md5Checksum ? String(item.md5Checksum).toLowerCase() : undefined,
        modifiedTime: item.modifiedTime ? new Date(item.modifiedTime) : undefined
      });
    }

    files.sort((a, b) => a.drivePath.localeCompare(b.drivePath));
    folders.sort((a, b) => a.path.localeCompare(b.path));
    return { files, folders };
  }

  async function getFileStream(fileId, { rangeHeader, signal } = {}) {
    const headers = {};
    if (rangeHeader) headers.Range = rangeHeader;
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      { headers, signal }
    );
    if (res.status === 404) {
      await res.body?.cancel?.().catch(() => {});
      throw new HttpError(404, 'PDF unavailable');
    }
    if (res.status === 416) {
      await res.body?.cancel?.().catch(() => {});
      throw new HttpError(416, 'Requested range not satisfiable');
    }
    if (res.status === 403 || res.status === 429) {
      await res.body?.cancel?.().catch(() => {});
      throw new HttpError(503, 'PDF temporarily rate-limited. Please try again in a moment.');
    }
    if (!res.ok && res.status !== 206) {
      await res.body?.cancel?.().catch(() => {});
      throw new HttpError(502, `Google Drive download failed (${res.status}).`);
    }
    return {
      status: res.status,
      contentType: res.headers.get('content-type') || PDF_MIME,
      contentLength: res.headers.get('content-length'),
      contentRange: res.headers.get('content-range'),
      body: res.body
    };
  }

  async function fetchFileBuffer(fileId, maxBytes = MAX_PDF_BYTES) {
    const streamRes = await getFileStream(fileId, { signal: AbortSignal.timeout(60_000) });
    const declared = Number(streamRes.contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await streamRes.body?.cancel?.().catch(() => {});
      throw new HttpError(413, `PDF exceeds ${Math.round(maxBytes / (1024 * 1024))} MiB limit.`);
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of Readable.fromWeb(streamRes.body)) {
      total += chunk.length;
      if (total > maxBytes) {
        throw new HttpError(413, `PDF exceeds ${Math.round(maxBytes / (1024 * 1024))} MiB limit.`);
      }
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, total);
  }

  async function pruneTempCache(reserveBytes = 0) {
    const entries = await readdir(tempRoot, { withFileTypes: true }).catch(() => []);
    const files = [];
    let total = 0;
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.pdf')) continue;
      const full = join(tempRoot, entry.name);
      const info = await stat(full).catch(() => null);
      if (!info) continue;
      total += info.size;
      files.push({ full, size: info.size, mtimeMs: info.mtimeMs });
    }
    files.sort((a, b) => a.mtimeMs - b.mtimeMs);
    while (total + reserveBytes > TEMP_CACHE_MAX_BYTES && files.length > 0) {
      const oldest = files.shift();
      await rm(oldest.full, { force: true }).catch(() => {});
      total -= oldest.size;
    }
  }

  async function downloadToTempFile(fileId, contentHash) {
    const key = /^[a-f\d]{64}$/i.test(contentHash || '')
      ? contentHash.toLowerCase()
      : createHash('sha256').update(String(fileId)).digest('hex');
    const target = join(tempRoot, `${key}.pdf`);
    const existing = await stat(target).catch(() => null);
    if (existing?.isFile() && existing.size > 0) {
      const now = new Date();
      await utimes(target, now, now).catch(() => {});
      return target;
    }

    if (inflightDownloads.has(key)) return inflightDownloads.get(key);
    const task = (async () => {
      await mkdir(tempRoot, { recursive: true });
      const part = `${target}.${randomUUID()}.tmp`;
      try {
        const streamRes = await getFileStream(fileId, { signal: AbortSignal.timeout(60_000) });
        const declared = Number(streamRes.contentLength);
        const maxMiB = Math.round(MAX_PDF_BYTES / (1024 * 1024));
        if (Number.isFinite(declared) && declared > MAX_PDF_BYTES) {
          await streamRes.body?.cancel?.().catch(() => {});
          throw new HttpError(413, `PDF exceeds ${maxMiB} MiB limit.`);
        }
        await pruneTempCache(Number.isFinite(declared) && declared > 0 ? declared : 0);
        let writtenBytes = 0;
        const sizeGuard = new Transform({
          transform(chunk, _encoding, callback) {
            writtenBytes += chunk.length;
            if (writtenBytes > MAX_PDF_BYTES) {
              callback(new HttpError(413, `PDF exceeds ${maxMiB} MiB limit.`));
              return;
            }
            callback(null, chunk);
          }
        });
        await pipeline(Readable.fromWeb(streamRes.body), sizeGuard, createWriteStream(part));
        await rename(part, target);
        return target;
      } catch (err) {
        await rm(part, { force: true }).catch(() => {});
        throw err;
      }
    })().finally(() => inflightDownloads.delete(key));

    inflightDownloads.set(key, task);
    return task;
  }

  async function ensureFolder(name, parentId) {
    const escaped = String(name).replace(/'/g, "\\'");
    const params = new URLSearchParams({
      q: `'${String(parentId).replace(/'/g, "\\'")}' in parents and name = '${escaped}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
      fields: 'files(id,name)',
      pageSize: '10',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true'
    });
    const listRes = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`);
    if (!listRes.ok) throw new HttpError(502, `Could not query Drive folder (${listRes.status}).`);
    const found = (await listRes.json())?.files?.[0];
    if (found?.id) return found.id;

    const createRes = await driveFetch(`${DRIVE_API_BASE}/files?supportsAllDrives=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] })
    });
    if (!createRes.ok) throw new HttpError(502, `Could not create Drive folder (${createRes.status}).`);
    return (await createRes.json()).id;
  }

  async function uploadOrUpdateFile({ name, parentId, bytes, mimeType = PDF_MIME, existingFileId }) {
    const boundary = `aktu_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const metadata = existingFileId ? { name } : { name, parents: [parentId] };
    const head = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
    );
    const tail = Buffer.from(`\r\n--${boundary}--`);
    const body = Buffer.concat([head, bytes, tail]);
    const url = existingFileId
      ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&supportsAllDrives=true&fields=id,name,size,md5Checksum,modifiedTime`
      : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,size,md5Checksum,modifiedTime`;
    const res = await driveFetch(url, {
      method: existingFileId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new HttpError(502, `Google Drive upload failed (${res.status}): ${text.slice(0, 200)}`);
    }
    return res.json();
  }

  function invalidateToken() {
    cachedToken = null;
    tokenExpiresAt = 0;
  }

  return {
    getAccessToken,
    invalidateToken,
    listFolderChildren,
    listDriveTree,
    getFileStream,
    fetchFileBuffer,
    downloadToTempFile,
    ensureFolder,
    uploadOrUpdateFile
  };
}
