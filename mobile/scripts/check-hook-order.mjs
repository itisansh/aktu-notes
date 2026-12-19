import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { readingLayout } from '../components/reading-layout.ts';
import { capsuleMotion, computeCapsuleGeometry, computeShellWidth, tabIndexFromX, tabPositionFromX } from '../components/glass-tab-bar/tab-layout.ts';

const mobileRequire = createRequire(new URL('../package.json', import.meta.url));
const ts = mobileRequire('typescript');

// Reader/Results replace the library with an early return. Hooks below either
// return crash the release APK when switching screens, even though tsc passes.
function checkHookOrder(text) {
  const source = ts.createSourceFile('LibraryScreen.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const component = source.statements.find(node =>
    ts.isFunctionDeclaration(node) && node.name?.text === 'LibraryContent');
  assert.ok(component?.body, 'LibraryContent must exist');
  let returned = false;
  function visit(node) {
    if (ts.isFunctionLike(node)) return; // callbacks/components own their bodies
    if (ts.isReturnStatement(node)) returned = true;
    if (ts.isCallExpression(node)) {
      const name = ts.isIdentifier(node.expression) ? node.expression.text
        : ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : '';
      assert.ok(!returned || !/^use[A-Z]/.test(name), `${name} can be skipped by an earlier screen return`);
    }
    ts.forEachChild(node, visit);
  }
  component.body.statements.forEach(visit);
}

test('library hooks run before reader/results screen returns', () => {
  checkHookOrder(readFileSync(new URL('../screens/LibraryScreen.tsx', import.meta.url), 'utf8'));
});

test('Continue Reading can snap to the final document on narrow and wide screens', () => {
  for (const resumeWidth of [220, 360, 768, 1024]) {
    for (const count of [1, 2, 5]) {
      const { cardWidth, snapInterval, gap, tail } = readingLayout(resumeWidth, count);
      assert.ok(cardWidth > 0 && cardWidth <= resumeWidth);
      const maxOffset = count * cardWidth + (count - 1) * gap + tail - resumeWidth;
      assert.equal(maxOffset, (count - 1) * snapInterval);
    }
  }
});

test('guard detects the hook-order crash present in the older APK', () => {
  assert.throws(() => checkHookOrder(`function LibraryContent() {
    useState(null);
    if (reader) return <ReaderScreen />;
    const saved = useMemo(() => [], []);
    return <Library />;
  }`), /useMemo can be skipped/);
});


function screenStatements(file = 'LibraryScreen.tsx', componentName = 'LibraryContent', folder = 'screens') {
  const text = readFileSync(new URL('../' + folder + '/' + file, import.meta.url), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const component = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === componentName);
  return component.body.statements.map(node => node.getText(source));
}

const libraryStatements = () => screenStatements();

