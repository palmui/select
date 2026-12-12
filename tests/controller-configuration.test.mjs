import test from 'node:test';
import assert from 'node:assert/strict';
import { createSelectController } from '../dist/index.js';

test('a configuration from a close subscriber supersedes the older configuration', () => {
  const changes = [];
  const currentOptions = [{ value: 'current', label: 'Current' }];
  const controller = createSelectController({
    modelValue: 'initial',
    options: [{ value: 'initial', label: 'Initial' }],
  });
  controller.show();
  let reconfigured = false;
  controller.subscribe(() => {
    if (reconfigured || controller.getSnapshot().open) return;
    reconfigured = true;
    controller.configure({
      disabled: false,
      modelValue: 'current',
      options: currentOptions,
      onChange: value => changes.push(value),
    });
  });

  try {
    controller.configure({
      disabled: true,
      modelValue: 'obsolete',
      options: [{ value: 'obsolete', label: 'Obsolete' }],
    });

    assert.equal(reconfigured, true);
    assert.deepEqual(controller.getSnapshot().selected, ['current']);
    assert.deepEqual(controller.getSnapshot().options, currentOptions);
    assert.deepEqual(changes, []);
    controller.show();
    assert.equal(controller.getSnapshot().open, true);
    controller.select('current');
    assert.deepEqual(changes, [null]);
  } finally {
    controller.destroy();
  }
});

test('an authoritative value from an options subscriber supersedes the older configured value', () => {
  const changes = [];
  const configuredOptions = [{ value: 'configured', label: 'Configured' }];
  const controller = createSelectController({ modelValue: 'initial' });
  let written = false;
  controller.subscribe(() => {
    if (written || controller.getSnapshot().options[0]?.value !== 'configured') return;
    written = true;
    controller.setValue('authoritative');
  });

  try {
    controller.configure({
      modelValue: 'obsolete',
      options: configuredOptions,
      onChange: value => changes.push(value),
    });

    assert.equal(written, true);
    assert.deepEqual(controller.getSnapshot().selected, ['authoritative']);
    assert.deepEqual(controller.getSnapshot().options, configuredOptions);
    assert.deepEqual(changes, []);
  } finally {
    controller.destroy();
  }
});

test('a configuration from an options subscriber supersedes the older configuration', () => {
  const changes = [];
  const currentOptions = [{ value: 'current', label: 'Current' }];
  const controller = createSelectController({ modelValue: 'initial' });
  let reconfigured = false;
  controller.subscribe(() => {
    if (reconfigured || controller.getSnapshot().options[0]?.value !== 'obsolete') return;
    reconfigured = true;
    controller.configure({
      modelValue: 'current',
      options: currentOptions,
      onChange: value => changes.push(value),
    });
  });

  try {
    controller.configure({
      modelValue: 'obsolete',
      options: [{ value: 'obsolete', label: 'Obsolete' }],
    });

    assert.equal(reconfigured, true);
    assert.deepEqual(controller.getSnapshot().selected, ['current']);
    assert.deepEqual(controller.getSnapshot().options, currentOptions);
    assert.deepEqual(changes, []);
  } finally {
    controller.destroy();
  }
});

test('a configuration from a selection-normalization subscriber supersedes the older configuration', () => {
  const changes = [];
  const currentOptions = [{ value: 3, label: 'Three' }, { value: 4, label: 'Four' }];
  const controller = createSelectController({ multiple: true, modelValue: [1, 2] });
  let reconfigured = false;
  controller.subscribe(() => {
    if (reconfigured || controller.getSnapshot().selected.length !== 1) return;
    reconfigured = true;
    controller.configure({
      multiple: true,
      modelValue: [3, 4],
      options: currentOptions,
      onChange: value => changes.push(value),
    });
  });

  try {
    controller.configure({
      multiple: false,
      modelValue: 2,
      options: [{ value: 2, label: 'Two' }],
    });

    assert.equal(reconfigured, true);
    assert.deepEqual(controller.getSnapshot().selected, [3, 4]);
    assert.deepEqual(controller.getSnapshot().options, currentOptions);
    assert.deepEqual(changes, []);
    controller.select(3);
    assert.deepEqual(controller.getSnapshot().selected, [4]);
    assert.deepEqual(changes, [[4]]);
  } finally {
    controller.destroy();
  }
});

for (const [stage, value] of [
  ['close', 'authoritative'],
  ['close', 'initial'],
  ['normalization', 'authoritative'],
  ['normalization', 'initial'],
  ['options', 'initial'],
]) {
  test(`a ${stage} subscriber's explicit ${value} value wins over an older configuration`, () => {
    const changes = [];
    const controller = createSelectController({
      multiple: stage === 'normalization',
      modelValue: stage === 'normalization' ? ['initial', 'other'] : 'initial',
    });
    if (stage === 'close') controller.show();
    let written = false;
    controller.subscribe(() => {
      const state = controller.getSnapshot();
      const ready = stage === 'close' ? !state.open
        : stage === 'normalization' ? state.selected.length === 1
          : state.options[0]?.value === 'configured';
      if (written || !ready) return;
      written = true;
      controller.setValue(value);
    });
    const configuredOptions = [{ value: 'configured', label: 'Configured' }];

    try {
      controller.configure({
        multiple: false,
        disabled: stage === 'close',
        modelValue: 'obsolete',
        options: configuredOptions,
        onChange: next => changes.push(next),
      });

      assert.equal(written, true);
      assert.deepEqual(controller.getSnapshot().selected, [value]);
      assert.deepEqual(controller.getSnapshot().options, configuredOptions);
      assert.deepEqual(changes, []);
    } finally {
      controller.destroy();
    }
  });
}

