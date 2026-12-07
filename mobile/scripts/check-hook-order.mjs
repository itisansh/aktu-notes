import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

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

test('guard detects the hook-order crash present in the older APK', () => {
  assert.throws(() => checkHookOrder(`function LibraryContent() {
    useState(null);
    if (reader) return <ReaderScreen />;
    const saved = useMemo(() => [], []);
    return <Library />;
  }`), /useMemo can be skipped/);
});
