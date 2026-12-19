import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { isGuestFreeMaterial, LibraryError, readableMaterial } from '../services/types.ts';

const ts = createRequire(import.meta.url)('typescript');
function load(relative, mocks) {
  const module = { exports: {} };
  const source = readFileSync(new URL(relative, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  runInNewContext(compiled, { module, exports: module.exports, require: name => {
    assert.ok(name in mocks, `Unexpected import ${name}`);
    return mocks[name];
  } });
  return module.exports;
}

test('fullscreen follows app visibility and restores bars on unmount', () => {
  const calls = [];
  let onChange;
  let cleanup;
  let removed = false;
  const appState = { currentState: 'active', addEventListener: (_, callback) => {
    onChange = callback;
    return { remove: () => { removed = true; } };
  } };
  const native = { setFullscreen: async value => { calls.push(value); } };
  const reader = load('../services/reader-native.ts', {
    react: { useEffect: effect => { cleanup = effect(); } },
    'react-native': { Platform: { OS: 'android' }, AppState: appState },
    'expo-modules-core': { requireOptionalNativeModule: () => native }, './types': { LibraryError }
  });
  reader.useReaderFullscreen(true);
  onChange('active');
  onChange('inactive');
  onChange('background');
  onChange('active');
  onChange('active');
  cleanup();
  assert.deepEqual(calls, [true, false, true, false]);
  assert.equal(removed, true);
});

test('fullscreen exit ignores a delayed page tap and explicit controls stay responsive', () => {
  const changes = [];
  const clock = { current: 0 };
  const reader = load('../services/reader-native.ts', {
    react: {
      useEffect() {}, useRef: () => clock, useCallback: fn => fn,
      useState: initial => [initial, value => changes.push(typeof value === 'function' ? value(changes.at(-1) ?? initial) : value)]
    },
    'react-native': { Platform: { OS: 'ios' } },
    'expo-modules-core': {}, './types': { LibraryError }
  });
  const { toggleFullscreen, setFullscreen } = reader.useReaderControls();
  toggleFullscreen();
  toggleFullscreen();
  setFullscreen(false);
  toggleFullscreen();
  assert.deepEqual(changes, [true, false]);
  clock.current = 0;
  toggleFullscreen();
  assert.deepEqual(changes, [true, false, true]);
});

test('direct ChatGPT sharing checks PDF support before handing off the file', async () => {
  let available = false;
  const sent = [];
  const reader = load('../services/reader-native.ts', {
    react: {}, 'react-native': { Platform: { OS: 'android' } }, './types': { LibraryError },
    'expo-modules-core': { requireOptionalNativeModule: () => ({
      canSharePdfWithChatGpt: async () => available,
      sharePdfWithChatGpt: async path => { sent.push(path); }
    }) }
  });
  await assert.rejects(reader.sharePdfWithChatGpt('/cache/paper.pdf'), /cannot receive PDFs/);
  assert.equal(sent.length, 0);
  available = true;
  await reader.sharePdfWithChatGpt('/cache/paper.pdf');
  assert.deepEqual(sent, ['/cache/paper.pdf']);
});

test('ChatGPT export verifies the PDF, preserves guest rules and retains only successfully shared files', async () => {
  const material = { _id: 'a'.repeat(24), contentHash: 'b'.repeat(64), type: 'pyq', title: 'Paper', size: 100, pageCount: 1, guestAccessible: true };
  const sent = [];
  const removed = [];
  const requests = [];
  let valid = true;
  const exporter = load('../services/pyq-export.ts', {
    'react-native': { Platform: { OS: 'android', Version: 35 } },
    'react-native-blob-util': { fs: {
      dirs: { CacheDir: '/cache' }, exists: async () => true, ls: async () => [], mkdir: async () => {},
      stat: async () => ({ size: 100 }), hash: async () => valid ? material.contentHash : '0'.repeat(64),
      unlink: async path => { removed.push(path); }
    } },
    './api': { pyqExportUrl: id => `/materials/${id}/export` },
    './downloads': { downloadPdfToFile: async (url, path, signInRequired, _signal, progress) => { requests.push({ url, signInRequired, progress }); progress?.(0.5); } },
    './types': { isGuestFreeMaterial, LibraryError, readableMaterial },
    './reader-native': { sharePdfWithChatGpt: async path => { sent.push(path); } }
  });
  const progressCalls = [];
  assert.equal(await exporter.exportPyq(material, 'chatgpt', new AbortController().signal, v => progressCalls.push(v)), 'chatgpt');
  assert.equal(requests[0].signInRequired, false);
  assert.equal(typeof requests[0].progress, 'function');
  assert.deepEqual(progressCalls, [0.5]);
  assert.equal(removed.length, 0);
  assert.equal(sent.length, 1);
  valid = false;
  await assert.rejects(exporter.exportPyq(material, 'chatgpt', new AbortController().signal), /paper changed/);
  assert.equal(sent.length, 1);
  assert.equal(removed.length, 1);
  valid = true;
  await exporter.exportPyq({ ...material, guestAccessible: false }, 'chatgpt', new AbortController().signal);
  assert.equal(requests.at(-1).signInRequired, true);
  await assert.rejects(exporter.exportPyq({ ...material, type: 'notes' }, 'chatgpt', new AbortController().signal), /Only previous-year/);
});

test('dock measurements are dispatched without reading animation state on JavaScript', () => {
  const source = ts.createSourceFile('GlassTabBar.tsx', readFileSync(new URL('../components/glass-tab-bar/GlassTabBar.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const component = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'GlassTabBar');
  const measure = component.body.statements.find(node => node.getText(source).startsWith('const handleMeasureTab ='));
  let ui = false;
  const queue = [];
  const shared = initial => {
    let value = initial;
    return { get value() { assert.ok(ui, 'Synchronous animation read on JavaScript'); return value; },
      set value(next) { assert.ok(ui); value = next; } };
  };
  const expanded = shared([]);
  const slotWidth = shared(0);
  const context = {
    useCallback: callback => callback, runOnUI: callback => (...args) => { queue.push(() => callback(...args)); },
    collapseProgress: shared(0), count: 4, expandedCenters: expanded, collapsedCenters: shared([]),
    expandedSlotWidth: slotWidth, collapsedSlotWidth: shared(0)
  };
  const code = measure.getText(source) + '\nglobalThis.measure = handleMeasureTab;';
  runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  for (const index of [3, 1, 0, 2]) context.measure(index, index * 80, 80);
  assert.equal(queue.length, 4);
  ui = true;
  queue.forEach(callback => callback());
  assert.deepEqual(Array.from(expanded.value), [40, 120, 200, 280]);
  assert.equal(slotWidth.value, 80);
});

test('the default loader respects reduced motion and stops its native animation', async () => {
  const effects = [];
  const configs = [];
  let reducedMotion = null;
  let updateMotion;
  let starts = 0;
  let stops = 0;
  const turn = { setValue() {}, interpolate() { return '0deg'; } };
  const loader = load('../components/LoadingIndicator.tsx', {
    react: { useRef: () => ({ current: turn }), useState: () => [reducedMotion, value => { reducedMotion = value; }], useEffect: effect => { effects.push(effect); } },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
    'react-native': {
      View: 'View', StyleSheet: { create: value => value }, Easing: { linear: 'linear' },
      AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: (_, callback) => { updateMotion = callback; return { remove() {} }; } },
      Animated: { View: 'Animated.View', Value: function () { return turn; },
        timing: (_, config) => { configs.push(config); return {}; },
        loop: () => ({ start: () => { starts++; }, stop: () => { stops++; } }) }
    }
  });
  const render = () => { effects.length = 0; return loader.default({ accessibilityLabel: 'Opening PDF' }); };
  const first = render();
  const cleanupMotion = effects[0]();
  effects[1]();
  assert.equal(starts, 0);
  await Promise.resolve();
  render();
  const stopAnimation = effects[1]();
  assert.equal(starts, 1);
  assert.equal(configs[0].useNativeDriver, true);
  assert.equal(configs[0].isInteraction, false);
  updateMotion(true);
  stopAnimation();
  render();
  effects[1]();
  assert.equal(starts, 1);
  assert.equal(stops, 1);
  assert.equal(first.props.accessibilityLabel, 'Opening PDF');
  cleanupMotion();
});

test('ChatGPT icon uses the official blossom knot and PDF opening/downloading displays percentage below the loader', () => {
  const artwork = readFileSync(new URL('../components/StudyArtwork.tsx', import.meta.url), 'utf8');
  assert.match(artwork, /export function ChatIcon[\s\S]*M22\.2819 9\.8211/);

  const library = readFileSync(new URL('../screens/LibraryScreen.tsx', import.meta.url), 'utf8');
  assert.match(library, /const pct = Math\.round\(Math\.max\(0, Math\.min\(1, pyqTransferFraction\)\) \* 100\);/);
  assert.match(library, /accessibilityLabel="Opening PDF"[\s\S]{0,1200}\{`\$\{pct\}%`\}/);
  assert.match(library, /<TransferProgressPill theme=\{prefs\.theme\} bottomOffset=\{dockClearance \+ 10\} \/>/);
  assert.match(library, /const cancelActiveTransfer = useCallback\(\(\) => \{\s*pyqTransfer\.current\?\.abort\(\);/);
  assert.match(library, /<GuestPyqPreview[\s\S]{0,420}busy=\{pyqTransferBusy && !openingPdf\}[\s\S]{0,120}fraction=\{pyqTransferFraction\}[\s\S]{0,120}notice=\{notice\}[\s\S]{0,120}onCancel=\{cancelActiveTransfer\}/);

  const reader = readFileSync(new URL('../screens/ReaderScreen.tsx', import.meta.url), 'utf8');
  assert.match(reader, /renderActivityIndicator=\{\(progress\) =>/);
  assert.match(reader, /Math\.round\(Math\.max\(0, Math\.min\(1, progress\)\) \* 100\)/);
  assert.match(reader, /exportPyq\(material, action, controller\.signal, \(value\) =>/);
  assert.match(reader, /downloads\(\)\)\.save\(\s*owner,\s*material,\s*\(value\) =>/);
  assert.match(reader, /const cancelTransfer = useCallback\(/);
  assert.match(reader, /setTransferring\(false\)/);
});
