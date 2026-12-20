import { expect, userEvent, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

let instanceCounter = 0;

/**
 * Generates unique per-instance IDs so multiple stories rendered together in
 * Storybook Docs never collide on `id` or `aria-labelledby`.
 * @param {string} prefix
 */
function nextId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

const listboxDemoCss = `
  .listbox-demo {
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .listbox-demo__label {
    margin: 0 0 0.5rem;
    font-weight: 700;
  }
  .listbox-demo ngui-listbox {
    display: grid;
    gap: 0.25rem;
    max-inline-size: 18rem;
    padding: 0.35rem;
    border: 1px solid #64748b;
    border-radius: 8px;
    background: #ffffff;
  }
  .listbox-demo ngui-listbox[orientation="horizontal"] {
    display: inline-flex;
    flex-wrap: wrap;
    max-inline-size: none;
  }
  .listbox-demo [role="group"] {
    display: grid;
    gap: 0.25rem;
  }
  .listbox-demo__group-label {
    padding: 0.35rem 0.5rem 0;
    color: #475569;
    font-size: 0.875rem;
    font-weight: 700;
  }
  .listbox-demo [role="option"] {
    padding: 0.4rem 0.65rem;
    border: 2px solid transparent;
    border-radius: 6px;
    cursor: pointer;
    user-select: none;
  }
  .listbox-demo [role="option"]:hover {
    background: #e2e8f0;
  }
  .listbox-demo [role="option"][aria-selected="true"] {
    border-color: #115e59;
    background: #0f766e;
    color: #ffffff;
    font-weight: 700;
  }
  .listbox-demo [role="option"]:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 1px;
  }
  .listbox-demo [role="option"][aria-disabled="true"] {
    background: transparent;
    color: #64748b;
    cursor: not-allowed;
  }
  .listbox-demo__status {
    display: block;
    margin-block-start: 0.85rem;
    color: #475569;
    font-size: 0.875rem;
  }
`;

/**
 * @typedef {{ value: string, label: string, selected?: boolean, disabled?: boolean }} Option
 * @typedef {{ group: string, options: Option[] }} Group
 */

/** @param {Option} option */
function createOption({ value, label, selected = false, disabled = false }) {
  const option = document.createElement('div');
  option.setAttribute('role', 'option');
  option.setAttribute('data-value', value);
  if (selected) option.setAttribute('aria-selected', 'true');
  if (disabled) option.setAttribute('aria-disabled', 'true');
  option.textContent = label;
  return option;
}

/** @param {Group} group */
function createOptionGroup({ group, options }) {
  const element = document.createElement('div');
  element.setAttribute('role', 'group');

  const heading = document.createElement('div');
  heading.className = 'listbox-demo__group-label';
  heading.id = nextId('listbox-group');
  // The text names the group; hidden so it isn't read a second time.
  heading.setAttribute('aria-hidden', 'true');
  heading.textContent = group;
  element.setAttribute('aria-labelledby', heading.id);

  element.append(heading, ...options.map(createOption));
  return element;
}

/**
 * @param {{
 *   label: string,
 *   items: (Option | Group)[],
 *   attributes?: Record<string, string>,
 * }} options
 */
function renderListbox({ label, items, attributes = {} }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'listbox-demo';

  const style = document.createElement('style');
  style.textContent = listboxDemoCss;

  const visibleLabel = document.createElement('p');
  visibleLabel.className = 'listbox-demo__label';
  visibleLabel.id = nextId('listbox-label');
  visibleLabel.textContent = label;

  const listbox = document.createElement('ngui-listbox');
  // Redundant for browsers, but static checkers can't see `ElementInternals` roles.
  listbox.setAttribute('role', 'listbox');
  listbox.setAttribute('aria-labelledby', visibleLabel.id);
  for (const [name, value] of Object.entries(attributes)) listbox.setAttribute(name, value);
  listbox.append(
    ...items.map((item) => ('group' in item ? createOptionGroup(item) : createOption(item)))
  );

  const status = document.createElement('output');
  status.className = 'listbox-demo__status';
  let changes = 0;
  const updateStatus = () => {
    const value = [listbox.value ?? []].flat().join(', ') || 'none';
    status.textContent = `Value: ${value} (${changes} ${changes === 1 ? 'change' : 'changes'})`;
  };
  listbox.addEventListener('change', () => {
    changes += 1;
    updateStatus();
  });

  wrapper.append(style, visibleLabel, listbox, status);
  // `value` is available once the host is upgraded and connected.
  queueMicrotask(updateStatus);
  return wrapper;
}

function renderSingle() {
  return renderListbox({
    label: 'Fruit',
    items: [
      { value: 'apple', label: 'Apple', selected: true },
      { value: 'banana', label: 'Banana' },
      { value: 'blueberry', label: 'Blueberry' },
      { value: 'durian', label: 'Durian (sold out)', disabled: true },
    ],
  });
}

function renderGroupedMultiple() {
  return renderListbox({
    label: 'Ingredients',
    attributes: { multiple: '' },
    items: [
      {
        group: 'Citrus',
        options: [
          { value: 'lemon', label: 'Lemon', selected: true },
          { value: 'lime', label: 'Lime' },
          { value: 'orange', label: 'Orange' },
        ],
      },
      {
        group: 'Berries',
        options: [
          { value: 'raspberry', label: 'Raspberry' },
          { value: 'strawberry', label: 'Strawberry' },
        ],
      },
    ],
  });
}

function renderOptIn() {
  return renderListbox({
    label: 'Files',
    attributes: { multiple: 'opt-in' },
    items: [
      { value: 'readme', label: 'README.md', selected: true },
      { value: 'license', label: 'LICENSE' },
      { value: 'package', label: 'package.json' },
      { value: 'config', label: 'tsconfig.json' },
    ],
  });
}

function renderHorizontal() {
  return renderListbox({
    label: 'Size',
    attributes: { orientation: 'horizontal', loop: '', 'activate-on-focus': '' },
    items: [
      { value: 's', label: 'Small' },
      { value: 'm', label: 'Medium', selected: true },
      { value: 'l', label: 'Large' },
      { value: 'xl', label: 'Extra large' },
    ],
  });
}

export default {
  title: 'Primitives/Listbox',
  tags: ['autodocs'],
  render: renderSingle,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element that adds selection and typeahead to an always-visible list you write as your own markup. Native `focusgroup` moves focus between the options and keeps one sequential focus stop. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Put elements with `role="option"` and a non-empty `data-value` inside `<ngui-listbox>`, directly or within `role="group"` elements named by `aria-label` or `aria-labelledby`. An option\'s label is its `data-label`, or else its trimmed text.',
          '- Name the list with `aria-label` or `aria-labelledby`. The host exposes the `listbox` role through `ElementInternals` unless you provide another `role`. Static checkers such as axe-core can\'t see that role and report the options as orphaned, so these examples also set `role="listbox"` on the host.',
          '- Mark the initial selection with `aria-selected="true"`. Read `value` for the selected value or `null`; with `multiple`, an array in document order. Setting `value` dispatches no events.',
          '- Without `multiple`, a click, Space or Enter selects one option. With `multiple`, they toggle. With `multiple="opt-in"`, a plain click or keypress replaces the selection and Ctrl or Cmd+click toggles. Both multiple modes select ranges with Shift+click and Shift+Arrow.',
          '- Arrow keys, Home and End move focus. Use `orientation="horizontal"` for a row, `loop` to wrap at the ends and `activate-on-focus` to select as focus moves. Typing moves focus to a matching label.',
          '- `disabled` removes the list from sequential focus and ignores input. Options with `aria-disabled="true"` stay focusable but can\'t be selected.',
          '- Each user action that changes the selection fires one bubbling `change` event. The list has no form value.',
          '- Style `[aria-selected="true"]` and `:focus-visible` in your own CSS without relying on color alone; these examples add bold text and a border.',
          '',
          '**Out of scope:** virtualization (every option is real DOM), grid layout (the list is one-dimensional), creatable items (it only selects the options you wrote) and a status part that the library fills. Write your own live region if you need to announce anything.',
        ].join('\n'),
      },
    },
  },
};

