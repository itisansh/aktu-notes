import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReadingProgressMap,
  getMaterialStyleBadges
} from '../mobile/services/material-card-meta.ts';
import { TransferProgressBus } from '../mobile/services/transfer-progress.ts';

test('getMaterialStyleBadges returns expected labels and honors hidePyqBadge', () => {
  assert.deepEqual(
    getMaterialStyleBadges({ type: 'notes', isOneShot: true }),
    [{ kind: 'one-shot', label: 'ONE SHOT' }]
  );

  assert.deepEqual(
    getMaterialStyleBadges({ type: 'handwritten' }),
    [{ kind: 'handwritten', label: 'HANDWRITTEN' }]
  );

  assert.deepEqual(
    getMaterialStyleBadges({ type: 'handwritten', isOneShot: true }),
    [
      { kind: 'one-shot', label: 'ONE SHOT' },
      { kind: 'handwritten', label: 'HANDWRITTEN' }
    ]
  );

  assert.deepEqual(
    getMaterialStyleBadges({ type: 'pyq' }),
    [{ kind: 'pyq', label: 'PYQ' }]
  );

  assert.deepEqual(
    getMaterialStyleBadges({ type: 'pyq' }, { hidePyqBadge: true }),
    []
  );

  // Detects "One Shot" from title when isOneShot is omitted
  assert.deepEqual(
    getMaterialStyleBadges({ type: 'notes', title: 'DBMS Unit 1 One Shot Revision' }),
    [{ kind: 'one-shot', label: 'ONE SHOT' }]
  );
  assert.deepEqual(
    getMaterialStyleBadges({ type: 'handwritten', title: 'Operating Systems (One-Shot)' }),
    [
      { kind: 'one-shot', label: 'ONE SHOT' },
      { kind: 'handwritten', label: 'HANDWRITTEN' }
    ]
  );
  // Explicit isOneShot: false suppresses title detection
  assert.deepEqual(
    getMaterialStyleBadges({ type: 'notes', isOneShot: false, title: 'DBMS One Shot' }),
    []
  );
});

test('buildReadingProgressMap reads LocalDocument.page, falls back to lastPage, ignores <= 1, and keeps first duplicate', () => {
  const map = buildReadingProgressMap([
    { material: { _id: 'skip-0', pageCount: 20 }, lastPage: 0 },
    { material: { _id: 'skip-1', pageCount: 20 }, lastPage: 1 },
    { material: { _id: 'skip-neg', pageCount: 20 }, lastPage: -2 },
    { material: { _id: 'skip-nan', pageCount: 20 }, lastPage: Number.NaN },
    { material: { _id: 'mat-page', pageCount: 50 }, page: 12 },
    { material: { _id: 'mat-both', pageCount: 30 }, page: 7, lastPage: 19 },
    { material: { _id: 'mat-1', pageCount: 40 }, lastPage: 14 },
    { material: { _id: 'mat-1', pageCount: 40 }, lastPage: 30 }
  ]);

  assert.equal(map.size, 3);
  assert.equal(map.has('skip-0'), false);
  assert.equal(map.has('skip-1'), false);
  assert.equal(map.has('skip-neg'), false);
  assert.equal(map.has('skip-nan'), false);
  assert.deepEqual(map.get('mat-page'), {
    page: 12,
    totalPages: 50,
    label: 'Page 12/50'
  });
  assert.deepEqual(map.get('mat-both'), {
    page: 7,
    totalPages: 30,
    label: 'Page 7/30'
  });
  assert.deepEqual(map.get('mat-1'), {
    page: 14,
    totalPages: 40,
    label: 'Page 14/40'
  });
});

test('TransferProgressBus clamps fractions, deduplicates integer percents, invokes onCancel, and ignores wrong finish id', () => {
  const bus = new TransferProgressBus();
  const seen = [];
  let cancelCalls = 0;

  const unsubscribe = bus.subscribe(snapshot => {
    seen.push(snapshot);
  });

  bus.start(
    { id: 'tx-1', label: 'Downloading Unit 1', fraction: -0.5, cancellable: true },
    () => { cancelCalls += 1; }
  );
  assert.equal(bus.getSnapshot()?.fraction, 0);

  // Same rounded percentage (0%) should be deduplicated
  bus.update(0.004);
  assert.equal(seen.length, 1);

  // Values > 1 clamp to 1
  bus.update(1.75);
  assert.equal(bus.getSnapshot()?.fraction, 1);
  assert.equal(seen.length, 2);

  // Same rounded percentage (100%) should be deduplicated
  bus.update(0.996);
  assert.equal(seen.length, 2);

  // Non-finite clamps to 0
  bus.update(Number.NaN);
  assert.equal(bus.getSnapshot()?.fraction, 0);
  assert.equal(seen.length, 3);

  // Cancel invokes callback
  bus.cancel();
  assert.equal(cancelCalls, 1);

  // Wrong id must not clear current transfer
  bus.finish('tx-wrong');
  assert.equal(bus.getSnapshot()?.id, 'tx-1');

  // Matching id clears transfer
  bus.finish('tx-1');
  assert.equal(bus.getSnapshot(), null);

  unsubscribe();
});
