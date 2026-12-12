import { test, expect } from './coverage-fixture.mjs';

for (const mode of ['document', 'open', 'closed']) {
test(`native select rechecks released row IDs before reopening in ${mode}`, async ({ page }) => {
  await page.goto('/tests/browser/fixture.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(async mode => {
    const { mountSelect } = await import('/dist/index.js');
    const shell = document.createElement('section');
    document.body.prepend(shell);
    const tree = mode === 'document' ? document : shell.attachShadow({ mode });
    const form = document.createElement('form'), host = document.createElement('div');
    host.style.width = '260px';
    form.append(host); (mode === 'document' ? shell : tree).append(form);
    const binding = mountSelect(host, {
      label: 'Reopened choice', name: 'reopened', nullable: true,
      placeholder: 'No selection', modelValue: 'beta',
      options: [
        { value: 'alpha', label: 'Alpha', group: 'Letters' },
        { value: 'beta', label: 'Beta', group: 'Letters' },
      ],
    });
    let releasedIds = [], callers = [];
    window.reopenedIds = {
      remember() {
        const list = host.querySelector('[role="listbox"]');
        releasedIds = [
          list.querySelector('[role="option"][aria-label="Alpha"]').id,
          list.querySelector('[role="option"][aria-label="No selection"]').id,
          list.querySelector('[role="group"]').getAttribute('aria-labelledby'),
        ];
      },
      insertCallers() {
        for (const id of releasedIds) {
          if (tree.getElementById(id)) throw new Error('Closed rows must release their IDs before caller content is inserted');
          const node = document.createElement('span');
          node.id = id; node.hidden = true; node.textContent = 'Preserved caller content';
          form.prepend(node); callers.push({ node, markup: node.outerHTML });
        }
      },
      read() {
        const list = host.querySelector('[role="listbox"]');
        const controls = [...host.querySelectorAll('[role="combobox"]')];
        const activeId = controls[0].getAttribute('aria-activedescendant');
        const active = activeId ? tree.getElementById(activeId) : null;
        const group = list.querySelector('[role="group"]');
        const ids = [...tree.querySelectorAll('[id]')].map(node => node.id);
        return {
          controlsOwnedList: controls.every(node => tree.getElementById(node.getAttribute('aria-controls')) === list),
          ownIdsUnique: [...host.querySelectorAll('[id]')].every(node => ids.filter(id => id === node.id).length === 1),
          groupLabel: group ? tree.getElementById(group.getAttribute('aria-labelledby'))?.textContent : null,
          activeLabel: active?.getAttribute('aria-label') ?? null,
          activeInsideList: !!active && list.contains(active),
          selected: [...binding.controller.getSnapshot().selected],
          submitted: new FormData(form).get('reopened'),
        };
      },
      destroy() {
        binding.destroy();
        return {
          removed: host.childElementCount === 0,
          callersPreserved: callers.every(({ node, markup }) => node.parentNode === form && node.outerHTML === markup),
        };
      },
    };
    binding.focus();
  }, mode);
  await page.keyboard.press('ArrowDown');
  await page.evaluate(() => window.reopenedIds.remember());
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.reopenedIds.insertCallers());
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => window.reopenedIds.read())).toEqual({
    controlsOwnedList: true, ownIdsUnique: true, groupLabel: 'Letters',
    activeLabel: 'Alpha', activeInsideList: true, selected: ['beta'], submitted: 'beta',
  });
  await page.keyboard.press('ArrowUp');
  expect(await page.evaluate(() => window.reopenedIds.read())).toMatchObject({
    ownIdsUnique: true, activeLabel: 'No selection', activeInsideList: true,
  });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.reopenedIds.read())).toMatchObject({ selected: ['alpha'], submitted: 'alpha' });
  expect(await page.evaluate(() => window.reopenedIds.destroy())).toEqual({ removed: true, callersPreserved: true });
});
}

