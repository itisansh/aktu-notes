import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ALLOWED_RESOURCE_URL_LIST,
  ALLOWED_RESOURCE_URLS,
  formatResourceHostLabel,
  groupResourcesBySection,
  isAllowedResourceUrl,
  isSafeResourceWebViewNavigationUrl,
  LINK_DOWN_LABEL,
  parseResourcesConfig,
  PAYMENT_WARNING_COPY,
  RESOURCES_FOOTER_COPY,
  WEBVIEW_ERROR_COPY
} from '../mobile/services/resources.ts';

const resourcesJson = JSON.parse(
  readFileSync(new URL('../mobile/data/resources.json', import.meta.url), 'utf8')
);

const MODULE_FILES = [
  '../mobile/data/resources.json',
  '../mobile/services/resources.ts',
  '../mobile/components/ResourceCard.tsx',
  '../mobile/components/ResourceSection.tsx',
  '../mobile/screens/ResourceWebViewScreen.tsx',
  '../mobile/screens/ResourcesScreen.tsx'
];

test('resources.json has exact 12 cards in exact section and top-to-bottom order', () => {
  const items = parseResourcesConfig(resourcesJson);
  assert.equal(items.length, 12);

  assert.deepEqual(
    items.map((item) => ({
      title: item.title,
      section: item.section,
      type: item.type,
      target: item.target,
      url: item.url
    })),
    [
      { title: 'SGPA / CGPA Calculator', section: 'study', type: 'native', target: 'calculator', url: null },
      { title: 'Notes', section: 'study', type: 'notes', target: 'notes', url: null },
      { title: 'PYQ Papers', section: 'study', type: 'pyq', target: 'pyq', url: null },
      { title: 'Syllabus', section: 'study', type: 'webview', target: null, url: 'https://aktu.ac.in/syllabus.html' },
      { title: 'Check AKTU Result', section: 'exams', type: 'result', target: 'result', url: null },
      { title: 'Admit Card', section: 'exams', type: 'webview', target: null, url: 'https://erp.aktu.ac.in' },
      { title: 'Datesheet & Circulars', section: 'exams', type: 'webview', target: null, url: 'https://aktu.ac.in/circulars.html' },
      { title: 'ERP Login', section: 'exams', type: 'webview', target: null, url: 'https://erp.aktu.ac.in' },
      { title: 'Pay Fees', section: 'help', type: 'webview', target: null, url: 'https://erp.aktu.ac.in' },
      { title: 'Digital Library', section: 'help', type: 'webview', target: null, url: 'https://ndl.iitkgp.ac.in' },
      { title: 'Admission (UPTAC)', section: 'help', type: 'webview', target: null, url: 'https://uptac.admissions.nic.in' },
      { title: 'Contact AKTU', section: 'help', type: 'phone', target: null, url: 'https://aktu.ac.in' }
    ]
  );

  assert.equal(items[0].badge, 'Offline');
  assert.equal(items[0].subtitle, 'AKTU 10-point scale — offline');
  assert.equal(items[1].subtitle, 'Unit 1 free, Unit 2+ needs login');
  assert.equal(items[2].subtitle, 'Free for everyone');
  assert.equal(items[5].subtitle, 'Admit Card is inside ERP — Download from ERP');
  assert.equal(items[6].subtitle, 'Official AKTU datesheets and university circulars');
  assert.equal(items[8].isPayment, true);
  assert.equal(items[8].subtitle, 'Pay only on erp.aktu.ac.in');
  assert.equal(items[10].subtitle, 'Admission — for new applicants, not current students');
  assert.equal(items[11].phoneNumber, '05222336805');
  assert.equal(items[11].subtitle, 'Student Grievance Help Desk — 05222336805');
});

test('groupResourcesBySection produces Study, Exams, Fees & Help in order', () => {
  const items = parseResourcesConfig(resourcesJson);
  const groups = groupResourcesBySection(items);
  assert.deepEqual(
    groups.map((g) => ({ id: g.id, title: g.title, count: g.items.length })),
    [
      { id: 'study', title: 'Study', count: 4 },
      { id: 'exams', title: 'Exams', count: 4 },
      { id: 'help', title: 'Fees & Help', count: 4 }
    ]
  );
});

test('ALLOWED_RESOURCE_URLS permits only the approved resource URLs and rejects unapproved URLs', () => {
  assert.deepEqual(ALLOWED_RESOURCE_URL_LIST, [
    'https://oneview.aktu.ac.in/WebPages/AKTU/OneView.aspx',
    'https://erp.aktu.ac.in',
    'https://aktu.ac.in',
    'https://aktu.ac.in/syllabus.html',
    'https://aktu.ac.in/circulars.html',
    'https://aktu.ac.in/old-question-paper.html',
    'https://ndl.iitkgp.ac.in',
    'https://uptac.admissions.nic.in'
  ]);
  assert.equal(ALLOWED_RESOURCE_URLS.size, 8);

  for (const url of ALLOWED_RESOURCE_URL_LIST) {
    assert.equal(isAllowedResourceUrl(url), true, `Expected ${url} to be allowed`);
  }
  assert.equal(isAllowedResourceUrl('https://erp.aktu.ac.in/'), true);

  assert.equal(isAllowedResourceUrl('https://aktu.ac.in/circulars.html'), true);
  assert.equal(isAllowedResourceUrl('https://oneview.aktu.ac.in/WebPages/AKTU/OneView.aspx'), true);
  assert.equal(isAllowedResourceUrl('http://erp.aktu.ac.in'), false);
  assert.equal(isAllowedResourceUrl('https://erp.aktu.ac.in?foo=bar'), false);
  assert.equal(isAllowedResourceUrl(`https://${['aktu-oneview', 'web.app'].join('.')}`), false);
  assert.equal(isAllowedResourceUrl(`https://www.${['poori', 'padhai.com'].join('')}`), false);
  assert.equal(isAllowedResourceUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedResourceUrl(''), false);
  assert.equal(isAllowedResourceUrl(null), false);
});

