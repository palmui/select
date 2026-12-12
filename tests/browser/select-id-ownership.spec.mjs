import { test, expect } from './coverage-fixture.mjs';

for (const mode of ['document', 'open', 'closed']) {
for (const suffix of ['-list', '-option-0', '-option-empty', '-group-0']) {
test(`native select keeps ARIA ownership with caller ${suffix} IDs in ${mode}`, async ({ page }) => {
  await page.goto('/tests/browser/fixture.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(async ({ mode, suffix }) => {
    const { mountSelect } = await import('/dist/index.js');
    const shell = document.createElement('section');
    document.body.prepend(shell);
    const tree = mode === 'document' ? document : shell.attachShadow({ mode });
    const form = document.createElement('form');
    const host = document.createElement('div');
    host.style.width = '260px';
    const callerNodes = [];
    // Caller IDs are legitimate input. The test asserts reference ownership,
    // not which ID format or allocation strategy the component chooses.
    for (let candidate = 1; candidate <= 32; candidate++) {
      const base = 'palm-ui-native-select-' + candidate;
      if (tree.getElementById(base)) continue;
      const node = document.createElement('span');
      node.id = base + suffix;
      node.hidden = true;
      node.textContent = 'Caller content ' + candidate;
      form.append(node);
      callerNodes.push(node);
    }
    form.append(host);
    (mode === 'document' ? shell : tree).append(form);
    const callerState = callerNodes.map((node, index) => ({ node, index, markup: node.outerHTML }));
    const binding = mountSelect(host, {
      label: 'Collision-safe choice', name: 'collision', nullable: true,
      placeholder: 'No selection', modelValue: 'beta',
      options: [
        { value: 'alpha', label: 'Alpha', group: 'Letters' },
        { value: 'beta', label: 'Beta', group: 'Letters' },
      ],
    });
    window.readCollisionSelect = () => {
      const trigger = host.querySelector('button[role="combobox"]');
      const search = host.querySelector('input[role="combobox"]');
      const list = host.querySelector('[role="listbox"]');
      const group = list.querySelector('[role="group"]');
      const activeId = search.getAttribute('aria-activedescendant');
      const active = activeId ? tree.getElementById(activeId) : null;
      const ownIds = [...host.querySelectorAll('[id]')].map(node => node.id);
      const allIds = [...tree.querySelectorAll('[id]')].map(node => node.id);
      return {
        controlsOwnedList: [trigger, search].every(node => tree.getElementById(node.getAttribute('aria-controls')) === list),
        ownIdsUnique: ownIds.every(id => allIds.filter(candidate => candidate === id).length === 1),
        groupLabel: group ? tree.getElementById(group.getAttribute('aria-labelledby'))?.textContent : null,
        activeLabel: active?.getAttribute('aria-label') ?? null,
        activeInsideList: !!active && list.contains(active),
        selected: [...binding.controller.getSnapshot().selected],
        submitted: new FormData(form).get('collision'),
      };
    };
    window.destroyCollisionSelect = () => {
      binding.destroy();
      return {
        ownedRemoved: host.childElementCount === 0,
        callerPreserved: callerState.every(({ node, index, markup }) =>
          node.isConnected && node.parentNode === form && form.children[index] === node && node.outerHTML === markup),
      };
    };
    binding.focus();
  }, { mode, suffix });

  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => window.readCollisionSelect())).toEqual({
    controlsOwnedList: true, ownIdsUnique: true, groupLabel: 'Letters',
    activeLabel: 'Alpha', activeInsideList: true, selected: ['beta'], submitted: 'beta',
  });
  await page.keyboard.press('ArrowUp');
  expect(await page.evaluate(() => window.readCollisionSelect())).toMatchObject({
    controlsOwnedList: true, ownIdsUnique: true, activeLabel: 'No selection', activeInsideList: true,
  });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.readCollisionSelect())).toMatchObject({ selected: ['alpha'], submitted: 'alpha' });
  expect(await page.evaluate(() => window.destroyCollisionSelect())).toEqual({ ownedRemoved: true, callerPreserved: true });
});
}
}
