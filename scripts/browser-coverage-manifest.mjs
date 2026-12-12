function reportedTests(report) {
  if (!Array.isArray(report?.suites) || !Array.isArray(report.errors)) {
    throw new Error('Invalid Playwright JSON report');
  }
  if (report.errors.length) throw new Error('Playwright report contains errors');
  const rows = [];
  const visit = suite => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        if (test.projectName !== 'chromium') throw new Error('Unexpected project: ' + spec.id);
        if (test.expectedStatus !== 'passed') throw new Error('Unexpected expected status: ' + spec.id);
        rows.push({
          id: spec.id, title: spec.title, file: spec.file, line: spec.line,
          tags: spec.tags, test,
        });
      }
    }
    for (const child of suite.suites ?? []) visit(child);
  };
  for (const suite of report.suites) visit(suite);
  const ids = new Set();
  for (const row of rows) {
    if (typeof row.id !== 'string' || !row.id) throw new Error('Missing Playwright test identity');
    if (ids.has(row.id)) throw new Error('Duplicate test identity: ' + row.id);
    ids.add(row.id);
  }
  return rows;
}

export function planBrowserCoverage(discovery) {
  const tests = [], excluded = [];
  for (const { test, tags, ...row } of reportedTests(discovery)) {
    if (tags.some(tag => tag === 'chromium-cdp' || tag === '@chromium-cdp')) {
      excluded.push({ ...row, reason: 'Independent CDP lifecycle diagnostic; not run under coverage instrumentation' });
    } else tests.push(row);
  }
  if (!tests.length) throw new Error('No ordinary Chromium tests discovered');
  return { discovered: tests.length + excluded.length, tests, excluded };
}

export function verifyBrowserCoverage(plan, execution, captureFiles, runId) {
  const expected = new Map(plan.tests.map(row => [row.id, row]));
  const executed = new Map();
  for (const row of reportedTests(execution)) {
    if (!expected.has(row.id)) throw new Error('Unexpected execution: ' + row.id);
    const { results, status } = row.test;
    if (results.length !== 1 || results[0].retry !== 0) {
      throw new Error('Retried or repeated execution: ' + row.id);
    }
    if (status !== 'expected' || results[0].status !== 'passed' || results[0].errors.length) {
      throw new Error('Unsuccessful execution: ' + row.id);
    }
    executed.set(row.id, row);
  }
  for (const id of expected.keys()) {
    if (!executed.has(id)) throw new Error('Missing execution: ' + id);
  }

  const captures = new Map();
  for (const { file, capture } of captureFiles) {
    const id = capture?.testId;
    if (!expected.has(id)) throw new Error('Unexpected capture: ' + id);
    if (captures.has(id)) throw new Error('Duplicate capture: ' + id);
    if (capture.version !== 1 || !runId || capture.runId !== runId ||
        capture.projectName !== 'chromium' || capture.retry !== 0 ||
        capture.repeatEachIndex !== 0 || capture.pageScope !== 'fixture-page') {
      throw new Error('Incompatible capture: ' + id);
    }
    if (!Array.isArray(capture.entries) || !capture.entries.length) throw new Error('Empty capture: ' + id);
    captures.set(id, { file, modules: capture.entries.length });
  }
  for (const id of expected.keys()) {
    if (!captures.has(id)) throw new Error('Missing capture: ' + id);
  }

  return {
    version: 1, runId, browser: 'chromium', pageScope: 'fixture-page',
    discovered: plan.discovered, applicable: expected.size,
    executed: executed.size, captures: captures.size, excluded: plan.excluded,
    tests: plan.tests.map(row => ({
      ...row, status: 'passed', retry: 0,
      capture: captures.get(row.id).file, modules: captures.get(row.id).modules,
    })),
    limits: [
      'Captures cover the single Playwright page fixture used by every current ordinary case. Multi-page or separately launched browser coverage is not supported.',
      'The CDP lifecycle diagnostic runs separately without coverage instrumentation.',
      'Lines describe the JavaScript served to Chromium; V8 blocks are not semantic source branches or combined Node/browser coverage.',
    ],
  };
}
