import test from 'node:test';
import assert from 'node:assert/strict';
import { planBrowserCoverage, verifyBrowserCoverage } from '../scripts/browser-coverage-manifest.mjs';

const cases = [
  { id: 'alpha', title: 'first ordinary case', tags: [] },
  { id: 'beta', title: 'second ordinary case', tags: [] },
  { id: 'lifetime', title: 'independent lifecycle diagnostic', tags: ['chromium-cdp'] },
];
const report = (selected = cases, executed = false) => ({
  errors: [],
  suites: [{ title: 'suite', specs: selected.map(item => ({
    ...item, file: 'example.spec.mjs', line: 1, column: 1,
    tests: [{
      projectName: 'chromium', expectedStatus: 'passed',
      status: executed ? 'expected' : 'skipped',
      results: executed ? [{ status: 'passed', retry: 0, errors: [] }] : [],
    }],
  })) }],
});
const capture = id => ({
  file: `${id}/browser-coverage.json`,
  capture: {
    version: 1, runId: 'current-run', testId: id, projectName: 'chromium',
    retry: 0, repeatEachIndex: 0, pageScope: 'fixture-page',
    entries: [{ url: 'http://127.0.0.1:5174/dist/example.js' }],
  },
});
const ordinary = cases.slice(0, 2);
const execution = () => report(ordinary, true);
const captures = () => [capture('alpha'), capture('beta')];
const verify = (observed = captures(), run = execution()) =>
  verifyBrowserCoverage(planBrowserCoverage(report()), run, observed, 'current-run');

test('browser coverage accounts for every ordinary test and explicitly separates the CDP diagnostic', () => {
  const manifest = verify();
  assert.deepEqual(
    [manifest.discovered, manifest.applicable, manifest.executed, manifest.captures],
    [3, 2, 2, 2],
  );
  assert.deepEqual(manifest.tests.map(item => [item.id, item.capture]), [
    ['alpha', 'alpha/browser-coverage.json'], ['beta', 'beta/browser-coverage.json'],
  ]);
  assert.equal(manifest.excluded.length, 1);
  assert.equal(manifest.excluded[0].id, 'lifetime');
  assert.match(manifest.excluded[0].reason, /independent.*CDP/i);
});

test('browser coverage rejects missing, duplicate and foreign execution or capture observations', () => {
  assert.throws(() => verify([capture('alpha')]), /Missing capture.*beta/);
  assert.throws(() => verify([...captures(), capture('alpha')]), /Duplicate capture.*alpha/);
  assert.throws(() => verify([...captures(), capture('unrelated')]), /Unexpected capture.*unrelated/);
  assert.throws(() => verify(captures(), report([ordinary[0]], true)), /Missing execution.*beta/);
  assert.throws(() => verify(captures(), report([...ordinary, ordinary[0]], true)), /Duplicate.*alpha/);
  assert.throws(() => verify(captures(), report(cases, true)), /Unexpected execution.*lifetime/);
});

test('browser coverage rejects unsuccessful, skipped, retried and empty observations', () => {
  for (const status of ['failed', 'skipped', 'timedOut', 'interrupted']) {
    const run = execution();
    run.suites[0].specs[1].tests[0].results[0].status = status;
    assert.throws(() => verify(captures(), run), /Unsuccessful execution.*beta/);
  }
  const retried = execution();
  retried.suites[0].specs[1].tests[0].results.push({ status: 'passed', retry: 1, errors: [] });
  assert.throws(() => verify(captures(), retried), /Retried or repeated execution.*beta/);
  const unexpected = execution();
  unexpected.suites[0].specs[1].tests[0].expectedStatus = 'failed';
  assert.throws(() => verify(captures(), unexpected), /Unexpected expected status.*beta/);
  const empty = captures();
  empty[1].capture.entries = [];
  assert.throws(() => verify(empty), /Empty capture.*beta/);
  const errors = execution();
  errors.errors.push({ message: 'worker failure after test completion' });
  assert.throws(() => verify(captures(), errors), /Playwright report contains errors/);
});

test('browser coverage binds observations to the current run, project and supported page scope', () => {
  for (const [field, value] of [
    ['runId', 'previous-run'], ['projectName', 'firefox'], ['version', 0],
    ['retry', 1], ['repeatEachIndex', 1], ['pageScope', 'unknown'],
  ]) {
    const observed = captures();
    observed[1].capture[field] = value;
    assert.throws(() => verify(observed), /Incompatible capture.*beta/);
  }
  const wrongProject = execution();
  wrongProject.suites[0].specs[1].tests[0].projectName = 'webkit';
  assert.throws(() => verify(captures(), wrongProject), /Unexpected project.*beta/);
  assert.throws(() => planBrowserCoverage(report([])), /No ordinary Chromium tests discovered/);
});
