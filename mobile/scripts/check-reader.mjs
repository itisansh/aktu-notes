import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

import { clampReaderZoom, DEFAULT_READER_ZOOM, MAX_READER_ZOOM, MIN_READER_ZOOM } from '../services/reader-controls.ts';

const ts = createRequire(import.meta.url)('typescript');
const rawSource = readFileSync(new URL('../screens/GuestPyqPreview.tsx', import.meta.url), 'utf8');
const source = ts.createSourceFile('GuestPyqPreview.tsx', rawSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'GuestPyqPreview');
const callbacks = ['persistPage', 'close', 'visibleChanged'];
const declarations = component.body.statements.filter(node => ts.isVariableStatement(node) &&
  node.declarationList.declarations.some(declaration => callbacks.includes(declaration.name.getText(source))));

function reader() {
  const writes = [];
  const currentPage = { current: 1 };
  const loaded = { current: new Set([1, 2, 3]) };
  const saved = { current: Promise.resolve() };
  const leaving = { current: false };
  let completion;
  let displayed = 1;
  const context = {
    useCallback: callback => callback, currentPage, loaded, saved, leaving,
    owner: 'guest-test', material: { _id: 'paper' },
    libraryStore: async () => ({ savePage: async (owner, material, page) => { writes.push({ owner, id: material._id, page }); } }),
    setPage: page => { displayed = page; },
    onClose: promise => { completion = promise; }
  };
  const code = declarations.map(node => node.getText(source)).join('\n') + '\nglobalThis.readerCallbacks = { persistPage, close, visibleChanged };';
  runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { ...context.readerCallbacks, writes, saved, loaded, get displayed() { return displayed; }, get completion() { return completion; } };
}

test('scrolling persists the visible loaded page in order, including the final position on Back', async () => {
  const view = reader();
  view.visibleChanged({ viewableItems: [{ item: 2 }, { item: 3 }] });
  view.visibleChanged({ viewableItems: [{ item: 3 }] });
  view.close();
  await view.completion;
  assert.equal(view.displayed, 3);
  assert.deepEqual(view.writes.map(write => write.page), [2, 3, 3]);
  assert.ok(view.writes.every(write => write.owner === 'guest-test' && write.id === 'paper'));
  view.visibleChanged({ viewableItems: [{ item: 1 }] });
  await view.saved.current;
  assert.equal(view.displayed, 3);
});

test('prefetched and failed pages do not replace the reading position', async () => {
  const view = reader();
  view.loaded.current.delete(2);
  view.visibleChanged({ viewableItems: [] });
  view.visibleChanged({ viewableItems: [{ item: 2 }] });
  await view.saved.current;
  assert.equal(view.writes.length, 0);
  view.loaded.current.add(2);
  view.persistPage(2);
  await view.saved.current;
  assert.equal(view.writes[0].page, 2);
});

test('GuestPyqPreview supports finger pinch-to-zoom and double-tap zoom within reader bounds', () => {
  assert.match(rawSource, /Gesture\.Pinch\(\)/);
  assert.match(rawSource, /Gesture\.Tap\(\)\s*\.numberOfTaps\(2\)/);
  assert.match(rawSource, /GestureDetector/);

  const zoomDecl = component.body.statements.find(node => ts.isVariableStatement(node) &&
    node.declarationList.declarations.some(d => d.name.getText(source) === 'zoomGesture'));
  assert.ok(zoomDecl);

  const handlers = {};
  const makePinch = () => {
    const obj = {
      onUpdate: fn => { handlers.pinchUpdate = fn; return obj; },
      onFinalize: fn => { handlers.pinchFinalize = fn; return obj; }
    };
    return obj;
  };
  const makeTap = () => {
    const obj = {
      numberOfTaps: () => obj,
      onEnd: fn => { handlers.tapEnd = fn; return obj; }
    };
    return obj;
  };

  let committed = DEFAULT_READER_ZOOM;
  const baseZoom = { value: DEFAULT_READER_ZOOM };
  const pinchScale = { value: 1 };
  const context = {
    useMemo: fn => fn(),
    Gesture: {
      Pinch: makePinch,
      Tap: makeTap,
      Simultaneous: (...gestures) => gestures
    },
    MIN_READER_ZOOM,
    MAX_READER_ZOOM,
    DEFAULT_READER_ZOOM,
    baseZoom,
    pinchScale,
    runOnJS: fn => value => fn(value),
    withTiming: target => target,
    commitZoom: next => {
      committed = clampReaderZoom(next);
      baseZoom.value = committed;
      pinchScale.value = 1;
    }
  };
  runInNewContext(ts.transpileModule(zoomDecl.getText(source), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);

  // Pinch in -> clamps at MAX_READER_ZOOM
  handlers.pinchUpdate({ scale: 1.8 });
  assert.equal(pinchScale.value, 1.8);
  handlers.pinchFinalize({}, true);
  assert.equal(committed, 1.8);

  // Pinch out -> clamps at MIN_READER_ZOOM
  handlers.pinchUpdate({ scale: 0.1 });
  assert.ok(Math.abs(baseZoom.value * pinchScale.value - MIN_READER_ZOOM) < 1e-6);
  handlers.pinchFinalize({}, true);
  assert.equal(committed, MIN_READER_ZOOM);

  // Double tap toggles between DEFAULT_READER_ZOOM and 1.65
  handlers.tapEnd({}, true);
  assert.equal(committed, 1.65);
  handlers.tapEnd({}, true);
  assert.equal(committed, DEFAULT_READER_ZOOM);

  // Guard against empty page lists, post-pinch useLayoutEffect sync, and overlay transfer feedback
  assert.match(rawSource, /const pageCount = Math\.max\(1, Math\.floor\(material\.pageCount \|\| 1\)\);/);
  assert.match(rawSource, /useLayoutEffect\(\(\) => \{\s*baseZoom\.value = zoom;\s*pinchScale\.value = 1;/);
  assert.match(rawSource, /onScrollToIndexFailed=/);
  assert.match(rawSource, /\(busy \|\| !!notice\) && \(/);
});
