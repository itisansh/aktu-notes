import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { availableTutorialTargets, relativeTutorialRect, tutorialLayout, tutorialMaskPath, tutorialNavigation, tutorialRadius, tutorialScrollY, TUTORIAL_STEPS } from '../mobile/services/tutorial-model.ts';
import { measureTutorialView, sameTutorialRect } from '../mobile/services/tutorial-measure.ts';

test('walkthrough uses the current six controls and plans a Settings-only tour offline', () => {
  assert.deepEqual(availableTutorialTargets(true), ['notifications', 'appearance', 'search', 'browse', 'tools', 'settings']);
  assert.deepEqual(availableTutorialTargets(false), ['settings']);
});

test('spotlight converts window coordinates once and drops unmounted or offscreen targets', () => {
  const root = { x: 18, y: 23, width: 360, height: 690 };
  assert.deepEqual(relativeTutorialRect({ x: 36, y: 53, width: 65, height: 48 }, root),
    { x: 18, y: 30, width: 65, height: 48 });
  assert.equal(relativeTutorialRect({ x: 36, y: -80, width: 65, height: 48 }, root), null);
  assert.deepEqual(relativeTutorialRect({ x: 345, y: 690, width: 60, height: 48 }, root),
    { x: 327, y: 667, width: 33, height: 23 });
});

test('step descriptions stay outside the focused control', () => {
  const scenarios = [
    [{ width: 320, height: 540 }, { top: 20, bottom: 16, left: 0, right: 0 }, { x: 12, y: 66, width: 44, height: 44 }],
    [{ width: 390, height: 812 }, { top: 47, bottom: 34, left: 0, right: 0 }, { x: 287, y: 695, width: 76, height: 72 }],
    [{ width: 844, height: 330 }, { top: 0, bottom: 20, left: 34, right: 34 }, { x: 94, y: 114, width: 72, height: 94 }],
    [{ width: 360, height: 480 }, { top: 25, bottom: 14, left: 0, right: 0 }, { x: 16, y: 200, width: 325, height: 88 }]
  ];
  for (const [frame, insets, target] of scenarios) {
    const { card, spot } = tutorialLayout(frame, insets, target);
    const top = card.top ?? frame.height - card.bottom - card.maxHeight;
    assert.ok(card.left >= insets.left && card.left + card.width <= frame.width - insets.right);
    assert.ok(top >= insets.top && top + card.maxHeight <= frame.height - insets.bottom);
    assert.ok(card.left >= spot.x + spot.width || card.left + card.width <= spot.x ||
      top >= spot.y + spot.height || top + card.maxHeight <= spot.y);
  }
  assert.equal(tutorialLayout(scenarios[0][0], scenarios[0][1], null).spot, null);
});

test('whole tutorial groups scroll into view and oversized groups settle at their start', () => {
  const viewport = { x: 0, y: 120, width: 360, height: 400 };
  const content = { x: 0, y: 20, width: 360, height: 1200 };
  assert.equal(tutorialScrollY({ x: 12, y: 300, width: 330, height: 200 }, viewport, content), null);
  assert.equal(tutorialScrollY({ x: 12, y: 600, width: 330, height: 200 }, viewport, content), 380);
  assert.equal(tutorialScrollY({ x: 12, y: 600, width: 330, height: 600 }, viewport, content), 580);
  assert.equal(tutorialScrollY({ x: 12, y: 80, width: 330, height: 200 }, viewport, content), 60);
});

test('rounded masks and focus borders share geometry and access copy describes the current rules', () => {
  const rect = { x: 8, y: 100, width: 56, height: 56 };
  const radius = tutorialRadius('notifications', rect);
  assert.equal(radius, 28);
  const path = tutorialMaskPath({ width: 360, height: 740 }, rect, radius);
  assert.ok(path.startsWith('M0 0H360V740H0Z'));
  assert.ok(path.includes('A28 28 0 0 1 64 128'));
  assert.match(TUTORIAL_STEPS.browse.body, /All notes, PYQs and syllabus are completely free/);
  assert.match(TUTORIAL_STEPS.browse.body, /Unit 1 notes and two older PYQs per subject/);
  assert.match(TUTORIAL_STEPS.settings.body, /The whole app is free/);
  assert.match(TUTORIAL_STEPS.settings.body, /Log in with Google or create an account/);
});

test('taps advance once per measured step and Skip is the only early exit', () => {
  assert.equal(tutorialNavigation(0, 6, 'next', false, false), null);
  assert.equal(tutorialNavigation(0, 6, 'next', true, false), 1);
  assert.equal(tutorialNavigation(0, 6, 'next', true, true), null);
  assert.equal(tutorialNavigation(1, 6, 'previous', true, false), 0);
  assert.equal(tutorialNavigation(0, 6, 'previous', true, false), null);
  assert.equal(tutorialNavigation(5, 6, 'next', true, false), 'finished');
  assert.equal(tutorialNavigation(2, 6, 'skip', false, true), 'finished');
});

test('native measurements may arrive late and must be ignored after cancellation', async () => {
  const controller = new AbortController();
  let complete;
  const pending = measureTutorialView({ measureInWindow: callback => { complete = callback; } }, controller.signal);
  controller.abort();
  complete(24, 32, 45, 45);
  assert.equal(await pending, null);
  const ready = await measureTutorialView({ measureInWindow: cb => cb(14, 26, 44, 44) }, new AbortController().signal);
  assert.ok(sameTutorialRect(ready, { x: 14.4, y: 26.2, width: 44, height: 44 }));
  assert.equal(sameTutorialRect(ready, { x: 14, y: 30, width: 44, height: 44 }), false);
});

test('tutorial overlay updates spotlight path in place without MaskedView or key remounts', () => {
  const source = readFileSync(new URL('../mobile/components/OnboardingTutorial.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /MaskedView|dimezisBlurViewSdk31Plus|key=\{key\}/);
  assert.match(source, /<Path d=\{tutorialMaskPath\(frame, spot, radius\)\}/);
  assert.match(source, /sameTutorialRect\(prev\.rect, next\)/);

  const library = readFileSync(new URL('../mobile/screens/LibraryScreen.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(library, /headerStacked|headerUtilityRow/);
  assert.match(library, /ctxRow:\s*\{\s*flexDirection:\s*'row',\s*alignItems:\s*'center',\s*justifyContent:\s*'space-between'/);
  assert.match(TUTORIAL_STEPS.notifications.body, /top-right corner/);
  assert.match(TUTORIAL_STEPS.appearance.body, /next to the bell/);
  assert.match(TUTORIAL_STEPS.tools.body, /About AKTU Notes/);

  assert.doesNotMatch(source, /borderColor:\s*palette\.accentStrong/);
  assert.match(source, /spotFrame/);
  assert.match(source, /paddingHorizontal:\s*16/);
  assert.match(source, /elevation:\s*14/);
});
