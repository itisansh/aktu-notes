import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogueQuery, objectId } from '../src/utils/catalogueQuery.js';

test('material reads always exclude unpublished items', () => {
  assert.equal(catalogueQuery({}, true).filter.status, 'published');
  assert.throws(() => catalogueQuery({ status: 'draft' }, true));
});
test('rejects injections, repeated filters and unbounded pagination', () => {
  for (const q of [{ branch: { $ne: '' } }, { semester: '1.5' }, { page: '0' }, { limit: '10000' }, { q: ['a', 'b'] }, { $where: 'true' }]) assert.throws(() => catalogueQuery(q));
  assert.throws(() => objectId('invalid'));
});
test('filters retain curriculum context and normalize branch', () => {
  const { filter, page, limit } = catalogueQuery({ branch: 'cse', semester: '5', syllabusVersion: '2024-25', page: '2', limit: '10' });
  assert.deepEqual(filter, { branches: 'CSE', semester: 5, syllabusVersion: '2024-25' });
  assert.equal(page, 2); assert.equal(limit, 10);
});
