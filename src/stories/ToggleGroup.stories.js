import { expect, userEvent, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

const toggleGroupDemoCss = `
  .toggle-group-demo {
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .toggle-group-demo__label {
    margin: 0 0 0.5rem;
    font-weight: 700;
  }
  .toggle-group-demo__group {
    display: inline-flex;
    gap: 0.5rem;
    padding: 0.25rem;
    border: 1px solid #94a3b8;
    border-radius: 8px;
    background: #f8fafc;
  }
  .toggle-group-demo__group[orientation="vertical"] {
    display: inline-grid;
    inline-size: max-content;
  }
  .toggle-group-demo ngui-toggle > button,
  .toggle-group-demo__button {
    appearance: none;
    border: 2px solid #334155;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    padding: 0.5rem 0.9rem;
    font: inherit;
    cursor: pointer;
  }
  .toggle-group-demo ngui-toggle:state(pressed) > button {
    border-color: #0f766e;
    background: #0f766e;
    color: #ffffff;
    font-weight: 700;
  }
  .toggle-group-demo ngui-toggle > button:focus-visible,
  .toggle-group-demo__button:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .toggle-group-demo ngui-toggle > button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .toggle-group-demo__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-block-start: 0.85rem;
  }
  .toggle-group-demo__status {
    margin: 0;
    color: #475569;
    font-size: 0.875rem;
  }
`;

function createDemoStyle() {
  const style = document.createElement('style');
  style.textContent = toggleGroupDemoCss;
  return style;
}

/**
 * @param {{
 *   value: string,
 *   label: string,
 *   pressed?: boolean,
 *   disabled?: boolean,
 * }} options
 */
function createToggleItem({ value, label, pressed = false, disabled = false }) {
  const host = document.createElement('ngui-toggle');
  host.setAttribute('value', value);
  if (pressed) host.setAttribute('pressed', '');
  if (disabled) host.setAttribute('disabled', '');

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  host.append(button);

  return { host, button, label };
}

/**
 * @param {{
 *   label: string,
 *   items: ReturnType<typeof createToggleItem>[],
 *   orientation?: 'horizontal' | 'vertical',
 *   multiple?: boolean,
 *   noloop?: boolean,
 *   withNeighbors?: boolean,
 * }} options
 */
function renderToggleGroup({
  label,
  items,
  orientation = 'horizontal',
  multiple = false,
  noloop = false,
  withNeighbors = false,
}) {
  const wrapper = document.createElement('div');
  wrapper.className = 'toggle-group-demo';

  const visibleLabel = document.createElement('p');
  visibleLabel.className = 'toggle-group-demo__label';
  visibleLabel.textContent = label;

  const group = document.createElement('ngui-toggle-group');
  group.className = 'toggle-group-demo__group';
  group.setAttribute('aria-label', label);
  if (orientation === 'vertical') group.setAttribute('orientation', 'vertical');
  if (multiple) group.setAttribute('multiple', '');
  if (noloop) group.setAttribute('noloop', '');
  group.append(...items.map(({ host }) => host));

  const status = document.createElement('output');
  status.className = 'toggle-group-demo__status';
  let changes = 0;
  const updateStatus = () => {
    status.textContent = `Value: ${group.value.join(', ') || 'none'} (${changes} ${
      changes === 1 ? 'change' : 'changes'
    })`;
  };
  updateStatus();
  group.addEventListener('change', () => {
    changes += 1;
    updateStatus();
  });

  const actions = document.createElement('div');
  actions.className = 'toggle-group-demo__actions';
  actions.append(status);

  wrapper.append(createDemoStyle(), visibleLabel);

  if (withNeighbors) {
    const before = document.createElement('button');
    before.type = 'button';
    before.className = 'toggle-group-demo__button';
    before.dataset.neighbor = 'before';
    before.textContent = 'Before group';

    const after = document.createElement('button');
    after.type = 'button';
    after.className = 'toggle-group-demo__button';
    after.dataset.neighbor = 'after';
    after.textContent = 'After group';

    const row = document.createElement('div');
    row.className = 'toggle-group-demo__actions';
    row.append(before, group, after);
    wrapper.append(row);
  } else {
    wrapper.append(group);
  }

  wrapper.append(actions);
  return wrapper;
}

function horizontalSingleItems() {
  return [
    createToggleItem({ value: 'bold', label: 'Bold' }),
    createToggleItem({ value: 'italic', label: 'Italic', pressed: true }),
    createToggleItem({ value: 'underline', label: 'Underline' }),
    createToggleItem({ value: 'strikethrough', label: 'Strikethrough', disabled: true }),
  ];
}

function verticalMultipleItems() {
  return [
    createToggleItem({ value: 'bold', label: 'Bold', pressed: true }),
    createToggleItem({ value: 'italic', label: 'Italic' }),
    createToggleItem({ value: 'underline', label: 'Underline', pressed: true }),
    createToggleItem({ value: 'strikethrough', label: 'Strikethrough', disabled: true }),
  ];
}

function verticalNoLoopItems() {
  return [
    createToggleItem({ value: 'open', label: 'Open file' }),
    createToggleItem({ value: 'export', label: 'Export' }),
    createToggleItem({ value: 'close', label: 'Close project' }),
  ];
}

function renderHorizontalSingle() {
  return renderToggleGroup({
    label: 'Text style',
    items: horizontalSingleItems(),
    withNeighbors: true,
  });
}

function renderVerticalMultiple() {
  return renderToggleGroup({
    label: 'Text formatting',
    items: verticalMultipleItems(),
    orientation: 'vertical',
    multiple: true,
  });
}

function renderVerticalNoLoop() {
  return renderToggleGroup({
    label: 'Project actions',
    items: verticalNoLoopItems(),
    orientation: 'vertical',
    noloop: true,
    withNeighbors: true,
  });
}

export default {
  title: 'Primitives/Toggle Group',
  tags: ['autodocs'],
  render: renderHorizontalSingle,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element that coordinates direct `<ngui-toggle[value]>` children as a single- or multiple-selection group with one sequential focus stop, native `focusgroup` arrow-key navigation, and group-level `disabled` propagation. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Wrap direct `<ngui-toggle value="…">` children in `<ngui-toggle-group>`. Give the group an accessible name with `aria-label` or `aria-labelledby`. The host exposes the `group` role through `ElementInternals` unless the author provides another `role`.',
          '- Read `value` to get the pressed items’ values in document order. Set `value` from script to press exactly the listed items without dispatching events.',
          '- Without `multiple`, pressing an item unpresses the others and pressing the pressed item leaves none pressed; if a script sets another item’s `pressed` state directly, the most recently pressed item wins. With `multiple`, items toggle independently.',
          '- Without `multiple`, the group unpresses the other items in a capture-phase `change` listener, so `change` listeners on the group or an item read the settled value. Capture-phase `change` listeners on ancestors outside the group run first and can still see the previously pressed item alongside the new one.',
          '- Use `orientation="vertical"` for a column; the default is horizontal. Arrow keys move focus along that axis without changing pressed state and wrap at the ends unless `noloop` is present.',
          '- Add the boolean `disabled` attribute to disable every direct item while restoring each item’s authored disabled state when removed.',
          '- Pressed state is reflected by `ngui-toggle:state(pressed)` and `aria-pressed` on the inner button. Style the pressed and focus-visible states in author CSS without relying on color alone; the indicator shown here adds bold text as well.',
        ].join('\n'),
      },
    },
  },
};

