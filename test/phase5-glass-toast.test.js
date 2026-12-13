import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BAR_HORIZONTAL_PADDING,
  COLLAPSE_WIDTH_RATIO,
  computeCapsuleGeometry,
  computeShellWidth,
  tabIndexFromX,
  tabPositionFromX
} from '../mobile/components/glass-tab-bar/tab-layout.ts';
import {
  MAX_CREATOR_TOAST_DISPLAYS,
  parsePreferencesMap,
  shouldShowCreatorToast
} from '../mobile/services/preferences-model.ts';

test('GlassTabBar capsule aligns with measured and fallback tab centers in expanded and collapsed states', () => {
  const fullBarWidth = 360;
  const tabCount = 4;

  // Simulate exact Yoga layout centers for expanded and collapsed states
  const expandedSlotW = (fullBarWidth - BAR_HORIZONTAL_PADDING * 2) / tabCount;
  const expandedCenters = [0, 1, 2, 3].map(i => BAR_HORIZONTAL_PADDING + (i + 0.5) * expandedSlotW);

  const collapsedShellW = computeShellWidth(fullBarWidth, 1, COLLAPSE_WIDTH_RATIO);
  const collapsedSlotW = (collapsedShellW - BAR_HORIZONTAL_PADDING * 2) / tabCount;
  const collapsedCenters = [0, 1, 2, 3].map(i => BAR_HORIZONTAL_PADDING + (i + 0.5) * collapsedSlotW);

  for (let i = 0; i < tabCount; i++) {
    const exp = computeCapsuleGeometry({
      pos: i,
      tabCount,
      fullBarWidth,
      collapseProgress: 0,
      expandedCenters,
      collapsedCenters,
      expandedSlotWidth: expandedSlotW,
      collapsedSlotWidth: collapsedSlotW
    });
    assert.ok(Math.abs(exp.centerX - expandedCenters[i]) < 1e-6);
    assert.ok(Math.abs(exp.translateX + exp.capsuleW / 2 - expandedCenters[i]) < 1e-6);
    assert.equal(tabIndexFromX(exp.centerX, tabCount, fullBarWidth), i);
    assert.ok(Math.abs(tabPositionFromX(exp.centerX, tabCount, fullBarWidth) - i) < 1e-6);

    const col = computeCapsuleGeometry({
      pos: i,
      tabCount,
      fullBarWidth,
      collapseProgress: 1,
      expandedCenters,
      collapsedCenters,
      expandedSlotWidth: expandedSlotW,
      collapsedSlotWidth: collapsedSlotW
    });
    assert.ok(Math.abs(col.centerX - collapsedCenters[i]) < 1e-6);
    assert.ok(Math.abs(col.translateX + col.capsuleW / 2 - collapsedCenters[i]) < 1e-6);
    assert.equal(tabIndexFromX(col.centerX, tabCount, collapsedShellW), i);
    assert.ok(Math.abs(tabPositionFromX(col.centerX, tabCount, collapsedShellW) - i) < 1e-6);
  }

  // Fallback before onLayout also matches expanded/collapsed centers cleanly
  const fallbackCollapsed = computeCapsuleGeometry({
    pos: 2,
    tabCount,
    fullBarWidth,
    collapseProgress: 1,
    expandedCenters: [],
    collapsedCenters: [],
    expandedSlotWidth: 0,
    collapsedSlotWidth: 0
  });
  assert.ok(Math.abs(fallbackCollapsed.centerX - collapsedCenters[2]) < 1e-6);
});

test('creator popup display count persists and caps automatic display at 2 launches', () => {
  assert.equal(MAX_CREATOR_TOAST_DISPLAYS, 2);
  assert.equal(shouldShowCreatorToast(0), true);
  assert.equal(shouldShowCreatorToast(1), true);
  assert.equal(shouldShowCreatorToast(2), false);
  assert.equal(shouldShowCreatorToast(5), false);

  assert.equal(parsePreferencesMap(new Map()).creatorToastCount, 0);
  assert.equal(parsePreferencesMap(new Map([['creatorToastCount', '1']])).creatorToastCount, 1);
  assert.equal(parsePreferencesMap(new Map([['creatorToastCount', '2']])).creatorToastCount, 2);
  assert.equal(parsePreferencesMap(new Map([['creatorToastCount', '-3']])).creatorToastCount, 0);
});


test('capsule stays finite while tab measurements arrive out of order', () => {
  const partial = [];
  partial[3] = 310;
  for (const centers of [partial, [NaN, 120, 210, 310], [Infinity, 120, 210, 310]]) {
    for (const progress of [0, 0.5, 1]) {
      const geometry = computeCapsuleGeometry({
        pos: 0, tabCount: 4, fullBarWidth: 360, collapseProgress: progress,
        expandedCenters: centers, collapsedCenters: centers,
        expandedSlotWidth: 0, collapsedSlotWidth: 0
      });
      for (const value of Object.values(geometry)) assert.ok(Number.isFinite(value));
    }
  }
});

test('creator toast wraps onto two lines and Continue Reading preserves brown/green card colors in dark mode', () => {
  const projectInfo = readFileSync(new URL('../mobile/components/ProjectInfo.tsx', import.meta.url), 'utf8');
  assert.match(projectInfo, /style=\{\[s\.toastName,\s*\{\s*color:\s*palette\.text\s*\}\]\}\s*numberOfLines=\{2\}/);
  assert.match(projectInfo, /Made by Ansh Vishwakarma\\nand Aditya Chaubey/);

  const library = readFileSync(new URL('../mobile/screens/LibraryScreen.tsx', import.meta.url), 'utf8');
  assert.match(library, /const cardBg = idx % 2 === 0 \? '#2E2410' : '#0F2E21';/);
  assert.doesNotMatch(library, /#18181B|#141A17/);
  assert.doesNotMatch(library, /prefs\.theme === 'dark' && \{\s*borderWidth:\s*1/);
});

test('ActiveIndicator separates pure transform animations from layout box sizing and GlassTabBar avoids spring restarts', () => {
  const indicator = readFileSync(new URL('../mobile/components/glass-tab-bar/ActiveIndicator.tsx', import.meta.url), 'utf8');
  assert.match(indicator, /computeCapsuleSize\(/);
  assert.match(indicator, /const transformStyle = useAnimatedStyle/);

  const bar = readFileSync(new URL('../mobile/components/glass-tab-bar/GlassTabBar.tsx', import.meta.url), 'utf8');
  assert.match(bar, /if \(Math\.abs\(targetPos\.value - activeIndex\) > 0\.001\)/);
  assert.match(bar, /if \(targetPos\.value !== target\)/);
});
