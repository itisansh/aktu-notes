import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ResultHistoryStore } from '../mobile/services/result-history-model.ts';
import {
  getNoDobMode,
  OFFICIAL_ERP_URL,
  OFFICIAL_ONEVIEW_URL,
  parseResultApiError,
  ResultApiError,
  sanitizeResultHealth,
  sanitizeResultPayload
} from '../mobile/services/result-api-helpers.ts';
import {
  buildResultPdfFilename,
  classifyResultPdfResponse,
  formatTempPdfExpiryBanner,
  readHeaderCaseInsensitive
} from '../mobile/services/result-pdf-helpers.ts';
import {
  deriveCurrentYear,
  formatCourseBranchLabel,
  formatInstituteLabel,
  formatTargetCgpaMessage,
  hasNullSubjectMarks,
  RESULT_DISCLAIMER,
  resultStatusTone
} from '../mobile/services/result-detail.ts';
import {
  formatUserFacingResultError,
  maskDob,
  ResultDobStore,
  sanitizeDobInput,
  validateDob
} from '../mobile/services/result-dob.ts';
import {
  buildAktuPrefillScript,
  formatPortalHostLabel,
  isOfficialAktuPortalUrl,
  isSafeWebViewNavigationUrl,
  parsePortalBridgeMessage
} from '../mobile/services/result-portal.ts';
import { requiredSgpaForTarget, sgpaTrend } from '../mobile/services/result-calc.ts';

function sqlAdapter(db) {
  return {
    exec: async (sql) => {
      db.exec(sql);
    },
    run: async (sql, args = []) => db.prepare(sql).run(...args),
    all: async (sql, args = []) => db.prepare(sql).all(...args)
  };
}

test('ResultHistoryStore persists at most 3 valid recent roll numbers on-device and clears cleanly', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());

  const store = new ResultHistoryStore(sqlAdapter(db));
  await store.saveRecentRoll('123');
  assert.deepEqual(await store.listRecentRolls(), []);

  await store.saveRecentRoll('2400540100001', 1000);
  await store.saveRecentRoll('2400540100002', 2000);
  await store.saveRecentRoll('2400540100003', 3000);
  await store.saveRecentRoll('2400540100004', 4000);

  assert.deepEqual(await store.listRecentRolls(), [
    '2400540100004',
    '2400540100003',
    '2400540100002'
  ]);

  await store.saveRecentRoll('2400540100002', 5000);
  assert.deepEqual(await store.listRecentRolls(), [
    '2400540100002',
    '2400540100004',
    '2400540100003'
  ]);

  await store.clearRecentRolls();
  assert.deepEqual(await store.listRecentRolls(), []);
});

test('parseResultApiError formats 429 retryAfterSeconds, 502 provider down, and official portal URLs', () => {
  const err429 = parseResultApiError(
    429,
    { error: 'RATE_LIMITED', message: 'Too many requests', retryAfterSeconds: 8 },
    'Fallback'
  );
  assert.equal(err429.status, 429);
  assert.equal(err429.code, 'RATE_LIMITED');
  assert.equal(err429.retryAfterSeconds, 8);
  assert.match(err429.message, /8s/);

  const err502 = parseResultApiError(
    502,
    { error: 'PROVIDER_DOWN', message: 'No-DOB provider is down. Try official View Result above.' },
    'Fallback'
  );
  assert.equal(err502.status, 502);
  assert.equal(err502.code, 'PROVIDER_DOWN');

  assert.equal(OFFICIAL_ONEVIEW_URL, 'https://oneview.aktu.ac.in/WebPages/AKTU/OneView.aspx');
  assert.equal(OFFICIAL_ERP_URL, 'https://erp.aktu.ac.in/WebPages/OneView/OneView.aspx');

  assert.equal(getNoDobMode(null), 'coming-soon');
  assert.equal(
    getNoDobMode({ official: 'unknown', noDobProvider: 'not-configured', providerUrlConfigured: false }),
    'coming-soon'
  );
  assert.equal(
    getNoDobMode({ official: 'unknown', noDobProvider: 'up', providerUrlConfigured: true }),
    'live'
  );
  assert.equal(
    getNoDobMode({ official: 'unknown', noDobProvider: 'down', providerUrlConfigured: true }),
    'down'
  );
});

