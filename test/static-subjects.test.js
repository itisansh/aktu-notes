import test from 'node:test';
import assert from 'node:assert/strict';
import { staticSubjects } from '../mobile/services/static-subjects.ts';
import { loadBrowseCatalogue } from '../mobile/services/browse-catalogue.ts';

test('bundled subjects filter by year, semester, aliases and branch without requests', () => {
  const subjects = staticSubjects({ year: 3, semester: 5, q: 'DBMS', branch: 'CSE' });
  assert.ok(subjects.length > 0);
  assert.ok(subjects.every(subject => subject.semester === 5));
  assert.equal(staticSubjects({ year: 2, semester: 5 }).length, 0);
  assert.equal(staticSubjects({ branch: 'ECE' }).length, 0);
  const all = staticSubjects();
  assert.equal(new Set(all.map(subject => subject._id)).size, all.length);
});

test('opening a local subject resolves once and preserves source, style and pagination', async () => {
  const subject = staticSubjects({ year: 3, semester: 5, q: 'DBMS' })[0];
  let resolutions = 0;
  const requests = [];
  const port = {
    subjects: async query => {
      resolutions++;
      assert.equal(query.q, subject.code);
      assert.equal(query.semester, subject.semester);
      assert.equal(query.source, undefined);
      return { items: [{ ...subject, _id: 'a'.repeat(24) }], total: 1, page: 1, limit: 50 };
    },
    materials: async query => {
      requests.push(query);
      return { items: [], total: 0, page: query.page, limit: query.limit };
    }
  };
  const options = { section: 'notes', subjectId: subject._id, branch: 'CSE', source: 'Educator', style: 'all', page: 1 };
  await loadBrowseCatalogue(options, port);
  await loadBrowseCatalogue({ ...options, page: 2, style: 'handwritten' }, port);
  assert.equal(resolutions, 1);
  assert.equal(requests[0].subjectId, 'a'.repeat(24));
  assert.equal(requests[0].source, 'Educator');
  assert.equal(requests[1].page, 2);
  assert.equal(requests[1].noteStyle, 'handwritten');
});

test('subjects without uploaded files return empty and failed resolution can be retried', async () => {
  const options = { section: 'pyq', subjectId: 'curriculum:8:UNUPLOADED', style: 'all', page: 1 };
  const port = {
    subjects: async () => ({ items: [], total: 0, page: 1, limit: 50 }),
    materials: async () => { throw Error('Must not fetch files with an unresolved subject'); }
  };
  assert.equal((await loadBrowseCatalogue(options, port)).total, 0);
  await assert.rejects(loadBrowseCatalogue(options, { ...port, subjects: async () => { throw Error('offline'); } }), /offline/);
  assert.equal((await loadBrowseCatalogue(options, port)).total, 0);
});

test('local subject resolution prefers its syllabus version and supports older local IDs', async () => {
  const calls = [];
  const options = { section: 'notes', subjectId: 'curriculum:5:VERSION501:2026-27', style: 'all', page: 1 };
  const port = {
    subjects: async () => ({ items: [
      { _id: 'old', code: 'VERSION501', semester: 5, syllabusVersion: '2023-24' },
      { _id: 'current', code: 'VERSION501', semester: 5, syllabusVersion: '2026-27' }
    ], total: 2, page: 1, limit: 50 }),
    materials: async query => { calls.push(query.subjectId); return { items: [], total: 0, page: 1, limit: 20 }; }
  };
  await loadBrowseCatalogue(options, port);
  await loadBrowseCatalogue({ ...options, subjectId: 'curriculum:5:VERSION501' }, port);
  assert.deepEqual(calls, ['current', 'old']);
});

test('a legacy fallback does not hide the requested syllabus when it is published later', async () => {
  const items = [{ _id: 'old', code: 'PENDING501', semester: 5, syllabusVersion: '2023-24' }];
  const calls = [];
  const port = {
    subjects: async () => ({ items, total: items.length, page: 1, limit: 50 }),
    materials: async query => { calls.push(query.subjectId); return { items: [], total: 0, page: 1, limit: 20 }; }
  };
  const options = { section: 'notes', subjectId: 'curriculum:5:PENDING501:2026-27', style: 'all', page: 1 };
  await loadBrowseCatalogue(options, port);
  items.push({ _id: 'current', code: 'PENDING501', semester: 5, syllabusVersion: '2026-27' });
  await loadBrowseCatalogue(options, port);
  assert.deepEqual(calls, ['old', 'current']);
});
