import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const source = ts.createSourceFile('GuestPyqPreview.tsx', readFileSync(new URL('../screens/GuestPyqPreview.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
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
