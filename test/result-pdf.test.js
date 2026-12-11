import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { buildResultPdfBytes } from '../src/services/result-pdf.service.js';
import {
  enforceTempPdfCapacity,
  RESULT_PDF_TTL_MS,
  sweepExpiredTempPdfs
} from '../src/services/result-temp-cleanup.service.js';
import { testConnection } from './helpers/models.js';

async function startPdfServer(options = {}) {
  const connection = testConnection();
  const app = createApp(connection, null, {}, options);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolveListen) => server.once('listening', resolveListen));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    connection,
    close: async () => {
      await new Promise((resolveClose) => server.close(resolveClose));
      await connection.close();
    }
  };
}

test('GET /api/result/no-dob/pdf returns directUrl without writing server files when AKTU link exists', async (t) => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'aktu-pdf-direct-'));
  const srv = await startPdfServer({
    tempPdfDir: tempRoot,
    env: { RESULT_NODOB_PROVIDER_URL: 'https://provider.example/check' },
    logger: { info: () => {} },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          rollNo: '9900000100001',
          name: 'SAMPLE STUDENT',
          directUrl: 'https://oneview.aktu.ac.in/WebPages/AKTU/OVEngine.aspx?enc=abc123',
          years: []
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
  });
  t.after(async () => {
    await srv.close();
    await rm(tempRoot, { recursive: true, force: true });
  });

  const badRes = await fetch(`${srv.origin}/api/result/no-dob/pdf?rollNo=123`);
  assert.equal(badRes.status, 400);

  const res = await fetch(`${srv.origin}/api/result/no-dob/pdf?rollNo=9900000100001`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.deepEqual(json, {
    directUrl: 'https://oneview.aktu.ac.in/WebPages/AKTU/OVEngine.aspx?enc=abc123',
    expiresIn: 'use now'
  });
  assert.deepEqual(await readdir(tempRoot), []);
});

