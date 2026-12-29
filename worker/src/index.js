const PDF_ROUTE_RE = /^\/api\/materials\/([a-f\d]{24})\/(file|export)$/i;
const PUBLIC_CACHEABLE_RE = /^\/api\/(?:subjects|sources|announcements|developer-notices|app-config)$|^\/api\/materials\/[a-f\d]{24}\/preview\/[a-f\d]{64}\/[1-9]\d{0,3}$/i;
const SHA256_RE = /^[a-f\d]{64}$/i;
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const MAX_CACHEABLE_BYTES = 25 * 1024 * 1024;

function jsonError(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function isModernAppClient(request) {
  const ver = String(request.headers.get('X-App-Version') || '').trim();
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(ver);
  if (!match) return false;
  const [, major, minor, patch] = match.map(Number);
  return major > 1 || (major === 1 && (minor > 0 || patch >= 4));
}

function buildClientPdfHeaders({ contentDisposition, contentLength, contentRange, contentHash, cacheStatus }) {
  const headers = new Headers({
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition || 'inline; filename="study-material.pdf"',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox',
    'Accept-Ranges': 'bytes',
    'X-PDF-Cache': cacheStatus
  });
  if (contentLength) headers.set('Content-Length', String(contentLength));
  if (contentRange) headers.set('Content-Range', contentRange);
  if (SHA256_RE.test(contentHash || '')) headers.set('ETag', `"${contentHash}"`);
  return headers;
}

function isPublicCacheableResponse(res) {
  if (res.status !== 200 || res.headers.has('set-cookie')) return false;
  const cc = String(res.headers.get('cache-control') || '').toLowerCase();
  return cc.includes('public') && !cc.includes('private') && !cc.includes('no-store');
}

async function authorizeWithRender(env, request, materialId, action, forceRefreshToken = false) {
  const origin = String(env.RENDER_ORIGIN || '').replace(/\/+$/, '');
  const headers = new Headers({
    'Content-Type': 'application/json',
    'X-Worker-Secret': env.WORKER_SHARED_SECRET || ''
  });
  const cookie = request.headers.get('Cookie');
  if (cookie) headers.set('Cookie', cookie);
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) headers.set('X-Client-Ip', clientIp);

  return fetch(`${origin}/api/internal/materials/${materialId}/authorize`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, forceRefreshToken }),
    redirect: 'error'
  });
}

async function fetchFromDrive(driveFileId, accessToken, rangeHeader) {
  const headers = new Headers({ Authorization: `Bearer ${accessToken}` });
  if (rangeHeader) headers.set('Range', rangeHeader);

  return fetch(
    `${DRIVE_API_BASE}/${encodeURIComponent(driveFileId)}?alt=media&supportsAllDrives=true`,
    { method: 'GET', headers, redirect: 'follow' }
  );
}

async function handlePdfRequest(request, env, ctx, url, materialId, action) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonError(405, 'Method not allowed');
  }

  let authRes;
  try {
    authRes = await authorizeWithRender(env, request, materialId, action, false);
  } catch {
    return jsonError(502, 'Unable to verify study material access.');
  }

  if (!authRes.ok) {
    return new Response(authRes.body, {
      status: authRes.status,
      headers: {
        'Content-Type': authRes.headers.get('Content-Type') || 'application/json',
        'Cache-Control': 'no-store',
        ...(authRes.headers.get('Retry-After') ? { 'Retry-After': authRes.headers.get('Retry-After') } : {})
      }
    });
  }

  const authData = await authRes.json();

  if (authData.storageProvider !== 'gdrive' || !authData.driveFileId) {
    return proxyToRender(request, env, ctx, url, false);
  }

  const requestedRange = isModernAppClient(request) ? request.headers.get('Range') : null;
  const hasValidHash = SHA256_RE.test(authData.contentHash || '');
  const cache = caches.default;
  const cacheKey = hasValidHash
    ? new Request(`https://cache.aktunotes.internal/pdf/${authData.contentHash.toLowerCase()}`, { method: 'GET' })
    : null;

  if (cacheKey && !requestedRange) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = buildClientPdfHeaders({
        contentDisposition: authData.contentDisposition,
        contentLength: cached.headers.get('Content-Length') || authData.size,
        contentHash: authData.contentHash,
        cacheStatus: 'HIT'
      });
      return new Response(request.method === 'HEAD' ? null : cached.body, { status: 200, headers });
    }
  }

  let driveRes = await fetchFromDrive(authData.driveFileId, authData.driveAccessToken, requestedRange);
  if (driveRes.status === 401) {
    await driveRes.body?.cancel?.().catch(() => {});
    const retryAuth = await authorizeWithRender(env, request, materialId, action, true);
    if (!retryAuth.ok) return jsonError(503, 'PDF temporarily unavailable. Try again.');
    const refreshed = await retryAuth.json();
    driveRes = await fetchFromDrive(authData.driveFileId, refreshed.driveAccessToken, requestedRange);
  }

  if (driveRes.status === 404) {
    await driveRes.body?.cancel?.().catch(() => {});
    return jsonError(404, 'PDF unavailable');
  }
  if (driveRes.status === 403 || driveRes.status === 429) {
    await driveRes.body?.cancel?.().catch(() => {});
    return jsonError(503, 'PDF temporarily rate-limited. Please try again in a moment.');
  }
  if (!driveRes.ok && driveRes.status !== 206) {
    await driveRes.body?.cancel?.().catch(() => {});
    return jsonError(502, 'PDF download failed.');
  }

  const upstreamType = String(driveRes.headers.get('Content-Type') || '').toLowerCase();
  if (upstreamType.includes('text/html')) {
    await driveRes.body?.cancel?.().catch(() => {});
    return jsonError(502, 'Upstream returned invalid PDF payload.');
  }

  const upstreamLength = driveRes.headers.get('Content-Length');
  const numericLength = Number(upstreamLength || authData.size || 0);
  const clientHeaders = buildClientPdfHeaders({
    contentDisposition: authData.contentDisposition,
    contentLength: upstreamLength || (driveRes.status === 200 ? authData.size : null),
    contentRange: driveRes.headers.get('Content-Range'),
    contentHash: authData.contentHash,
    cacheStatus: 'MISS'
  });

  if (request.method === 'HEAD') {
    await driveRes.body?.cancel?.().catch(() => {});
    return new Response(null, { status: driveRes.status, headers: clientHeaders });
  }

  if (cacheKey && driveRes.status === 200 && driveRes.body && numericLength > 0 && numericLength <= MAX_CACHEABLE_BYTES) {
    const [clientStream, cacheStream] = driveRes.body.tee();
    const cacheHeaders = new Headers({
      'Content-Type': 'application/pdf',
      'Cache-Control': 'public, max-age=604800, immutable'
    });
    if (upstreamLength) cacheHeaders.set('Content-Length', upstreamLength);

    ctx.waitUntil(
      cache.put(cacheKey, new Response(cacheStream, { status: 200, headers: cacheHeaders })).catch(() => {})
    );
    return new Response(clientStream, { status: 200, headers: clientHeaders });
  }

  return new Response(driveRes.body, { status: driveRes.status, headers: clientHeaders });
}