export const Single = {
  render: renderSingle,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const listbox = canvasElement.querySelector('ngui-listbox');
    const status = canvasElement.querySelector('output');
    const apple = canvas.getByRole('option', { name: 'Apple' });
    const banana = canvas.getByRole('option', { name: 'Banana' });

    expect(listbox).toHaveProperty('value', 'apple');
    expect(status?.textContent).toBe('Value: apple (0 changes)');

    await userEvent.click(banana);
    expect(listbox).toHaveProperty('value', 'banana');
    expect(apple).toHaveAttribute('aria-selected', 'false');
    expect(banana).toHaveAttribute('aria-selected', 'true');

    await userEvent.click(canvas.getByRole('option', { name: 'Durian (sold out)' }));
    expect(listbox).toHaveProperty('value', 'banana');
    expect(status?.textContent).toBe('Value: banana (1 change)');
  },
};

export const GroupedMultiple = {
  render: renderGroupedMultiple,
  parameters: {
    docs: {
      description: {
        story: 'A `multiple` list with two named groups. Each click, Space or Enter toggles one option.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const listbox = canvasElement.querySelector('ngui-listbox');
    const status = canvasElement.querySelector('output');

    expect(canvas.getByRole('group', { name: 'Citrus' })).toBeVisible();
    expect(canvas.getByRole('group', { name: 'Berries' })).toBeVisible();

    await userEvent.click(canvas.getByRole('option', { name: 'Raspberry' }));
    expect(listbox).toHaveProperty('value', ['lemon', 'raspberry']);

    await userEvent.keyboard(' ');
    expect(listbox).toHaveProperty('value', ['lemon']);
    expect(status?.textContent).toBe('Value: lemon (2 changes)');
  },
};

export const OptIn = {
  render: renderOptIn,
  parameters: {
    docs: {
      description: {
        story:
          'A `multiple="opt-in"` list: a plain click replaces the selection, Ctrl or Cmd+click toggles one file and Shift+click selects a range.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const listbox = canvasElement.querySelector('ngui-listbox');
    const user = userEvent.setup();

    await user.keyboard('{Control>}');
    await user.click(canvas.getByRole('option', { name: 'package.json' }));
    await user.keyboard('{/Control}');
    expect(listbox).toHaveProperty('value', ['readme', 'package']);

    await user.click(canvas.getByRole('option', { name: 'LICENSE' }));
    expect(listbox).toHaveProperty('value', ['license']);
  },
};

export const Horizontal = {
  render: renderHorizontal,
  parameters: {
    docs: {
      description: {
        story:
          'A horizontal list with `loop` and `activate-on-focus`: ArrowLeft and ArrowRight move focus, wrap at the ends and select the focused size. Arrow navigation is verified in the Canary browser suite.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const listbox = canvasElement.querySelector('ngui-listbox');

    expect(listbox).toHaveAttribute('focusgroup', 'listbox inline wrap');
    expect(listbox).toHaveProperty('value', 'm');

    await userEvent.click(canvas.getByRole('option', { name: 'Large' }));
    expect(listbox).toHaveProperty('value', 'l');
  },
};