test('result PDF helpers handle filename, case-insensitive headers, directUrl vs binary PDF, and 429 errors', () => {
  assert.equal(buildResultPdfFilename(' 2400540100043 '), 'AKTU-Result-2400540100043.pdf');
  assert.equal(
    readHeaderCaseInsensitive({ 'Content-Type': 'application/pdf', 'X-Temp-File-Expires-At': '2026-12-07T03:00:00Z' }, 'x-temp-file-expires-at'),
    '2026-12-07T03:00:00Z'
  );

  const direct = classifyResultPdfResponse({
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    bodyText: JSON.stringify({ directUrl: 'https://oneview.aktu.ac.in/OVEngine.aspx?enc=abc', expiresIn: 'use now' })
  });
  assert.deepEqual(direct, {
    kind: 'direct',
    directUrl: 'https://oneview.aktu.ac.in/OVEngine.aspx?enc=abc',
    expiresIn: 'use now'
  });

  const tempPdf = classifyResultPdfResponse({
    status: 200,
    headers: { 'content-type': 'application/pdf', 'X-Temp-File-Expires-At': '2026-12-07T03:00:00.000Z' }
  });
  assert.deepEqual(tempPdf, {
    kind: 'temp-pdf',
    expiresAt: '2026-12-07T03:00:00.000Z'
  });

  assert.throws(
    () =>
      classifyResultPdfResponse({
        status: 429,
        headers: { 'Content-Type': 'application/json' },
        bodyText: JSON.stringify({ error: 'RATE_LIMITED', message: 'PDF limit reached', retryAfterSeconds: 45 })
      }),
    (err) => err instanceof ResultApiError && err.status === 429 && err.retryAfterSeconds === 45
  );

  assert.throws(
    () =>
      classifyResultPdfResponse({
        status: 200,
        headers: { 'Content-Type': 'text/html' },
        bodyText: '<html>not a pdf</html>'
      }),
    (err) => err instanceof ResultApiError && err.code === 'INVALID_PDF_RESPONSE'
  );

  assert.match(formatTempPdfExpiryBanner('2026-12-07T03:00:00.000Z'), /Server copy expires in 6h/);
  assert.equal(formatTempPdfExpiryBanner(null), 'Server copy expires in 6h — save it to your phone now');
});

test('detail-view helpers format labels, status tones, target planner guidance, and never show percentage', () => {
  assert.equal(deriveCurrentYear([{ year: 1 }, { year: 3 }, { year: 2 }]), 3);
  assert.equal(deriveCurrentYear([]), null);

  assert.equal(formatInstituteLabel({ code: '054', name: 'ABES Institute' }), '(054) ABES Institute');
  assert.equal(formatInstituteLabel({ code: null, name: 'ABES Institute' }), 'ABES Institute');
  assert.equal(formatCourseBranchLabel({ code: '04', name: 'B.TECH', branchCode: '10', branchName: 'CSE' }), 'B.TECH · CSE');

  assert.equal(resultStatusTone('PASS'), 'pass');
  assert.equal(resultStatusTone('PCP'), 'warning');
  assert.equal(resultStatusTone('PWG'), 'warning');
  assert.equal(resultStatusTone('CP'), 'danger');
  assert.equal(resultStatusTone(null), 'neutral');

  assert.equal(hasNullSubjectMarks([{ internal: null, external: null, total: null }]), true);
  assert.equal(hasNullSubjectMarks([{ internal: 20, external: 45, total: 65 }]), false);

  const reachable = requiredSgpaForTarget(7.0, 44, 7.5, 22);
  assert.equal(formatTargetCgpaMessage(reachable), 'You need 8.50 SGPA next sem to reach 7.5 overall');

  const impossible = requiredSgpaForTarget(5.0, 100, 8.0, 22);
  assert.equal(formatTargetCgpaMessage(impossible), 'Not possible in one semester');

  const already = requiredSgpaForTarget(8.2, 60, 8.0, 22);
  assert.equal(formatTargetCgpaMessage(already), 'Already reached (8.0)');

  assert.match(RESULT_DISCLAIMER, /oneview\.aktu\.ac\.in/);

  // Verify no percentage calculation or display crept into Phase 5 result UI/helpers
  const uiFiles = [
    'mobile/components/result/StudentHeaderCard.tsx',
    'mobile/components/result/SubjectTable.tsx',
    'mobile/components/result/YearCard.tsx',
    'mobile/components/result/SgpaTrend.tsx',
    'mobile/components/result/ResultPdfModal.tsx',
    'mobile/services/result-detail.ts',
    'mobile/services/result-pdf-helpers.ts',
    'mobile/services/result-pdf.ts'
  ];
  for (const relPath of uiFiles) {
    const content = fs.readFileSync(path.resolve(relPath), 'utf8');
    assert.equal(/\bpercent(age)?\b/i.test(content), false, `Found percentage reference in ${relPath}`);
  }

  const equalTrend = sgpaTrend([
    {
      year: 1,
      session: '2024-25',
      semesters: [1, 2],
      result: 'PASS',
      marksObtained: null,
      marksTotal: null,
      sgpa: 8.0,
      cgpa: 8.0,
      carryOver: [],
      audit: null,
      dateOfDeclaration: null,
      subjects: []
    },
    {
      year: 2,
      session: '2025-26',
      semesters: [3, 4],
      result: 'PASS',
      marksObtained: null,
      marksTotal: null,
      sgpa: 8.0,
      cgpa: 8.0,
      carryOver: [],
      audit: null,
      dateOfDeclaration: null,
      subjects: []
    }
  ]);
  assert.equal(equalTrend.points.length, 2);
  assert.equal(equalTrend.best?.sgpa, equalTrend.worst?.sgpa);
});

