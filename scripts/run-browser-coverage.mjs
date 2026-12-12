import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { collectFiles, summarizeBrowserCoverage } from './browser-coverage.mjs';
import { planBrowserCoverage, verifyBrowserCoverage } from './browser-coverage-manifest.mjs';

const require = createRequire(import.meta.url);
const resultRoot = resolve('test-results/browser-coverage');
const outputRoot = resolve('coverage/browser');
await rm(outputRoot, { recursive: true, force: true });
await rm(resultRoot, { recursive: true, force: true });
await mkdir(outputRoot, { recursive: true });
const cli = require.resolve('@playwright/test/cli');
const runId = randomUUID();
function runPlaywright(args, reportFile, coverage = false) {
  const run = spawnSync(process.execPath, [cli, 'test', '--project=chromium', ...args], {
    env: {
      ...process.env,
      PLAYWRIGHT_JSON_OUTPUT_FILE: resolve(outputRoot, reportFile),
      PALMUI_BROWSER_COVERAGE: coverage ? '1' : '0',
      PALMUI_BROWSER_COVERAGE_RUN_ID: runId,
    },
    stdio: 'inherit',
  });
  if (run.error) throw run.error;
  if (run.status !== 0) process.exit(run.status ?? 1);
}
runPlaywright(['--list', '--reporter=json'], 'discovery.json');
const plan = planBrowserCoverage(JSON.parse(await readFile(resolve(outputRoot, 'discovery.json'), 'utf8')));
await writeFile(resolve(outputRoot, 'plan.json'), JSON.stringify(plan, null, 2));
runPlaywright([
  '--grep-invert=@chromium-cdp', '--reporter=line,json', '--output=' + resultRoot,
], 'execution.json', true);
const files = await collectFiles(resultRoot, path => path.endsWith('/browser-coverage.json') || path.endsWith('\\browser-coverage.json'));
const captures = await Promise.all(files.map(async path => ({
  file: relative(resultRoot, path).replaceAll('\\', '/'),
  capture: JSON.parse(await readFile(path, 'utf8')),
})));
const manifest = verifyBrowserCoverage(plan,
  JSON.parse(await readFile(resolve(outputRoot, 'execution.json'), 'utf8')), captures, runId);
const report = await summarizeBrowserCoverage(captures.map(item => item.capture.entries), resolve('dist'), outputRoot);
await writeFile(resolve(outputRoot, 'completeness.json'), JSON.stringify(manifest, null, 2));
console.table(report.modules.map(row => ({ file: row.file, lines: row.lines.pct, functions: row.functions.pct, 'V8 blocks': row.v8Blocks.pct })));
console.log('BROWSER_COVERAGE_COMPLETENESS ' + JSON.stringify({
  discovered: manifest.discovered, applicable: manifest.applicable,
  excluded: manifest.excluded.length, executed: manifest.executed, captures: manifest.captures,
}));
console.log('BROWSER_COVERAGE ' + JSON.stringify(report));