for (const target of ['option', 'group']) {
test(`native select keeps generated ${target} IDs distinct from detached presentation content`, async ({ page }) => {
  await page.goto('/tests/browser/fixture.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(async target => {
    const { mountSelect } = await import('/dist/index.js');
    const host = document.createElement('div');
    host.style.width = '260px'; document.body.prepend(host);
    let callerId;
    const renderOption = (option, { document }) => {
      const node = document.createElement('span');
      node.textContent = 'Presentation ' + option.label;
      if (option.value === 'alpha' && callerId) {
        node.id = callerId; node.dataset.callerPresentation = '';
      }
      return node;
    };
    const binding = mountSelect(host, {
      label: 'Presentation IDs', modelValue: 'beta',
      options: [
        { value: 'alpha', label: 'Alpha', group: 'Letters' },
        { value: 'beta', label: 'Beta', group: 'Letters' },
      ],
      renderOption,
    });
    window.presentationIds = {
      update() {
        callerId = target === 'option'
          ? host.querySelector('[role="option"][aria-label="Alpha"]').id
          : host.querySelector('[role="group"]').getAttribute('aria-labelledby');
        binding.update({ renderOption: (option, context) => renderOption(option, context) });
      },
      read() {
        const activeId = host.querySelector('button[role="combobox"]').getAttribute('aria-activedescendant');
        const active = activeId ? document.getElementById(activeId) : null;
        const group = host.querySelector('[role="group"]');
        const content = host.querySelector('[data-caller-presentation]');
        const allIds = [...document.querySelectorAll('[id]')].map(node => node.id);
        return {
          ownIdsUnique: [...host.querySelectorAll('[id]')].every(node => allIds.filter(id => id === node.id).length === 1),
          activeIsOption: active?.getAttribute('role') === 'option',
          activeLabel: active?.getAttribute('aria-label') ?? null,
          groupLabel: document.getElementById(group.getAttribute('aria-labelledby'))?.textContent,
          callerMarkupPreserved: content?.id === callerId && content.textContent === 'Presentation Alpha',
          selected: [...binding.controller.getSnapshot().selected],
          open: binding.controller.getSnapshot().open,
        };
      },
      destroy() { binding.destroy(); return host.childElementCount === 0; },
    };
    binding.focus();
  }, target);
  await page.keyboard.press('ArrowDown');
  await page.evaluate(() => window.presentationIds.update());
  expect(await page.evaluate(() => window.presentationIds.read())).toEqual({
    ownIdsUnique: true, activeIsOption: true, activeLabel: 'Alpha',
    groupLabel: 'Letters', callerMarkupPreserved: true, selected: ['beta'], open: true,
  });
  expect(await page.evaluate(() => window.presentationIds.destroy())).toBe(true);
});
}

test('native select keeps presentation IDs distinct during a detached host update', async ({ page }) => {
  await page.goto('/tests/browser/fixture.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  expect(await page.evaluate(async () => {
    const { mountSelect } = await import('/dist/index.js');
    const host = document.createElement('div');
    document.body.prepend(host);
    const binding = mountSelect(host, {
      label: 'Detached choice', modelValue: 'alpha',
      options: [{ value: 'alpha', label: 'Alpha' }],
    });
    const trigger = host.querySelector('button[role="combobox"]'), callerId = trigger.id;
    host.remove();
    binding.update({
      renderSelection(_items, { document }) {
        const node = document.createElement('span');
        node.id = callerId; node.dataset.detachedPresentation = '';
        node.textContent = 'Detached presentation';
        return node;
      },
    });
    document.body.prepend(host);
    const content = host.querySelector('[data-detached-presentation]');
    const label = host.querySelector('label'), list = host.querySelector('[role="listbox"]');
    const ids = [...document.querySelectorAll('[id]')].map(node => node.id);
    const result = {
      ownIdsUnique: [...host.querySelectorAll('[id]')].every(node => ids.filter(id => id === node.id).length === 1),
      labelOwnsTrigger: document.getElementById(label.htmlFor) === trigger,
      controlsOwnedList: document.getElementById(trigger.getAttribute('aria-controls')) === list,
      callerMarkupPreserved: content.id === callerId && content.textContent === 'Detached presentation',
      selected: [...binding.controller.getSnapshot().selected],
    };
    binding.destroy();
    return { ...result, removed: host.childElementCount === 0 };
  })).toEqual({
    ownIdsUnique: true, labelOwnsTrigger: true, controlsOwnedList: true,
    callerMarkupPreserved: true, selected: ['alpha'], removed: true,
  });
});