test('DOB helpers sanitize, validate calendar dates, mask logs, and never leak backend terms', async () => {
  assert.equal(sanitizeDobInput('14a08b200599'), '14/08/2005');
  assert.equal(sanitizeDobInput('1408'), '14/08');
  assert.equal(sanitizeDobInput(null), '');

  const refNow = new Date('2026-12-08T00:00:00Z');
  assert.equal(validateDob('14/08/2005', refNow).valid, true);
  assert.equal(validateDob('29/02/2004', refNow).valid, true);
  assert.equal(validateDob('29/02/2005', refNow).valid, false);
  assert.equal(validateDob('31/04/2005', refNow).valid, false);
  assert.equal(validateDob('09/12/2026', refNow).valid, false);
  assert.equal(validateDob('01/01/1940', refNow).valid, false);

  assert.equal(maskDob('14/08/2005'), '**/**/2005');
  assert.equal(maskDob('bad-date'), '**/**/****');

  const memory = new Map();
  const store = new ResultDobStore({
    getItemAsync: async (k) => memory.get(k) ?? null,
    setItemAsync: async (k, v) => {
      memory.set(k, v);
    },
    deleteItemAsync: async (k) => {
      memory.delete(k);
    }
  });
  assert.equal(await store.loadDob(), '');
  assert.equal((await store.saveDob('31/02/2005')).saved, false);
  assert.deepEqual(await store.saveDob('14/08/2005'), { saved: true, dob: '14/08/2005', error: null });
  assert.equal(await store.loadDob(), '14/08/2005');
  await store.clearDob();
  assert.equal(await store.loadDob(), '');

  const failingStore = new ResultDobStore({
    getItemAsync: async () => {
      throw new Error('keychain locked');
    },
    setItemAsync: async () => {
      throw new Error('keychain locked');
    },
    deleteItemAsync: async () => {
      throw new Error('keychain locked');
    }
  });
  assert.equal(await failingStore.loadDob(), '');
  assert.equal((await failingStore.saveDob('14/08/2005')).saved, false);
  await failingStore.clearDob();

  const opaque502 = formatUserFacingResultError(
    new ResultApiError(502, 'PROVIDER_DOWN', 'No-DOB provider is down. Try official View Result above.')
  );
  assert.equal(/provider|no-dob/i.test(opaque502), false);
  assert.match(opaque502, /AKTU Result Portal/);

  const opaque429 = formatUserFacingResultError(
    new ResultApiError(429, 'RATE_LIMITED', 'Too many requests (wait 8s)', 8)
  );
  assert.match(opaque429, /8s/);
});

