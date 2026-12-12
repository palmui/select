import { test, expect } from './coverage-fixture.mjs';

test('virtual select adapts to typography without resize-delivery errors', async ({ page }) => {
  await page.addInitScript(() => {
    window.selectResizeErrors = [];
    // ResizeObserver delivery errors are real window ErrorEvents. Some
    // browser protocols do not also expose them through pageerror.
    window.addEventListener('error', event => window.selectResizeErrors.push(event.message));
  });
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('/tests/browser/virtual-height.html?nullable=false&variant=default&top=0&bottom=0');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  const combo = page.getByRole('combobox', { name: 'Virtual height' });
  const list = page.getByRole('listbox');
  const state = () => list.evaluate(element => {
    const rows = [...element.querySelectorAll('[role="option"]')];
    const row = rows[0], label = row?.querySelector('.option-label');
    if (!row || !label) return null;
    const box = row.getBoundingClientRect(), content = label.getBoundingClientRect();
    const top = element.getBoundingClientRect().top + element.clientTop;
    const anchor = rows.find(node => {
      const rect = node.getBoundingClientRect();
      return rect.top <= top && rect.bottom > top;
    });
    return {
      height: box.height,
      contained: content.top >= box.top + 3.9 && content.bottom <= box.bottom - 3.9,
      anchor: anchor?.getAttribute('aria-label'),
      count: rows.length,
    };
  });
  try {
    await combo.click();
    await expect.poll(async () => (await state())?.height).toBe(32);
    await list.evaluate(element => { element.scrollTop = 3208; });
    await expect.poll(async () => (await state())?.anchor).toBe('Row 100');
    await page.evaluate(() => {
      document.getElementById('native-height-audit').style.setProperty('--audit-font', '32px');
    });
    await expect.poll(async () => (await state())?.height).toBe(56);
    const after = await state();
    expect(after).toMatchObject({ height: 56, contained: true, anchor: 'Row 100' });
    expect(after.count).toBeLessThan(60);
    // Let native rendering deliver any remaining observer notifications;
    // no component clock or observer is replaced by this observation barrier.
    await page.evaluate(() => new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    expect(await page.evaluate(() => window.heightAudit.selection())).toEqual([0]);
    expect(await page.evaluate(() => window.heightAudit.changes)).toEqual([]);
    expect(await page.evaluate(() => window.selectResizeErrors)).toEqual([]);
  } finally {
    await page.evaluate(() => window.heightAudit.destroy());
  }
  await expect(combo).toHaveCount(0);
});

for (const action of ['close', 'destroy']) {
test(`virtual select retires pending resize work on ${action}`, async ({ page }) => {
  await page.addInitScript(() => {
    window.selectResizeErrors = [];
    window.addEventListener('error', event => window.selectResizeErrors.push(event.message));
  });
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('/tests/browser/virtual-height.html?nullable=false&variant=default&top=0&bottom=0');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  const combo = page.getByRole('combobox', { name: 'Virtual height' });
  const list = page.getByRole('listbox');
  try {
    await combo.click();
    await expect.poll(() => list.getByRole('option').first().evaluate(row => row.getBoundingClientRect().height)).toBe(32);
    const retired = await page.evaluate(async action => {
      const host = document.getElementById('native-height-audit');
      const trigger = host.querySelector('button[role="combobox"]');
      const panel = host.querySelector('[popover]');
      const list = host.querySelector('[role="listbox"]');
      let probe;
      try {
        // A visible row can still precede the opening observer's position
        // frame. Let that frame run before observing a replaceable label.
        await new Promise(resolve => {
          probe = new ResizeObserver(() => {
            probe.disconnect();
            requestAnimationFrame(resolve);
          });
          probe.observe(list);
        });
        const label = list.querySelector('.option-label');
        const initialHeight = label.getBoundingClientRect().height;
        // A consumer's real observer retires the control after its own
        // observer has received the typography change, before the next frame.
        await new Promise(resolve => {
          probe = new ResizeObserver(entries => {
            if (!entries.some(entry => entry.target === label && entry.contentRect.height > initialHeight)) return;
            probe.disconnect();
            if (action === 'close') trigger.click();
            else window.heightAudit.destroy();
            resolve();
          });
          probe.observe(label);
          host.style.setProperty('--audit-font', '32px');
        });
        const markup = panel.outerHTML;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return {
          unchangedOwnedMarkup: panel.outerHTML === markup,
          remainingRows: list.querySelectorAll('[role="option"]').length,
          expanded: trigger.isConnected ? trigger.getAttribute('aria-expanded') : null,
          ownedConnected: trigger.isConnected || panel.isConnected,
          selected: [...window.heightAudit.selection()],
          changes: window.heightAudit.changes,
          errors: window.selectResizeErrors,
        };
      } finally {
        probe?.disconnect();
      }
    }, action);
    expect(retired).toEqual({
      unchangedOwnedMarkup: true, remainingRows: 0, expanded: action === 'close' ? 'false' : null,
      ownedConnected: action === 'close', selected: [0], changes: [], errors: [],
    });
    if (action === 'close') {
      await combo.click();
      await expect.poll(() => list.getByRole('option').first().evaluate(row => row.getBoundingClientRect().height)).toBe(56);
      await page.evaluate(() => {
        document.getElementById('native-height-audit').style.setProperty('--audit-font', '14px');
      });
      await expect.poll(() => list.getByRole('option').first().evaluate(row => row.getBoundingClientRect().height)).toBe(32);
      expect(await page.evaluate(() => window.selectResizeErrors)).toEqual([]);
    }
  } finally {
    await page.evaluate(() => window.heightAudit.destroy());
  }
  await expect(combo).toHaveCount(0);
});
}
