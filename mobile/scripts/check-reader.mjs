import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const rawSource = readFileSync(new URL('../screens/GuestPyqPreview.tsx', import.meta.url), 'utf8');
const source = ts.createSourceFile('GuestPyqPreview.tsx', rawSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'GuestPyqPreview');
const callbacks = ['persistPage', 'close', 'syncVisiblePageFromOffset'];
const declarations = component.body.statements.filter(node => ts.isVariableStatement(node) &&
  node.declarationList.declarations.some(declaration => callbacks.includes(declaration.name.getText(source))));

function reader() {
  const writes = [];
  const currentPage = { current: 1 };
  const loaded = { current: new Set([1, 2, 3]) };
  const saved = { current: Promise.resolve() };
  const leaving = { current: false };
  const layoutsRef = {
    current: [
      { number: 1, offset: 12, length: 400 },
      { number: 2, offset: 424, length: 400 },
      { number: 3, offset: 836, length: 400 }
    ]
  };
  const stageSizeRef = { current: { width: 360, height: 600 } };
  let completion;
  let displayed = 1;
  const context = {
    useCallback: callback => callback, currentPage, loaded, saved, leaving,
    layoutsRef, stageSizeRef, PYQ_MIN_ZOOM: 1, PAGE_GAP: 12,
    owner: 'guest-test', material: { _id: 'paper' },
    libraryStore: async () => ({ savePage: async (owner, material, page) => { writes.push({ owner, id: material._id, page }); } }),
    setPage: page => { displayed = page; },
    onClose: promise => { completion = promise; }
  };
  const code = declarations.map(node => node.getText(source)).join('\n') + '\nglobalThis.readerCallbacks = { persistPage, close, syncVisiblePageFromOffset };';
  runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { ...context.readerCallbacks, writes, saved, loaded, get displayed() { return displayed; }, get completion() { return completion; } };
}

test('scrolling persists the visible loaded page in order, including the final position on Back', async () => {
  const view = reader();
  view.syncVisiblePageFromOffset(-300, 1);
  view.syncVisiblePageFromOffset(-700, 1);
  view.close();
  await view.completion;
  assert.equal(view.displayed, 3);
  assert.deepEqual(view.writes.map(write => write.page), [2, 3, 3]);
  assert.ok(view.writes.every(write => write.owner === 'guest-test' && write.id === 'paper'));
  view.syncVisiblePageFromOffset(0, 1);
  await view.saved.current;
  assert.equal(view.displayed, 3);
});

test('prefetched and failed pages do not replace the reading position', async () => {
  const view = reader();
  view.loaded.current.delete(2);
  view.syncVisiblePageFromOffset(-300, 1);
  await view.saved.current;
  assert.equal(view.writes.length, 0);
  view.loaded.current.add(2);
  view.persistPage(2);
  await view.saved.current;
  assert.equal(view.writes[0].page, 2);
});