test('portal helpers enforce HTTPS allowlists, safe prefill script, and bridge parsing', async () => {
  const vm = await import('node:vm');

  assert.equal(isOfficialAktuPortalUrl(OFFICIAL_ONEVIEW_URL), true);
  assert.equal(isOfficialAktuPortalUrl(OFFICIAL_ERP_URL), true);
  assert.equal(isOfficialAktuPortalUrl('http://oneview.aktu.ac.in/WebPages/AKTU/OneView.aspx'), false);
  assert.equal(isOfficialAktuPortalUrl('https://evil.example/OneView.aspx'), false);
  assert.equal(isOfficialAktuPortalUrl(''), false);

  assert.equal(isSafeWebViewNavigationUrl('https://www.google.com/recaptcha/api2/anchor'), true);
  assert.equal(isSafeWebViewNavigationUrl('about:blank'), true);
  assert.equal(isSafeWebViewNavigationUrl('javascript:alert(1)'), false);
  assert.equal(isSafeWebViewNavigationUrl('intent://scan/#Intent;end'), false);
  assert.equal(isSafeWebViewNavigationUrl('file:///etc/passwd'), false);
  assert.equal(isSafeWebViewNavigationUrl('data:text/html,hi'), false);

  assert.equal(formatPortalHostLabel(OFFICIAL_ERP_URL), 'erp.aktu.ac.in');
  assert.equal(formatPortalHostLabel('not-a-url'), 'oneview.aktu.ac.in');

  assert.equal(buildAktuPrefillScript('bad', 'bad'), 'true;');

  const script = buildAktuPrefillScript('2400540100043', '14/08/2005');
  assert.equal(/captcha|recaptcha|submit/i.test(script), false);

  const makeInput = (initial = '', type = 'text') => {
    const events = [];
    return {
      value: initial,
      disabled: false,
      readOnly: false,
      events,
      getAttribute: (attr) => (attr === 'type' ? type : null),
      dispatchEvent: (ev) => events.push(ev.type)
    };
  };
  const rollEl = makeInput('');
  const dobEl = makeInput('');
  const dobDateEl = makeInput('', 'date');
  const posted = [];
  const sandbox = {
    Event: class MockEvent {
      constructor(type) {
        this.type = type;
      }
    },
    document: {
      querySelectorAll: (sel) => {
        if (sel === '#txtRollNo') return [rollEl];
        if (sel === '#txtDOB') return [dobEl];
        return [];
      }
    },
    window: {
      ReactNativeWebView: {
        postMessage: (raw) => posted.push(raw)
      }
    }
  };
  vm.runInNewContext(script, sandbox);
  assert.equal(rollEl.value, '2400540100043');
  assert.equal(dobEl.value, '14/08/2005');
  assert.deepEqual(rollEl.events, ['input', 'change']);
  assert.deepEqual(parsePortalBridgeMessage(posted[0]), {
    type: 'aktu-prefill',
    rollFilled: true,
    dobFilled: true
  });

  // HTML5 <input type="date"> receives ISO YYYY-MM-DD format
  vm.runInNewContext(buildAktuPrefillScript('2400540100043', '14/08/2005'), {
    ...sandbox,
    document: {
      querySelectorAll: (sel) => (sel === '#txtDOB' ? [dobDateEl] : [])
    }
  });
  assert.equal(dobDateEl.value, '2005-08-14');

  // Does not overwrite user edits unless force=true
  rollEl.value = '2400540100099';
  vm.runInNewContext(buildAktuPrefillScript('2400540100043', '14/08/2005'), sandbox);
  assert.equal(rollEl.value, '2400540100099');
  vm.runInNewContext(buildAktuPrefillScript('2400540100043', '14/08/2005', { force: true }), sandbox);
  assert.equal(rollEl.value, '2400540100043');

  assert.equal(parsePortalBridgeMessage('not-json'), null);
  assert.equal(parsePortalBridgeMessage(JSON.stringify({ type: 'other' })), null);
});

test('sanitizeResultHealth and sanitizeResultPayload reject garbage and fill missing nested defaults safely', () => {
  assert.equal(sanitizeResultHealth(null), null);
  assert.equal(sanitizeResultHealth({ noDobProvider: 'bogus', providerUrlConfigured: true }), null);
  assert.deepEqual(
    sanitizeResultHealth({ noDobProvider: 'up', providerUrlConfigured: true }),
    { official: 'unknown', noDobProvider: 'up', providerUrlConfigured: true }
  );

  assert.equal(sanitizeResultPayload(null), null);
  assert.equal(sanitizeResultPayload({ rollNo: '123' }), null);

  const sparse = sanitizeResultPayload({
    rollNo: '2400540100043',
    years: [null, { subjects: [null, { code: 'BAS101', name: 'Physics', credits: 4, grade: 'A' }] }]
  });
  assert.ok(sparse);
  assert.equal(sparse.rollNo, '2400540100043');
  assert.equal(sparse.fetchedAt, '');
  assert.deepEqual(sparse.institute, { code: null, name: null });
  assert.deepEqual(sparse.course, { code: null, name: null, branchCode: null, branchName: null });
  assert.deepEqual(sparse.overall, { cgpa: null, totalCreditsEarned: null, totalCarryOvers: null, division: null });
  assert.equal(sparse.years.length, 1);
  assert.equal(sparse.years[0].subjects.length, 1);
  assert.equal(sparse.years[0].subjects[0].code, 'BAS101');
});