test('isSafeResourceWebViewNavigationUrl blocks unsafe schemes and third-party hubs', () => {
  assert.equal(isSafeResourceWebViewNavigationUrl('https://aktu.ac.in/circulars/2026.pdf'), true);
  assert.equal(isSafeResourceWebViewNavigationUrl('https://erp.aktu.ac.in/Login.aspx'), true);
  assert.equal(isSafeResourceWebViewNavigationUrl('about:blank'), true);

  assert.equal(isSafeResourceWebViewNavigationUrl('http://aktu.ac.in'), false);
  assert.equal(isSafeResourceWebViewNavigationUrl('intent://erp.aktu.ac.in'), false);
  assert.equal(isSafeResourceWebViewNavigationUrl('file:///etc/passwd'), false);
  assert.equal(isSafeResourceWebViewNavigationUrl('javascript:void(0)'), false);
  assert.equal(isSafeResourceWebViewNavigationUrl('data:text/html,hi'), false);
  assert.equal(isSafeResourceWebViewNavigationUrl(`https://${['aktu-oneview', 'web.app'].join('.')}`), false);
  assert.equal(isSafeResourceWebViewNavigationUrl(`https://${['poori', 'padhai.com'].join('')}`), false);
});

test('formatResourceHostLabel extracts clean hostname', () => {
  assert.equal(formatResourceHostLabel('https://erp.aktu.ac.in/Login.aspx?t=1'), 'erp.aktu.ac.in');
  assert.equal(formatResourceHostLabel('not-a-url'), '');
});

test('parseResourcesConfig rejects malformed items and unapproved URLs', () => {
  assert.throws(() => parseResourcesConfig({}), /must be an array/);

  assert.throws(
    () =>
      parseResourcesConfig([
        {
          id: 'bad-url',
          section: 'exams',
          title: 'Bad',
          subtitle: 'Bad',
          type: 'webview',
          url: 'https://aktu.ac.in/not-approved.html',
          target: null
        }
      ]),
    /unapproved URL/
  );

  assert.throws(
    () =>
      parseResourcesConfig([
        {
          id: 'bad-native',
          section: 'study',
          title: 'Calc',
          subtitle: 'Calc',
          type: 'native',
          url: 'https://aktu.ac.in',
          target: 'calculator'
        }
      ]),
    /must have url set to null/
  );

  assert.throws(
    () =>
      parseResourcesConfig([
        {
          id: 'bad-phone',
          section: 'help',
          title: 'Contact',
          subtitle: 'Help',
          type: 'phone',
          url: 'https://aktu.ac.in',
          target: null
        }
      ]),
    /must define phoneNumber/
  );
});

test('required copy strings match specification', () => {
  assert.equal(
    RESOURCES_FOOTER_COPY,
    "AKTU Notes is not affiliated with AKTU. Results, admit cards, fees and circulars open on AKTU's own sites."
  );
  assert.equal(
    PAYMENT_WARNING_COPY,
    "You are on AKTU's ERP site. AKTU Notes never sees or stores your payment details."
  );
  assert.equal(
    WEBVIEW_ERROR_COPY,
    'Page did not load. Check your connection, or tap Open in Browser.'
  );
  assert.equal(LINK_DOWN_LABEL, 'Link down — try in browser');
});

test('module files contain zero forbidden terms and ResourceWebViewScreen never injects JS', () => {
  const forbiddenWord = ['per', 'centage'].join('');
  const forbiddenAggregator = ['aktu-oneview', 'web.app'].join('.');
  const forbiddenThirdParty = ['poori', 'padhai.com'].join('');

  for (const relPath of MODULE_FILES) {
    const content = readFileSync(new URL(relPath, import.meta.url), 'utf8');
    assert.equal(
      content.toLowerCase().includes(forbiddenWord),
      false,
      `Forbidden word found in ${relPath}`
    );

    if (!relPath.endsWith('services/resources.ts')) {
      assert.equal(
        content.toLowerCase().includes(forbiddenAggregator),
        false,
        `Disallowed domain found in ${relPath}`
      );
      assert.equal(
        content.toLowerCase().includes(forbiddenThirdParty),
        false,
        `Disallowed domain found in ${relPath}`
      );
    }
  }

  const webViewSource = readFileSync(
    new URL('../mobile/screens/ResourceWebViewScreen.tsx', import.meta.url),
    'utf8'
  );
  assert.equal(webViewSource.includes('injectedJavaScript'), false);
  assert.equal(webViewSource.includes('injectedJavaScriptBeforeContentLoaded'), false);
  assert.equal(webViewSource.includes('onMessage'), false);
  assert.equal(webViewSource.includes('RNCWebViewModule'), true);
  assert.equal(webViewSource.includes('isAllowedResourceUrl'), true);
  assert.equal(webViewSource.includes('BackHandler'), true);
});
