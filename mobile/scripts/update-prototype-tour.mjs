import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const ts = createRequire(import.meta.url)('typescript');
const prototype = new URL('../../docs/aktu-notes-mobile-prototype-r2.html', import.meta.url);
const model = readFileSync(new URL('../services/tutorial-model.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(model, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
  .replace(/^export /gm, '');
const html = readFileSync(prototype, 'utf8');
const marker = /\/\/ BEGIN shared tutorial model[\s\S]*?\/\/ END shared tutorial model/;
if (!marker.test(html)) throw new Error('Prototype tutorial markers are missing');
writeFileSync(prototype, html.replace(marker, `// BEGIN shared tutorial model\n${code}// END shared tutorial model`));
