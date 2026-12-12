import test from 'node:test';
import assert from 'node:assert/strict';
import { hasVerticalOverflow, resolveStationarySwipe } from '../mobile/components/glass-tab-bar/scroll-geometry.ts';
import { browsePageBounds } from '../mobile/services/browse-catalogue.ts';

test('short screens remain stationary while intentional vertical swipes change the dock', () => {
  assert.equal(hasVerticalOverflow(640, 160), false);
  assert.equal(hasVerticalOverflow(640, 641), false);
  assert.equal(hasVerticalOverflow(640, 645), true);
  assert.equal(resolveStationarySwipe(0, 0), null);
  assert.equal(resolveStationarySwipe(8, -15), null);
  assert.equal(resolveStationarySwipe(34, 7), 'ignore');
  assert.equal(resolveStationarySwipe(7, -30), 'collapse');
  assert.equal(resolveStationarySwipe(7, 30), 'expand');
});

test('pagination uses the total and page offset at exact page boundaries', () => {
  for (const [total, expected] of [[0,1], [1,1], [19,1], [20,1], [21,2], [40,2], [41,3]]) {
    assert.deepEqual(browsePageBounds(1,total), { lastPage: expected, canGoBack: false, canGoForward: expected > 1 });
    assert.deepEqual(browsePageBounds(expected,total), { lastPage: expected, canGoBack: expected > 1, canGoForward: false });
  }
  assert.deepEqual(browsePageBounds(2,41), { lastPage: 3, canGoBack: true, canGoForward: true });
});