test('GuestPyqPreview uses UI-thread focal-point 2D pinch/pan/double-tap with zoom floor 1', () => {
  assert.match(rawSource, /const PYQ_MIN_ZOOM = 1;/);
  assert.match(rawSource, /const PYQ_MAX_ZOOM = 3\.5;/);
  assert.match(rawSource, /const PYQ_DOUBLE_TAP_ZOOM = 2\.0;/);
  assert.match(rawSource, /Gesture\.Pinch\(\)/);
  assert.match(rawSource, /Gesture\.Pan\(\)/);
  assert.match(rawSource, /Gesture\.Tap\(\)\s*\.numberOfTaps\(2\)/);
  assert.match(rawSource, /Gesture\.Simultaneous\(pinch, pan, Gesture\.Exclusive\(doubleTap, singleTap\)\)/);
  assert.match(rawSource, /GestureDetector/);

  const gestureDecl = component.body.statements.find(node => ts.isVariableStatement(node) &&
    node.declarationList.declarations.some(d => d.name.getText(source) === 'composedGesture'));
  assert.ok(gestureDecl);

  const handlers = {};
  const makePinch = () => {
    const obj = {
      onStart: fn => { handlers.pinchStart = fn; return obj; },
      onUpdate: fn => { handlers.pinchUpdate = fn; return obj; },
      onEnd: fn => { handlers.pinchEnd = fn; return obj; },
      onFinalize: fn => { handlers.pinchFinalize = fn; return obj; }
    };
    return obj;
  };
  const makePan = () => {
    const obj = {
      minPointers: () => obj,
      maxPointers: () => obj,
      minDistance: () => obj,
      onStart: fn => { handlers.panStart = fn; return obj; },
      onUpdate: fn => { handlers.panUpdate = fn; return obj; },
      onEnd: fn => { handlers.panEnd = fn; return obj; }
    };
    return obj;
  };
  const makeTap = () => {
    const obj = {
      numberOfTaps: count => {
        obj._taps = count;
        return obj;
      },
      maxDuration: () => obj,
      onEnd: fn => {
        if (obj._taps === 2) handlers.doubleTapEnd = fn;
        else handlers.singleTapEnd = fn;
        return obj;
      }
    };
    return obj;
  };

  const sv = value => ({ value });
  const scale = sv(1);
  const tx = sv(0);
  const ty = sv(0);
  const stageWSV = sv(400);
  const stageHSV = sv(800);
  const docHeightSV = sv(2000);
  let lastZoomUi = 1;
  let lastSync = null;
  let toggledFullscreen = 0;

  const context = {
    useMemo: fn => fn(),
    clampWorklet: (v, min, max) => Math.max(min, Math.min(max, v)),
    cancelAnimation: () => {},
    withDecay: () => ty.value,
    withTiming: (target, _cfg, cb) => {
      if (cb) cb(true);
      return target;
    },
    runOnJS: fn => (...args) => fn(...args),
    Gesture: {
      Pinch: makePinch,
      Pan: makePan,
      Tap: makeTap,
      Exclusive: (...gestures) => gestures,
      Simultaneous: (...gestures) => gestures
    },
    PYQ_MIN_ZOOM: 1,
    PYQ_MAX_ZOOM: 3.5,
    PYQ_DOUBLE_TAP_ZOOM: 2.0,
    scale, tx, ty, stageWSV, stageHSV, docHeightSV,
    startScale: sv(1), startTx: sv(0), startTy: sv(0),
    startFocalContentX: sv(0), startFocalContentY: sv(0),
    lastSyncTy: sv(0),
    isPinching: sv(false),
    syncZoomUi: next => { lastZoomUi = next; },
    syncVisiblePageFromOffset: (tyVal, sVal) => { lastSync = { tyVal, sVal }; },
    toggleFullscreen: () => { toggledFullscreen += 1; }
  };

  runInNewContext(ts.transpileModule(gestureDecl.getText(source), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);

  // Focal-point pinch in clamps to [minTx, 0] and [minTy, 0]
  handlers.pinchStart({ focalX: 200, focalY: 400 });
  handlers.pinchUpdate({ scale: 2, focalX: 200, focalY: 400 });
  assert.equal(scale.value, 2);
  assert.equal(tx.value, -200);
  assert.equal(ty.value, -400);
  handlers.pinchEnd();
  handlers.pinchFinalize();
  assert.equal(lastZoomUi, 2);
  assert.deepEqual(lastSync, { tyVal: -400, sVal: 2 });

  // Pinch below 1 clamps to zoom floor 1 and resets tx to 0
  handlers.pinchStart({ focalX: 200, focalY: 400 });
  handlers.pinchUpdate({ scale: 0.1, focalX: 200, focalY: 400 });
  handlers.pinchFinalize();
  assert.equal(scale.value, 1);
  assert.equal(tx.value, 0);

  // Pan is ignored while a pinch is active
  const beforePinchPanTy = ty.value;
  handlers.pinchStart({ focalX: 200, focalY: 400 });
  handlers.panStart();
  handlers.panUpdate({ translationX: 120, translationY: -300 });
  assert.equal(ty.value, beforePinchPanTy);
  handlers.pinchFinalize();

  // Pan at scale 1 keeps tx locked to 0 and clamps ty
  handlers.panStart();
  handlers.panUpdate({ translationX: 120, translationY: -300 });
  assert.equal(tx.value, 0);
  assert.equal(ty.value, -300);

  // Double-tap zooms in to 2.0 around tap focal point, then back out to 1
  handlers.doubleTapEnd({ x: 200, y: 400 }, true);
  assert.equal(scale.value, 2);
  assert.equal(tx.value, -200);
  handlers.doubleTapEnd({ x: 200, y: 400 }, true);
  assert.equal(scale.value, 1);
  assert.equal(tx.value, 0);

  // Single-tap toggles fullscreen
  handlers.singleTapEnd({}, true);
  assert.equal(toggledFullscreen, 1);

  // Fullscreen safe-area padding, dark mode toggle, transfer pill, and empty-page guard
  assert.match(rawSource, /const pageCount = Math\.max\(1, Math\.floor\(material\.pageCount \|\| 1\)\);/);
  assert.match(rawSource, /fullscreen && \{ paddingTop: fullscreenTopPad, paddingBottom: fullscreenBottomPad \}/);
  assert.match(rawSource, /accessibilityLabel="Toggle reader dark mode"/);
  assert.match(rawSource, /bottomOffset=\{fullscreenBottomPad\}/);
  assert.match(rawSource, /\(busy \|\| !!notice\) && \(/);
  assert.match(rawSource, /darkPageVeil/);
});
