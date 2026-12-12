import { spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { collectFiles, summarizeBrowserCoverage } from './browser-coverage.mjs';

const require = createRequire(import.meta.url);
const resultRoot = resolve('test-results/browser-coverage');
const outputRoot = resolve('coverage/browser');
await rm(outputRoot, { recursive: true, force: true });
const cli = require.resolve('@playwright/test/cli');
const run = spawnSync(process.execPath, [
  cli, 'test', 'tests/browser/select.spec.mjs', '--project=chromium', '--output=' + resultRoot,
], {
  env: { ...process.env, PALMUI_BROWSER_COVERAGE: '1' },
  stdio: 'inherit',
});
if (run.error) throw run.error;
if (run.status !== 0) process.exit(run.status ?? 1);
const files = await collectFiles(resultRoot, path => path.endsWith('/browser-coverage.json') || path.endsWith('\\browser-coverage.json'));
const captures = await Promise.all(files.map(async path => JSON.parse(await readFile(path, 'utf8'))));
const report = await summarizeBrowserCoverage(captures, resolve('dist'), outputRoot);
console.table(report.modules.map(row => ({ file: row.file, lines: row.lines.pct, functions: row.functions.pct, 'V8 blocks': row.v8Blocks.pct })));
console.log('BROWSER_COVERAGE ' + JSON.stringify(report));
