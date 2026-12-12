import { test, expect } from './coverage-fixture.mjs';

async function mountCollisionFixture(page, mode, reservation = null) {
  return page.evaluate(async ({ mode, reservation }) => {
    const { mountSelect } = await import('/dist/index.js');
    const shell = document.createElement('section');
    document.body.prepend(shell);
    const tree = mode === 'document' ? document : shell.attachShadow({ mode });
    const form = document.createElement('form'), host = document.createElement('div');
    host.style.width = '260px';
    const caller = reservation ? document.createElement('span') : null;
    if (caller) {
      caller.id = reservation.roleId;
      caller.hidden = true;
      caller.textContent = 'Preserved caller content';
      form.append(caller);
    }
    form.append(host); (mode === 'document' ? shell : tree).append(form);
    const callerMarkup = caller?.outerHTML;
    const pressure = reservation ? {
      callerOwnsReservedId: tree.getElementById(reservation.roleId) === caller,
      triggerIdIsFree: tree.getElementById(reservation.triggerId) === null,
      callerCount: form.querySelectorAll('span').length,
    } : null;
    const binding = mountSelect(host, {
      label: 'Collision-safe choice', name: 'collision', nullable: true,
      placeholder: 'No selection', modelValue: 'beta',
      options: [
        { value: 'alpha', label: 'Alpha', group: 'Letters' },
        { value: 'beta', label: 'Beta', group: 'Letters' },
      ],
    });
    const roleId = suffix => {
      const list = host.querySelector('[role="listbox"]');
      if (suffix === '-list') return list.id;
      if (suffix === '-group-0') return list.querySelector('[role="group"]')?.getAttribute('aria-labelledby');
      const label = suffix === '-option-empty' ? 'No selection' : 'Alpha';
      return [...list.querySelectorAll('[role="option"]')].find(node => node.getAttribute('aria-label') === label)?.id;
    };
    window.captureCollisionId = suffix => {
      const id = roleId(suffix), list = host.querySelector('[role="listbox"]');
      return {
        roleId: id,
        triggerId: host.querySelector('button[role="combobox"]').id,
        roleInsideList: !!id && list.contains(tree.getElementById(id)),
      };
    };
    window.readCollisionSelect = suffix => {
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
        roleIdAvoidsCallerId: roleId(suffix) !== reservation?.roleId,
        reservedIdStillCallerOwned: !!caller && tree.getElementById(reservation.roleId) === caller,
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
        callerPreserved: !!caller && caller.parentNode === form && form.firstElementChild === caller && caller.outerHTML === callerMarkup,
      };
    };
    binding.focus();
    return pressure;
  }, { mode, reservation });
}

for (const mode of ['document', 'open', 'closed']) {
for (const suffix of ['-list', '-option-0', '-option-empty', '-group-0']) {
test(`native select keeps ARIA ownership with caller ${suffix} IDs in ${mode}`, async ({ page }) => {
  await page.goto('/tests/browser/fixture.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await mountCollisionFixture(page, mode);
  await page.keyboard.press('ArrowDown');
  const reservation = await page.evaluate(suffix => window.captureCollisionId(suffix), suffix);
  expect(reservation.roleInsideList).toBe(true);
  expect(reservation.roleId).toBeTruthy();
  expect(reservation.roleId).not.toBe(reservation.triggerId);

  // Reload creates a fresh module instance. Repeat the identical public setup,
  // reserving only the observed role ID, without assuming its output format.
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  expect(await mountCollisionFixture(page, mode, reservation)).toEqual({
    callerOwnsReservedId: true, triggerIdIsFree: true, callerCount: 1,
  });

  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(suffix => window.readCollisionSelect(suffix), suffix)).toEqual({
    controlsOwnedList: true, ownIdsUnique: true,
    roleIdAvoidsCallerId: true, reservedIdStillCallerOwned: true,
    groupLabel: 'Letters', activeLabel: 'Alpha', activeInsideList: true,
    selected: ['beta'], submitted: 'beta',
  });
  await page.keyboard.press('ArrowUp');
  expect(await page.evaluate(suffix => window.readCollisionSelect(suffix), suffix)).toMatchObject({
    controlsOwnedList: true, ownIdsUnique: true, roleIdAvoidsCallerId: true,
    reservedIdStillCallerOwned: true, activeLabel: 'No selection', activeInsideList: true,
  });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(suffix => window.readCollisionSelect(suffix), suffix)).toMatchObject({ selected: ['alpha'], submitted: 'alpha' });
  expect(await page.evaluate(() => window.destroyCollisionSelect())).toEqual({ ownedRemoved: true, callerPreserved: true });
});
}
}