test('GET /api/result/no-dob/pdf writes temp PDF only, skips MongoDB and UPLOAD_DIR, and sweeper deletes after TTL', async (t) => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'aktu-pdf-tmp-'));
  const uploadRoot = await mkdtemp(join(tmpdir(), 'aktu-notes-upload-'));
  let fakeNow = 10_000_000;

  const srv = await startPdfServer({
    tempPdfDir: tempRoot,
    now: () => fakeNow,
    env: {
      UPLOAD_DIR: uploadRoot,
      RESULT_NODOB_PROVIDER_URL: 'https://provider.example/check'
    },
    logger: { info: () => {} },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          rollNo: '9900000100001',
          enrollmentNo: '9900000100001-01',
          name: 'SAMPLE STUDENT',
          hindiName: 'आदित्य',
          fatherName: 'PARENT NAME',
          gender: 'M',
          institute: { code: '999', name: 'SAMPLE INSTITUTE' },
          course: { code: '04', name: 'B.TECH', branchCode: '10', branchName: 'COMPUTER SCIENCE AND ENGINEERING' },
          years: [
            {
              year: 1,
              session: '2024-25(REGULAR)',
              semesters: [1, 2],
              result: 'PCP',
              sgpa: 7.12,
              carryOver: ['KAS103T'],
              audit: 'Cleared',
              dateOfDeclaration: '15/06/2025',
              subjects: [
                { code: 'BAS101', name: 'Engineering Physics', type: 'Theory', credits: 4, grade: 'A', backPaper: false },
                { code: 'KAS103T', name: 'Mathematics I', type: 'Theory', credits: 4, grade: 'F', backPaper: true }
              ]
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
  });
  t.after(async () => {
    await srv.close();
    await rm(tempRoot, { recursive: true, force: true });
    await rm(uploadRoot, { recursive: true, force: true });
  });

  const res = await fetch(`${srv.origin}/api/result/no-dob/pdf?rollNo=9900000100001`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-disposition') || '', /AKTU-Result-9900000100001\.pdf/);
  assert.ok(res.headers.get('x-temp-file-expires-at'));

  const bytes = Buffer.from(await res.arrayBuffer());
  const parsedPdf = await PDFDocument.load(bytes);
  assert.ok(parsedPdf.getPageCount() >= 1);

  // Confirm zero files in UPLOAD_DIR and no results collection in Mongoose models
  assert.deepEqual(await readdir(uploadRoot), []);
  assert.equal(Object.keys(srv.connection.models).includes('Result'), false);

  const tmpFiles = await readdir(tempRoot);
  assert.equal(tmpFiles.length, 1);
  assert.match(tmpFiles[0], /^AKTU-Result-9900000100001-[a-f0-9]+\.pdf$/);

  // Sweep before TTL leaves file intact
  const sweepLogs = [];
  const earlySweep = await sweepExpiredTempPdfs({
    dir: tempRoot,
    now: Date.now() + 1000,
    logger: { info: (msg) => sweepLogs.push(msg) }
  });
  assert.equal(earlySweep.deleted, 0);
  assert.equal((await readdir(tempRoot)).length, 1);

  // Sweep past 6h TTL deletes expired file and logs only deleted count
  const expiredSweep = await sweepExpiredTempPdfs({
    dir: tempRoot,
    now: Date.now() + RESULT_PDF_TTL_MS + 1000,
    logger: { info: (msg) => sweepLogs.push(msg) }
  });
  assert.equal(expiredSweep.deleted, 1);
  assert.deepEqual(await readdir(tempRoot), []);
  assert.equal(sweepLogs[0], '[result-temp-cleanup] deleted=1');
});

test('enforceTempPdfCapacity evicts oldest PDFs and PDF rate limit blocks 6th rollNo generation in 1 hour', async (t) => {
  const capDir = await mkdtemp(join(tmpdir(), 'aktu-pdf-cap-'));
  t.after(async () => rm(capDir, { recursive: true, force: true }));

  const f1 = join(capDir, 'AKTU-Result-9900000100001-a.pdf');
  const f2 = join(capDir, 'AKTU-Result-9900000100002-b.pdf');
  await writeFile(f1, Buffer.alloc(1024, 1));
  await writeFile(f2, Buffer.alloc(1024, 2));
  await utimes(f1, new Date(1000), new Date(1000));
  await utimes(f2, new Date(2000), new Date(2000));

  const capResult = await enforceTempPdfCapacity({
    dir: capDir,
    maxFiles: 2,
    maxBytes: 2500,
    incomingBytes: 1000
  });
  assert.equal(capResult.evicted, 1);
  assert.deepEqual(await readdir(capDir), ['AKTU-Result-9900000100002-b.pdf']);

  const tempRoot = await mkdtemp(join(tmpdir(), 'aktu-pdf-rl-'));
  let fakeNow = 20_000_000;
  const srv = await startPdfServer({
    tempPdfDir: tempRoot,
    now: () => fakeNow,
    env: { RESULT_NODOB_PROVIDER_URL: 'https://provider.example/check' },
    logger: { info: () => {} },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          rollNo: '9900000100001',
          name: 'STUDENT',
          directUrl: 'https://oneview.aktu.ac.in/WebPages/AKTU/OVEngine.aspx?enc=ok',
          years: []
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
  });
  t.after(async () => {
    await srv.close();
    await rm(tempRoot, { recursive: true, force: true });
  });

  for (let i = 1; i <= 5; i += 1) {
    fakeNow += 15_000;
    const res = await fetch(`${srv.origin}/api/result/no-dob/pdf?rollNo=9900000100001`);
    assert.equal(res.status, 200, `PDF attempt ${i} should succeed`);
  }

  fakeNow += 15_000;
  const sixth = await fetch(`${srv.origin}/api/result/no-dob/pdf?rollNo=9900000100001`);
  assert.equal(sixth.status, 429);
  const body = await sixth.json();
  assert.equal(body.error, 'RATE_LIMITED');
  assert.ok(Number.isInteger(body.retryAfterSeconds) && body.retryAfterSeconds >= 1);
});

test('buildResultPdfBytes handles long sessions, DOB label, and long division strings cleanly', async () => {
  const bytes = await buildResultPdfBytes({
    rollNo: '9900000100001',
    enrollmentNo: '9900000100001-ENRL',
    name: 'LONG STUDENT NAME FOR LAYOUT CHECK',
    fatherName: 'FATHER NAME',
    gender: 'F',
    dob: '01/01/2000',
    institute: { code: '999', name: 'VERY LONG INSTITUTE NAME OF ENGINEERING AND TECHNOLOGY' },
    course: { name: 'B.TECH', branchName: 'COMPUTER SCIENCE AND ENGINEERING' },
    overall: { cgpa: 8.75, totalCreditsEarned: 88, totalCarryOvers: 0, division: 'FIRST DIVISION WITH HONOURS' },
    years: [
      {
        year: 1,
        session: '2024-25(REGULAR/CARRYOVER-EXTENDED)',
        semesters: [1, 2],
        result: 'PASS WITH GRACE',
        marksObtained: 1250,
        marksTotal: 1800,
        sgpa: 8.75,
        carryOver: [],
        subjects: []
      }
    ],
    fetchedAt: '2026-12-06T21:00:00.000Z'
  });
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
});
