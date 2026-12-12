import test from 'node:test';
import assert from 'node:assert/strict';
import { selectGuestPyqIds } from '../src/services/guest-pyq-policy.js';
import { createCatalogueService } from '../src/services/catalogue.service.js';
import { testConnection } from './helpers/models.js';

test('two older published PYQs per subject are selected deterministically', () => {
  const paper = (id, subjectId, examSession, extra = {}) => ({ _id: id, subjectId, examSession, type: 'pyq', status: 'published', ...extra });
  const papers = [paper('new', 'a', '2025-26'), paper('old', 'a', '2020'), paper('middle', 'a', '2021'),
    paper('unknown', 'a', undefined), paper('draft', 'a', '2010', { status: 'draft' }),
    paper('archived', 'a', '2009', { status: 'archived' }), paper('note', 'a', '2008', { type: 'notes' }),
    paper('only', 'b', undefined), paper('tie-b', 'c', '2022'), paper('tie-a', 'c', '2022'), paper('tie-c', 'c', '2022'),
    paper('title-year', 'd', undefined, { title: 'Exam 2019-20' }), paper('no-year', 'd', undefined)];
  const selected = [...selectGuestPyqIds(papers)].sort();
  assert.deepEqual(selected, ['middle', 'no-year', 'old', 'only', 'tie-a', 'tie-b', 'title-year']);
  assert.deepEqual([...selectGuestPyqIds([...papers].reverse())].sort(), selected);
  assert.equal(selectGuestPyqIds([]).size, 0);
});

test('eligibility is independent of catalogue pages and filters and rechecks archived papers', async () => {
  const connection = testConnection();
  const subjectId = 'a'.repeat(24);
  connection.records.materials.push(...[2020, 2021, 2025].map((year, index) => ({
    _id: String(index + 1).padStart(24, '0'), subjectId, status: 'published', type: 'pyq',
    title: `Paper ${year}`, examSession: String(year), source: index ? 'Other' : 'Teacher', semester: 5
  })));
  const service = createCatalogueService(connection);
  try {
    const newest = await service.listMaterials({ type: 'pyq', page: '1', limit: '1' });
    assert.equal(newest.items[0].guestAccessible, false);
    const oldest = await service.getMaterialFile('1'.padStart(24, '0'));
    assert.equal(oldest.guestAccessible, true);
    const filtered = await service.listMaterials({ type: 'pyq', source: 'Other' });
    assert.deepEqual(filtered.items.map(item => item.guestAccessible), [false, true]);
    connection.records.materials[0].status = 'archived';
    assert.equal((await service.getMaterialById('3'.padStart(24, '0'))).guestAccessible, true);
  } finally { await connection.close(); }
});