function evaluate(code, context) {
  return runInNewContext(ts.transpileModule(code, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText, context);
}

test('first run opens the walkthrough and only dismissal persists completion', async () => {
  const statements = screenStatements('App.tsx', 'App', '.');
  const setup = statements.find(text => text.startsWith('useEffect(') && text.includes('loadOnboardingSeen'));
  const dismiss = statements.find(text => text.startsWith('const dismissTutorial ='));
  for (const initialSeen of [false, true]) {
    let seen;
    let open = false;
    let writes = 0;
    const context = {
      useEffect: action => action(), useCallback: action => action,
      setReaderRotation() {}, clearSavedResultDetails() {},
      loadPreferences: async () => ({}), loadOnboardingSeen: async () => initialSeen,
      setPrefs() {}, setPrefsReady() {}, setOnboardingSeen: value => { seen = value; },
      setTutorialOpen: value => { open = value; },
      saveOnboardingSeen: async () => { writes++; },
      onboardingSeen: initialSeen
    };
    evaluate(setup, context);
    await new Promise(setImmediate);
    assert.equal(open, !initialSeen);
    assert.equal(seen, initialSeen);
    assert.equal(writes, 0);
    evaluate(dismiss + '\ndismissTutorial();', context);
    assert.equal(open, false);
    assert.equal(writes, initialSeen ? 0 : 1);
  }
});

test('dock expands on hold, deforms while scrubbing and stays within both shell sizes', () => {
  for (const width of [280, 360, 720]) {
    for (const progress of [0, 0.5, 1]) {
      const shell = computeShellWidth(width, progress);
      for (const pos of [0, 1.5, 3]) {
        const { capsuleW: w, capsuleH: h, centerX: x } = computeCapsuleGeometry({
          pos, tabCount: 4, fullBarWidth: width, collapseProgress: progress,
          expandedCenters: [], collapsedCenters: [], expandedSlotWidth: 0, collapsedSlotWidth: 0
        });
        assert.deepEqual(capsuleMotion(0, 0, w, h, x, shell), { scaleX: 1, scaleY: 1 });
        const hold = capsuleMotion(1, 0, w, h, x, shell);
        assert.ok(hold.scaleX > 1 && hold.scaleY > 1);
        for (const lag of [-2, 2]) {
          const moving = capsuleMotion(1.2, lag, w, h, x, shell);
          const half = w * moving.scaleX / 2;
          assert.ok(x - half >= -0.001 && x + half <= shell + 0.001);
          assert.ok(moving.scaleY < hold.scaleY && h * moving.scaleY <= h + 14);
          if (pos === 1.5) assert.ok(moving.scaleX > hold.scaleX);
        }
      }
    }
  }
});

test('tab preview lifts on finger-down and selects once on a valid release', () => {
  const source = screenStatements('GlassTabBar.tsx', 'GlassTabBar', 'components/glass-tab-bar').find(text => text.startsWith('const gesture ='));
  for (const collapseProgress of [0, 1]) {
    const events = {};
    const manual = {};
    for (const name of ['onTouchesDown','onTouchesMove','onTouchesUp','onTouchesCancelled','onFinalize']) {
      manual[name] = fn => { events[name] = fn; return manual; };
    }
    const ref = value => ({ value });
    const pressProgress = ref(0);
    const indicatorPos = ref(1);
    const selected = [];
    const manager = { activate() {}, end() { events.onFinalize({}, true); }, fail() { events.onFinalize({}, false); } };
    evaluate(source, {
      useMemo: fn => fn(), Gesture: { Manual: () => manual }, EXPANDED_HEIGHT: 72, COLLAPSED_HEIGHT: 56,
      count: 4, fullBarWidth: ref(360), collapseProgress: ref(collapseProgress),
      computeShellWidth, tabIndexFromX, tabPositionFromX, indicatorPos, targetPos: ref(1),
      pressProgress, selectedIndex: ref(1), pointerId: ref(-1), releasedIndex: ref(-1),
      pressOrigin: ref(null), lastScrubIndex: ref(-1),
      PRESS_SPRING: {}, INDICATOR_SPRING: {}, withSpring: value => value, runOnJS: fn => fn,
      profileHold: ref(0), profileHeld: ref(false), profileIndex: 3, hasProfileMenu: false,
      cancelAnimation() {}, withDelay: (_, animation) => animation, withTiming: value => value,
      pauseProfileTap() {}, cancelProfileTap() {}, triggerProfileMenu() {},
      triggerHaptic() {}, triggerScrubHaptic() {}, triggerSelection: value => { selected.push(value); }
    });
    const touch = (fraction, y = 20, numberOfTouches = 1) => ({
      numberOfTouches, changedTouches: [{id: 7, x: computeShellWidth(360, collapseProgress) * fraction, y}]
    });
    events.onTouchesDown(touch(.13), manager);
    assert.equal(pressProgress.value, 1);
    assert.equal(indicatorPos.value, 0);
    assert.deepEqual(selected, []);
    events.onTouchesMove(touch(.15), manager);
    assert.equal(indicatorPos.value, 0, "small finger movements should keep the highlight centered");
    events.onTouchesMove(touch(.86), manager);
    events.onTouchesUp(touch(.86), manager);
    events.onFinalize({}, true);
    assert.deepEqual(selected, [3]);
    assert.equal(pressProgress.value, 0);

    events.onTouchesDown(touch(.13), manager);
    events.onTouchesMove(touch(.13, -30), manager);
    assert.equal(indicatorPos.value, 1);
    assert.equal(pressProgress.value, 0);
    assert.deepEqual(selected, [3]);
  }
});

test('closing the PDF refreshes Continue Reading after the rendered page is saved', async () => {
  const close = libraryStatements().find(text => text.startsWith('const closeReader ='));
  const reader = screenStatements('ReaderScreen.tsx', 'ReaderScreen').filter(text =>
    /^const (persistReadingPosition|leaveReader|changed) =/.test(text));
  const writes = [];
  const refreshedPages = [];
  const owner = 'guest-current';
  const material = { _id: 'note' };
  let storedPage = 2;
  let finishSave;
  let closeCount = 0;
  const context = {
    owner, material,
    alive: { current: true },
    hasOpenedPdf: { current: false },
    closing: { current: false },
    currentPage: { current: 1 },
    timer: { current: undefined },
    useCallback: fn => fn,
    clearTimeout() {}, setTimeout() {},
    setPage() {}, setTotalPages() {}, setNotice() {},
    setReader() { closeCount++; },
    refresh() { refreshedPages.push(storedPage); },
    libraryStore: async () => ({
      savePage: (...args) => {
        writes.push(args);
        return new Promise(resolve => {
          finishSave = () => { storedPage = args[2]; resolve(); };
        });
      }
    })
  };
  const { leaveReader, changed } = evaluate(
    '(function () { ' + [close, 'const onClose = closeReader;', ...reader,
      'return { leaveReader, changed };'].join('\n') + ' })()', context);

  leaveReader();
  await new Promise(setImmediate);
  assert.deepEqual(writes, [], 'an unopened or failed PDF never creates a reading entry');
  assert.deepEqual(refreshedPages, [2]);

  context.closing.current = false;
  changed(5, 10);
  leaveReader();
  leaveReader();
  changed(6, 10);
  await new Promise(setImmediate);
  assert.equal(closeCount, 2, 'a repeated exit is ignored');
  assert.deepEqual(writes, [[owner, material, 5]]);
  assert.deepEqual(refreshedPages, [2], 'history cannot refresh while the last page write is pending');
  finishSave();
  await new Promise(setImmediate);
  assert.deepEqual(refreshedPages, [2, 5]);
});

test('Resources native callbacks execute after the Resources early return', () => {
  const statements = libraryStatements().filter(text => text.startsWith('const openSection =') || text.startsWith('if (showResources)'));
  for (const [action, section] of [['onOpenNotes', 'notes'], ['onOpenPyq', 'pyq'], ['onOpenCalculator', 'calculator'], ['onOpenResult', 'result']]) {
    for (const online of [true, false]) {
      const changes = {};
      const props = evaluate('(function () { ' + statements.join('\n') + ' })()', {
        React: { createElement: (_, props) => props }, ResourcesScreen: {}, showResources: true,
        prefs: { theme: 'light', year: '3' }, online,
        setShowResources: value => { changes.resources = value; },
        setShowCalculator: value => { changes.calculator = value; }, setShowResults: value => { changes.result = value; }, setNotice: () => {},
        setTab: value => { changes.tab = value; }, setBrowse: value => { changes.browse = value; },
        enterBrowseSection: (section, year) => ({ section, year }),
        setNotesStyle: () => {}, setMaterialSort: () => {}, setHighlightFilter: () => {}, clearBrowseSearch: () => {}, collapse: () => {}
      });
      assert.doesNotThrow(() => props[action]());
      if (section === 'calculator' || section === 'result') {
        assert.equal(changes[section], true);
        assert.equal(changes.resources, undefined, 'Back should return to Resources');
      } else if (!online) {
        assert.equal(changes.resources, false);
        assert.equal(changes.tab, 'downloads');
        assert.equal(changes.browse, undefined);
      } else {
        assert.equal(changes.resources, false);
        assert.equal(changes.tab, 'home');
        assert.equal(changes.browse.section, section);
      }
    }
  }
});

test('hardware Back returns non-Home tabs to Home and exits only at Home root', () => {
  const effect = libraryStatements().find(text => text.startsWith('useEffect(') && text.includes('hardwareBackPress'));
  for (const tab of ['home', 'search', 'downloads', 'profile']) {
    let handler;
    let nextTab = tab;
    evaluate(effect, {
      useEffect: fn => fn(), BackHandler: { addEventListener: (_, fn) => { handler = fn; return { remove() {} }; } },
      tutorialActive: false, showResults: false, showResources: false, showCalculator: false, showSubjectSyllabus: false,
      reader: null, isBrowseTab: tab === 'home' || tab === 'search', isDashboard: tab === 'home',
      browse: {}, tab, prefs: { year: '3' }, clearBrowseSearch() {}, expand() {},
      stepBackBrowseFlow: () => null, createInitialBrowseState: () => ({}), setBrowse() {},
      setTab: value => { nextTab = value; }
    });
    assert.equal(handler(), tab !== 'home', tab);
    assert.equal(nextTab, 'home', tab);
  }
});


test('nested screens own Back and browse steps unwind before Home', () => {
  const effect = libraryStatements().find(text => text.startsWith('useEffect(') && text.includes('hardwareBackPress'));
  for (const overlay of ['tutorialActive', 'showResults', 'showResources', 'showCalculator', 'showSubjectSyllabus', 'reader', 'browse']) {
    let handler;
    let removed = false;
    let changedBrowse;
    const previous = { step: 'subjects' };
    const context = {
      useEffect: fn => { const cleanup = fn(); cleanup?.(); },
      BackHandler: { addEventListener: (_, fn) => { handler = fn; return { remove() { removed = true; } }; } },
      tutorialActive: false, showResults: false, showResources: false, showCalculator: false, showSubjectSyllabus: false,
      reader: null, isBrowseTab: true, isDashboard: false, browse: {}, tab: 'search', prefs: { year: '3' },
      clearBrowseSearch() {}, expand() {}, stepBackBrowseFlow: () => previous,
      createInitialBrowseState: () => ({}), setBrowse: value => { changedBrowse = value; },
      setTab: () => { throw new Error('Nested Back must not change tabs'); }
    };
    if (overlay !== 'browse') context[overlay] = true;
    evaluate(effect, context);
    if (overlay.startsWith('show') || overlay === 'tutorialActive') assert.equal(handler, undefined);
    else {
      assert.equal(removed, true);
      assert.equal(handler(), overlay === 'browse');
      if (overlay === 'browse') assert.equal(changedBrowse, previous);
    }
  }
});


test('guest setup resolving after unmount is disposed without showing a stale library', async () => {
  const text=readFileSync(new URL('../screens/LibraryScreen.tsx',import.meta.url),'utf8');
  const source=ts.createSourceFile('LibraryScreen.tsx',text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const component=source.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='GuestLibrarySession');
  const effect=component.body.statements.find(node=>node.getText(source).startsWith('useEffect(')).getText(source);
  let resolve;let cleanup;let owner=null;let closed=0;
  evaluate(effect, {
    useEffect:fn=>{cleanup=fn();},attempt:0,setFailed() {},setSessionOwner:value=>{owner=value;},
    beginGuestLibrarySession:()=>new Promise(done=>{resolve=done;})
  });
  assert.equal(owner,null);
  cleanup();
  resolve({owner:'retired-guest',close:async()=>{closed++;}});
  await new Promise(done=>setImmediate(done));
  assert.equal(owner,null);assert.equal(closed,1);
});

test('guest setup failure does not display any previous guest library', async () => {
  const text=readFileSync(new URL('../screens/LibraryScreen.tsx',import.meta.url),'utf8');
  const source=ts.createSourceFile('LibraryScreen.tsx',text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const component=source.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='GuestLibrarySession');
  const effect=component.body.statements.find(node=>node.getText(source).startsWith('useEffect(')).getText(source);
  let failed=false;let owner=null;
  evaluate(effect, {
    useEffect:fn=>fn(),attempt:0,setFailed:value=>{failed=value;},setSessionOwner:value=>{owner=value;},
    beginGuestLibrarySession:async()=>{throw Error('storage unavailable');}
  });
  await new Promise(done=>setImmediate(done));
  assert.equal(failed,true);assert.equal(owner,null);
});


test('Relevant View all carries the selected academic preferences into Browse', () => {
  const statement=libraryStatements().find(text=>text.startsWith('const openRelevantInBrowse ='));
  let state;let tab;let collapsed=0;
  evaluate('(function () { '+statement+'; openRelevantInBrowse(); })()', {
    prefs:{preferredType:'all',preferredSource:'Bitwise Learning',year:'3',semester:5,branch:'CSE'},
    sectionHasEducator:()=>true,clearBrowseSearch() {},collapse:()=>{collapsed++;},setTab:value=>{tab=value;},setBrowse:value=>{state=value;}
  });
  assert.equal(tab,'search');assert.equal(collapsed,1);assert.equal(state.section,'notes');assert.equal(state.branch,'CSE');
  assert.equal(state.semester,5);assert.equal(state.browseYear,'3');assert.equal(state.selectedSource,'Bitwise Learning');
});
