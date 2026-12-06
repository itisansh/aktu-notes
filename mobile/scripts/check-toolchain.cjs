const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { createRequire } = require('node:module');

const project = path.resolve(__dirname, '..');
process.chdir(project);
const fixture = fs.mkdtempSync(path.join(tmpdir(), 'aktu-toolchain-{check}-'));
try {
  fs.writeFileSync(path.join(fixture, 'keep.js'), 'export const value = 1;');
  fs.writeFileSync(path.join(fixture, 'skip.js'), 'export const value = 2;');
  const glob = require('glob');
  assert.deepEqual(glob.sync('*.js', { cwd: fixture, root: fixture, ignore: ['/skip.js'] }), ['keep.js']);
  const TestExclude = require('test-exclude');
  const coverage = new TestExclude({ cwd: fixture, extension: ['.js'], exclude: ['skip.js'] });
  assert.deepEqual(coverage.globSync().sort(), ['keep.js']);
  assert.equal(coverage.shouldInstrument(path.join(fixture, 'skip.js')), false);

  fs.writeFileSync(path.join(fixture, 'NativeToolchainProbe.ts'), `
    import type {TurboModule} from 'react-native';
    import {TurboModuleRegistry} from 'react-native';
    export interface Spec extends TurboModule { ping(value: string): string; }
    export default TurboModuleRegistry.getEnforcing<Spec>('NativeToolchainProbe');
  `);
  const codegen = require('@react-native/codegen/lib/cli/combine/combine-js-to-schema');
  assert.ok(codegen.combineSchemasInFileList([fixture], 'android').modules.NativeToolchainProbe);

  const cliRequire = createRequire(require.resolve('expo/bin/cli'));
  const cliRoot = path.dirname(cliRequire.resolve('@expo/cli/package.json'));
  const { PluginSchema } = require(path.join(cliRoot, 'build/src/start/server/DevToolsPlugin.schema.js'));
  const { createMCPDevToolsExtensionSchema } = require(path.join(cliRoot, 'build/src/start/server/createMCPDevToolsExtensionSchema.js'));
  const plugin = PluginSchema.parse({ packageName: 'probe', packageRoot: fixture, cliExtensions: {
    description: 'Compatibility check', entryPoint: 'probe.js', commands: [{
      name: 'check', title: 'Check', environments: ['mcp'], parameters: [{ name: 'limit', type: 'number' }]
    }]
  } });
  const schema = createMCPDevToolsExtensionSchema(plugin);
  assert.equal(schema.safeParse({ command: 'check', limit: 1 }).success, true);
  assert.equal(schema.safeParse({ command: 'invalid' }).success, false);
  assert.equal(schema.safeParse({ command: 'check', limit: 'invalid' }).success, false);
  assert.equal(schema.safeParse({ command: 'check', unexpected: true }).success, false);
  const middlewareRequire = createRequire(require.resolve('@react-native/dev-middleware/package.json'));
  assert.equal(typeof middlewareRequire('chromium-edge-launcher').Launcher.getFirstInstallation, 'function');

  const babel = require('@babel/core');
  const bar = babel.transformFileSync('components/glass-tab-bar/GlassTabBar.tsx');
  assert.ok(bar.code.includes('__workletHash'));
  const instrumented = babel.transformFileSync('App.tsx', { plugins: ['babel-plugin-istanbul'] });
  assert.ok(instrumented.code.includes('cov_'));
  console.log('Toolchain checks passed: glob exclusions, coverage, native codegen, Expo schemas, debugger API and Worklets.');
} finally {
  assert.equal(path.dirname(path.resolve(fixture)), path.resolve(tmpdir()));
  assert.ok(path.basename(fixture).startsWith('aktu-toolchain-{check}-'));
  fs.rmSync(fixture, { recursive: true, force: true });
}
