import { test as base, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

export { expect };
export const test = base.extend({
  coverageCapture: [async ({ page, browser, browserName }, use, info) => {
    if (process.env.PALMUI_BROWSER_COVERAGE !== '1') {
      await use();
      return;
    }
    if (browserName !== 'chromium') throw new Error('Browser coverage requires Chromium');
    const runId = process.env.PALMUI_BROWSER_COVERAGE_RUN_ID;
    if (!runId) throw new Error('Browser coverage must run through scripts/run-browser-coverage.mjs');
    const context = page.context();
    if (browser.contexts().length !== 1 || context.pages().length !== 1) {
      throw new Error('Unsupported browser coverage scope: multiple contexts or pages');
    }
    const unsupported = new Set();
    const newContext = browser.newContext, newPage = browser.newPage;
    const rejectCreation = name => async () => {
      unsupported.add(name);
      throw new Error('Unsupported browser coverage scope: ' + name);
    };
    const extraPage = () => unsupported.add('additional page');
    const earlyClose = () => unsupported.add('fixture page closed before capture');
    browser.newContext = rejectCreation('browser.newContext');
    browser.newPage = rejectCreation('browser.newPage');
    context.on('page', extraPage);
    page.on('close', earlyClose);
    let started = false;
    try {
      await page.coverage.startJSCoverage({ resetOnNavigation: false });
      started = true;
      await use();
    } finally {
      browser.newContext = newContext;
      browser.newPage = newPage;
      context.off('page', extraPage);
      page.off('close', earlyClose);
      if (started) {
        if (page.isClosed()) throw new Error('Unsupported browser coverage scope: fixture page closed before capture');
        const entries = (await page.coverage.stopJSCoverage()).filter(entry => {
          try {
            const url = new URL(entry.url);
            return url.origin === 'http://127.0.0.1:5174' && /^\/dist\/.+\.js$/.test(url.pathname);
          } catch { return false; }
        });
        if (unsupported.size) throw new Error('Unsupported browser coverage scope: ' + [...unsupported].join(', '));
        if (!entries.length) throw new Error('No Select module coverage captured: ' + info.title);
        await writeFile(info.outputPath('browser-coverage.json'), JSON.stringify({
          version: 1, runId, testId: info.testId, projectName: info.project.name,
          retry: info.retry, repeatEachIndex: info.repeatEachIndex,
          pageScope: 'fixture-page', entries,
        }));
      }
    }
  }, { auto: true }],
});