for (const stage of ['close', 'normalization', 'options']) {
  test(`destruction from a ${stage} subscriber stops further configuration`, () => {
    const controller = createSelectController({
      multiple: stage === 'normalization',
      modelValue: stage === 'normalization' ? [1, 2] : 1,
    });
    if (stage === 'close') controller.show();
    let terminal;
    controller.subscribe(() => {
      const state = controller.getSnapshot();
      const ready = stage === 'close' ? !state.open
        : stage === 'normalization' ? state.selected.length === 1
          : state.options[0]?.value === 2;
      if (terminal || !ready) return;
      controller.destroy();
      terminal = controller.getSnapshot();
    });

    try {
      controller.configure({
        multiple: false,
        disabled: stage === 'close',
        modelValue: 3,
        options: [{ value: 2, label: 'Two' }],
      });

      assert.ok(terminal);
      assert.equal(controller.getSnapshot(), terminal);
      assert.deepEqual(terminal.selected, [1]);
      assert.equal(terminal.open, false);
      controller.configure({ modelValue: 4 });
      assert.equal(controller.getSnapshot(), terminal);
      assert.throws(() => controller.subscribe(() => {}), /destroyed/);
    } finally {
      controller.destroy();
    }
  });
}

test('ordinary configuration applies its value after its own single-selection normalization', () => {
  const changes = [];
  const configuredOptions = [{ value: 3, label: 'Three' }];
  const controller = createSelectController({ multiple: true, modelValue: [1, 2] });
  controller.show();
  controller.search('previous query');

  try {
    controller.configure({
      multiple: false,
      disabled: true,
      modelValue: 3,
      options: configuredOptions,
      onChange: value => changes.push(value),
    });

    assert.deepEqual(controller.getSnapshot().selected, [3]);
    assert.deepEqual(controller.getSnapshot().options, configuredOptions);
    assert.equal(controller.getSnapshot().open, false);
    assert.equal(controller.getSnapshot().query, '');
    assert.equal(controller.getSnapshot().highlightedIndex, -1);
    assert.deepEqual(changes, []);
    controller.show();
    assert.equal(controller.getSnapshot().open, false);
  } finally {
    controller.destroy();
  }
});

for (const stage of ['close', 'options']) {
  test(`an options update from a ${stage} subscriber does not discard the configured value`, () => {
    const configuredOptions = [{ value: 2, label: 'Configured' }];
    const renderedOptions = [{ value: 3, label: 'Rendered' }];
    const controller = createSelectController({ modelValue: 1 });
    if (stage === 'close') controller.show();
    let updated = false;
    controller.subscribe(() => {
      const state = controller.getSnapshot();
      if (updated || (stage === 'close' ? state.open : state.options[0]?.value !== 2)) return;
      updated = true;
      controller.setOptions(renderedOptions);
    });

    try {
      controller.configure({
        disabled: stage === 'close',
        modelValue: 2,
        options: configuredOptions,
      });

      assert.equal(updated, true);
      assert.deepEqual(controller.getSnapshot().selected, [2]);
      assert.deepEqual(controller.getSnapshot().options, stage === 'close' ? configuredOptions : renderedOptions);
    } finally {
      controller.destroy();
    }
  });
}

test('a caught failed configuration copy does not retire the valid outer configuration', () => {
  const failure = new Error('configuration getter failed');
  const configuredOptions = [{ value: 2, label: 'Two' }];
  const controller = createSelectController({ modelValue: 1 });
  controller.show();
  let attempted = false;
  controller.subscribe(() => {
    if (attempted || controller.getSnapshot().open) return;
    attempted = true;
    assert.throws(() => controller.configure({
      get modelValue() { throw failure; },
    }), error => error === failure);
  });

  try {
    controller.configure({ disabled: true, modelValue: 2, options: configuredOptions });

    assert.equal(attempted, true);
    assert.deepEqual(controller.getSnapshot().selected, [2]);
    assert.deepEqual(controller.getSnapshot().options, configuredOptions);
    controller.show();
    assert.equal(controller.getSnapshot().open, false);
  } finally {
    controller.destroy();
  }
});

test('a configuration from an options getter supersedes the older configuration preparation', () => {
  const currentOptions = [{ value: 3, label: 'Three' }, { value: 4, label: 'Four' }];
  const controller = createSelectController({ modelValue: 1 });
  let reconfigured = false;

  try {
    controller.configure({
      get disabled() {
        reconfigured = true;
        controller.configure({ multiple: true, modelValue: [3, 4], options: currentOptions });
        return true;
      },
      modelValue: 2,
      options: [{ value: 2, label: 'Two' }],
    });

    assert.equal(reconfigured, true);
    assert.deepEqual(controller.getSnapshot().selected, [3, 4]);
    assert.deepEqual(controller.getSnapshot().options, currentOptions);
    controller.show();
    assert.equal(controller.getSnapshot().open, true);
  } finally {
    controller.destroy();
  }
});