export const HorizontalSingle = {
  render: renderHorizontalSingle,
  parameters: {
    docs: {
      description: {
        story:
          'A horizontal single-selection group with a disabled item, framed by **Before group** and **After group** neighbors. The managed `focusgroup` uses `inline` and `wrap`, so ArrowRight and ArrowLeft move focus without changing pressed state and wrap past disabled items. The play check verifies the managed navigation configuration, initial pressed state, and single-selection toggling; native arrow navigation and wrapping are verified in the Canary browser suite.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvasElement.querySelector('ngui-toggle-group');
    const bold = canvas.getByRole('button', { name: 'Bold' });
    const italic = canvas.getByRole('button', { name: 'Italic' });
    const underline = canvas.getByRole('button', { name: 'Underline' });
    const status = canvasElement.querySelector('output');

    expect(group).toBeVisible();
    expect(group).toHaveAttribute('focusgroup', 'toolbar inline wrap');
    expect(group).toHaveProperty('orientation', 'horizontal');
    expect(group).toHaveProperty('multiple', false);
    expect(group).toHaveProperty('value', ['italic']);
    expect(bold).toHaveAttribute('aria-pressed', 'false');
    expect(italic).toHaveAttribute('aria-pressed', 'true');
    expect(underline).toHaveAttribute('aria-pressed', 'false');
    expect(canvas.getByRole('button', { name: 'Strikethrough' })).toBeDisabled();
    expect(status?.textContent).toBe('Value: italic (0 changes)');

    await userEvent.click(underline);
    expect(group).toHaveProperty('value', ['underline']);
    expect(italic).toHaveAttribute('aria-pressed', 'false');
    expect(underline).toHaveAttribute('aria-pressed', 'true');
    expect(status?.textContent).toBe('Value: underline (1 change)');

    underline.focus();
    await userEvent.keyboard(' ');
    expect(group).toHaveProperty('value', []);
    expect(underline).toHaveAttribute('aria-pressed', 'false');
    expect(status?.textContent).toBe('Value: none (2 changes)');
  },
};

export const VerticalMultiple = {
  render: renderVerticalMultiple,
  parameters: {
    docs: {
      description: {
        story:
          'A vertical `multiple` group with two items initially pressed and a disabled item in the middle. The managed `focusgroup` uses `block` and `wrap`, so ArrowDown and ArrowUp move focus along the vertical axis without changing pressed state. The play check verifies the managed navigation configuration, initial pressed items, and independent toggling of multiple items.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvasElement.querySelector('ngui-toggle-group');
    const bold = canvas.getByRole('button', { name: 'Bold' });
    const italic = canvas.getByRole('button', { name: 'Italic' });
    const underline = canvas.getByRole('button', { name: 'Underline' });
    const status = canvasElement.querySelector('output');

    expect(group).toBeVisible();
    expect(group).toHaveAttribute('focusgroup', 'toolbar block wrap');
    expect(group).toHaveProperty('orientation', 'vertical');
    expect(group).toHaveProperty('multiple', true);
    expect(group).toHaveProperty('value', ['bold', 'underline']);
    expect(canvas.getByRole('button', { name: 'Strikethrough' })).toBeDisabled();
    expect(status?.textContent).toBe('Value: bold, underline (0 changes)');

    await userEvent.click(italic);
    expect(group).toHaveProperty('value', ['bold', 'italic', 'underline']);
    expect(italic).toHaveAttribute('aria-pressed', 'true');
    expect(status?.textContent).toBe('Value: bold, italic, underline (1 change)');

    italic.focus();
    await userEvent.keyboard(' ');
    expect(group).toHaveProperty('value', ['bold', 'underline']);
    expect(italic).toHaveAttribute('aria-pressed', 'false');
    expect(status?.textContent).toBe('Value: bold, underline (2 changes)');

    await userEvent.click(bold);
    expect(group).toHaveProperty('value', ['underline']);
    expect(bold).toHaveAttribute('aria-pressed', 'false');
    expect(status?.textContent).toBe('Value: underline (3 changes)');
  },
};

export const VerticalNoLoop = {
  render: renderVerticalNoLoop,
  parameters: {
    docs: {
      description: {
        story:
          'A vertical single-selection group with `noloop`. The managed `focusgroup` omits `wrap`, so ArrowDown stops at the last enabled item and ArrowUp stops at the first while ArrowRight is ignored on the vertical axis. The play check verifies the managed navigation configuration and single-selection toggling; stopping at the ends is verified in the Canary browser suite.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvasElement.querySelector('ngui-toggle-group');
    const open = canvas.getByRole('button', { name: 'Open file' });
    const exportAction = canvas.getByRole('button', { name: 'Export' });
    const status = canvasElement.querySelector('output');

    expect(group).toBeVisible();
    expect(group).toHaveAttribute('focusgroup', 'toolbar block');
    expect(group).toHaveProperty('orientation', 'vertical');
    expect(group).toHaveProperty('noloop', true);
    expect(group).toHaveProperty('value', []);
    expect(status?.textContent).toBe('Value: none (0 changes)');

    await userEvent.click(exportAction);
    expect(group).toHaveProperty('value', ['export']);
    expect(exportAction).toHaveAttribute('aria-pressed', 'true');
    expect(open).toHaveAttribute('aria-pressed', 'false');
    expect(status?.textContent).toBe('Value: export (1 change)');

    open.focus();
    await userEvent.keyboard(' ');
    expect(group).toHaveProperty('value', ['open']);
    expect(open).toHaveAttribute('aria-pressed', 'true');
    expect(exportAction).toHaveAttribute('aria-pressed', 'false');
    expect(status?.textContent).toBe('Value: open (2 changes)');

    await userEvent.keyboard(' ');
    expect(group).toHaveProperty('value', []);
    expect(open).toHaveAttribute('aria-pressed', 'false');
    expect(status?.textContent).toBe('Value: none (3 changes)');
  },
};