async function proxyToRender(request, env, ctx, url, allowEdgeCache) {
  const origin = String(env.RENDER_ORIGIN || '').replace(/\/+$/, '');
  const cache = caches.default;
  const shouldCache = allowEdgeCache
    && request.method === 'GET'
    && PUBLIC_CACHEABLE_RE.test(url.pathname)
    && !url.searchParams.has('q');

  const cacheKey = shouldCache
    ? new Request(`https://cache.aktunotes.internal/api${url.pathname}${url.search}`, { method: 'GET' })
    : null;

  if (cacheKey) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const etag = cached.headers.get('etag');
      const inm = String(request.headers.get('If-None-Match') || '').trim();
      if (etag && (inm === etag || inm === `W/${etag}`)) {
        return new Response(null, { status: 304, headers: { ETag: etag, 'X-Edge-Cache': 'HIT' } });
      }
      const hitHeaders = new Headers(cached.headers);
      hitHeaders.set('X-Edge-Cache', 'HIT');
      return new Response(cached.body, { status: cached.status, headers: hitHeaders });
    }
  }

  const originUrl = new URL(url.pathname + url.search, origin);
  const fwdHeaders = new Headers(request.headers);
  fwdHeaders.delete('host');
  fwdHeaders.set('X-Forwarded-Host', url.host);
  fwdHeaders.set('X-Forwarded-Proto', 'https');
  fwdHeaders.set('X-Worker-Secret', env.WORKER_SHARED_SECRET || '');
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) fwdHeaders.set('X-Client-Ip', clientIp);
  else fwdHeaders.delete('X-Client-Ip');

  const originRes = await fetch(originUrl.toString(), {
    method: request.method,
    headers: fwdHeaders,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    redirect: 'manual' // Preserve OAuth 302 redirects and Set-Cookie headers verbatim
  });

  if (cacheKey && originRes.body && isPublicCacheableResponse(originRes)) {
    const [clientStream, cacheStream] = originRes.body.tee();
    const clientHeaders = new Headers(originRes.headers);
    clientHeaders.set('X-Edge-Cache', 'MISS');

    const cacheHeaders = new Headers(originRes.headers);
    cacheHeaders.delete('set-cookie');
    ctx.waitUntil(
      cache.put(cacheKey, new Response(cacheStream, { status: 200, headers: cacheHeaders })).catch(() => {})
    );
    return new Response(clientStream, { status: 200, headers: clientHeaders });
  }

  return originRes;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pdfMatch = PDF_ROUTE_RE.exec(url.pathname);
    if (pdfMatch) {
      return handlePdfRequest(request, env, ctx, url, pdfMatch[1], pdfMatch[2].toLowerCase());
    }
    return proxyToRender(request, env, ctx, url, true);
  },

  async scheduled(_event, env, ctx) {
    const origin = String(env.RENDER_ORIGIN || '').replace(/\/+$/, '');
    if (!origin) return;
    ctx.waitUntil(
      fetch(`${origin}/health`, { method: 'GET', headers: { 'User-Agent': 'aktu-notes-keepalive' } }).catch(() => {})
    );
  }
};
