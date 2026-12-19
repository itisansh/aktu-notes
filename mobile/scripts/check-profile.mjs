import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { accountPhotoUrl, defaultAvatar, parseAvatarId } from '../services/avatars.ts';
import { accountId } from '../services/types.ts';
import { computeShellWidth, tabIndexFromX, tabPositionFromX } from '../components/glass-tab-bar/tab-layout.ts';

const ts = createRequire(import.meta.url)('typescript');
function statements(file, name) {
  const source = ts.createSourceFile(file, readFileSync(new URL(file, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const component = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  return component.body.statements.map(node => node.getText(source));
}
const dock = statements('../components/glass-tab-bar/GlassTabBar.tsx', 'GlassTabBar');
function evaluate(code, context) {
  runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
}

test('account photos are safe defaults and explicit avatar choices survive Google sign-in', () => {
  assert.equal(accountPhotoUrl('http://example.com/photo'), undefined);
  assert.equal(accountPhotoUrl('https://user:password@example.com/photo'), undefined);
  const photo = accountPhotoUrl('https://lh3.googleusercontent.com/photo');
  assert.ok(photo);
  assert.equal(defaultAvatar(null, photo), 'account-photo');
  assert.equal(defaultAvatar('initials', photo), 'initials');
  assert.equal(defaultAvatar('fox', photo), 'fox');
  assert.equal(defaultAvatar(null), 'initials');
});

test('avatar persistence distinguishes a new account from initials and isolates account choices', async () => {
  const source = ts.createSourceFile('preferences.ts', readFileSync(new URL('../services/preferences.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const functions = source.statements.filter(node => ts.isFunctionDeclaration(node) && ['loadAccountAvatar', 'saveAccountAvatar'].includes(node.name?.text));
  const rows = new Map();
  const context = {
    parseAvatarId, accountId,
    getDb: async () => ({
      getFirstAsync: async (_, [key]) => rows.has(key) ? { value: rows.get(key) } : null,
      runAsync: async (_, [key, value]) => { rows.set(key, value); }
    })
  };
  const code = functions.map(node => node.getText(source).replace(/^export /, '')).join('\n');
  evaluate(code + '\nglobalThis.store = { loadAccountAvatar, saveAccountAvatar };', context);
  const first = 'a'.repeat(24), second = 'b'.repeat(24);
  assert.equal(await context.store.loadAccountAvatar(first), null);
  await context.store.saveAccountAvatar(first, 'initials');
  assert.equal(await context.store.loadAccountAvatar(first), 'initials');
  assert.equal(await context.store.loadAccountAvatar(second), null);
  await context.store.saveAccountAvatar(second, 'account-photo');
  assert.equal(await context.store.loadAccountAvatar(second), 'account-photo');
  assert.equal(await context.store.loadAccountAvatar(first), 'initials');
});

test('profile single tap selects once and double tap opens Settings plus account options', () => {
  const timers = new Map();
  const selections = [];
  let menus = 0;
  let id = 0;
  const context = {
    useCallback: callback => callback, profileIndex: 3,
    profileMenuRef: { current: () => { menus++; } }, pendingProfileTap: { current: undefined },
    selectIndexRef: { current: index => { selections.push(index); } },
    setTimeout: callback => { timers.set(++id, callback); return id; }, clearTimeout: timer => timers.delete(timer),
    runOnUI: callback => callback, targetPos: { value: 0 }, selectedIndex: { value: 0 }, indicatorPos: { value: 0 },
    INDICATOR_SPRING: {}, withSpring: value => value
  };
  const chosen = dock.filter(text => /^const (triggerSelection|triggerProfileMenu|pauseProfileTap|cancelProfileTap) =/.test(text));
  evaluate(chosen.join('\n') + '\nglobalThis.actions = { triggerSelection, triggerProfileMenu, pauseProfileTap, cancelProfileTap };', context);
  const actions = context.actions;
  actions.triggerSelection(3);
  assert.equal(selections.length, 0);
  const single = [...timers.values()][0]; timers.clear(); single();
  assert.deepEqual(selections, [3]);
  context.selectedIndex.value = 0;
  context.targetPos.value = 0;
  context.indicatorPos.value = 0;
  actions.triggerSelection(3);
  actions.pauseProfileTap();
  actions.triggerSelection(3);
  assert.equal(menus, 1);
  assert.equal(context.selectedIndex.value, 3);
  assert.equal(context.targetPos.value, 3);
  assert.equal(context.indicatorPos.value, 3);
  assert.equal(timers.size, 0);
  assert.deepEqual(selections, [3]);
  actions.triggerSelection(3);
  actions.triggerSelection(0);
  assert.equal(timers.size, 0);
  assert.deepEqual(selections, [3, 0]);
});

test('profile hold opens Settings plus account options without reverting and cancelled holds stay closed', () => {
  const events = {};
  const manual = {};
  for (const name of ['onTouchesDown', 'onTouchesMove', 'onTouchesUp', 'onTouchesCancelled', 'onFinalize']) {
    manual[name] = callback => { events[name] = callback; return manual; };
  }
  const ref = value => ({ value });
  const hold = ref(0);
  let menus = 0;
  const selected = [];
  const context = {
    useMemo: callback => callback(), Gesture: { Manual: () => manual },
    count: 4, EXPANDED_HEIGHT: 72, COLLAPSED_HEIGHT: 56, fullBarWidth: ref(360), collapseProgress: ref(0),
    computeShellWidth, tabIndexFromX, tabPositionFromX, indicatorPos: ref(1), targetPos: ref(1),
    pressProgress: ref(0), selectedIndex: ref(1), pointerId: ref(-1), releasedIndex: ref(-1),
    pressOrigin: ref(null), lastScrubIndex: ref(-1),
    profileHold: hold, profileHeld: ref(false), profileIndex: 3, hasProfileMenu: true,
    PRESS_SPRING: {}, INDICATOR_SPRING: {}, withSpring: value => value, runOnJS: callback => callback,
    ReduceMotion: { Never: 'never' },
    withDelay: (duration, animation, reducedMotion) => {
      assert.equal(duration, 500);
      assert.equal(reducedMotion, 'never');
      return animation;
    },
    withTiming: (_, options, callback) => ({ finish: callback }),
    cancelAnimation: value => { if (value.value?.finish) value.value.finish(false); value.value = 0; },
    triggerHaptic() {}, triggerScrubHaptic() {}, pauseProfileTap() {}, cancelProfileTap() {},
    triggerSelection: index => { selected.push(index); },
    triggerProfileMenu: () => {
      menus++;
      context.selectedIndex.value = 3;
      context.targetPos.value = 3;
      context.indicatorPos.value = 3;
    }
  };
  evaluate(dock.find(text => text.startsWith('const gesture =')), context);
  const manager = { activate() {}, end: () => events.onFinalize({}, true), fail: () => events.onFinalize({}, false) };
  const touch = y => ({ numberOfTouches: 1, changedTouches: [{ id: 7, x: 315, y }] });
  events.onTouchesDown(touch(20), manager);
  assert.equal(menus, 0);
  hold.value.finish(true);
  assert.equal(menus, 1);
  events.onTouchesUp(touch(20), manager);
  assert.deepEqual(selected, []);
  assert.equal(context.selectedIndex.value, 3);
  assert.equal(context.indicatorPos.value, 3);
  context.selectedIndex.value = 1;
  context.targetPos.value = 1;
  context.indicatorPos.value = 1;
  events.onTouchesDown(touch(20), manager);
  events.onTouchesMove(touch(-40), manager);
  assert.equal(menus, 1);
  assert.equal(context.indicatorPos.value, 1);
  assert.deepEqual(selected, []);

  const openMenu = statements('../screens/LibraryScreen.tsx', 'LibraryContent').find(text => text.startsWith('const openAccountMenu ='));
  const opened = [];
  evaluate(openMenu + '\nopenAccountMenu();', {
    useCallback: fn => fn,
    stopScrollTracking: () => opened.push('stop'),
    expand: () => opened.push('expand'),
    setTab: t => opened.push(`tab:${t}`),
    setAccountMenuOpen: v => opened.push(`modal:${v}`)
  });
  assert.deepEqual(opened, ['stop', 'expand', 'tab:profile', 'modal:true']);
});

test('guest Settings selection opens the login card and signed-in selection stays in Settings', () => {
  const callback = statements('../screens/LibraryScreen.tsx', 'LibraryContent').find(text => text.startsWith('const handleTabSelect ='));
  for (const owner of ['', 'account']) {
    let signIns = 0;
    const tabs = [];
    const context = {
      useCallback: callback => callback, owner, online: true, tab: 'home', section: null, subject: null,
      search: '', browseStep: 'sources', selectedSource: null, prefs: {},
      stopScrollTracking() {}, expand() {}, refresh() {}, clearBrowseSearch() {},
      onSignIn: () => { signIns++; }, setTab: tab => tabs.push(tab), setNotice() {}
    };
    evaluate(callback + '\nglobalThis.select = handleTabSelect;', context);
    context.select('profile');
    assert.deepEqual(tabs, ['profile']);
    assert.equal(signIns, owner ? 0 : 1);
  }
});

test('offline mode defaults to Library, allows Home/Search/Settings tabs, and scopes offline banner to Library', () => {
  const source = readFileSync(new URL('../screens/LibraryScreen.tsx', import.meta.url), 'utf8');
  assert.match(source, /const \[tab, setTab\] = useState<TabKey>\(online \? 'home' : 'downloads'\);/);
  assert.match(source, /\{!online && tab === 'downloads' && \(/);
  assert.doesNotMatch(source, /if \(!online && \(next === 'home' \|\| next === 'search'\)\)/);

  const callback = statements('../screens/LibraryScreen.tsx', 'LibraryContent').find(text => text.startsWith('const handleTabSelect ='));
  const tabs = [];
  let signIns = 0;
  const context = {
    useCallback: fn => fn, owner: '', online: false, tab: 'downloads', section: null, subject: null,
    search: '', browseStep: 'sources', selectedSource: null, prefs: { year: '' },
    stopScrollTracking() {}, expand() {}, refresh: async () => {}, clearBrowseSearch() {},
    createInitialBrowseState: () => ({}), enterBrowseSection: () => ({}),
    setBrowse() {}, setNotesStyle() {}, setHighlightFilter() {},
    onSignIn: () => { signIns++; }, setTab: t => tabs.push(t), setNotice() {}
  };
  evaluate(callback + '\nglobalThis.select = handleTabSelect;', context);
  context.select('home');
  context.select('search');
  context.select('profile');
  assert.deepEqual(tabs, ['home', 'search', 'profile']);
  assert.equal(signIns, 0);
});
