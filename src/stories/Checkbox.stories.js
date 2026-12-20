import { expect, userEvent, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

let instanceCounter = 0;

/**
 * Generates unique per-instance IDs so multiple stories rendered together in
 * Storybook Docs never collide on `id` or `label[for]`.
 * @param {string} prefix
 */
function nextId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

const checkboxDemoCss = `
  .checkbox-demo {
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .checkbox-demo-stack {
    display: grid;
    gap: 0.75rem;
  }
  .checkbox-demo-field {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: #0f172a;
    font-family: system-ui, sans-serif;
    cursor: pointer;
  }
  .checkbox-demo-field--readonly {
    cursor: not-allowed;
  }
  .checkbox-demo ngui-checkbox {
    position: relative;
    display: inline-grid;
    place-items: center;
    flex: none;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    vertical-align: middle;
  }
  .checkbox-demo ngui-checkbox > input {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    border: 2px solid #475569;
    border-radius: 4px;
    background: #ffffff;
    cursor: pointer;
  }
  .checkbox-demo ngui-checkbox > input:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .checkbox-demo ngui-checkbox:state(checked) > input {
    border-color: #0f766e;
    background: #0f766e;
  }
  .checkbox-demo ngui-checkbox:state(indeterminate) > input {
    border-color: #0f766e;
    background: #ffffff;
  }
  .checkbox-demo ngui-checkbox:state(readonly) > input {
    cursor: not-allowed;
    box-shadow: 0 0 0 2px #cbd5e1;
  }
  .checkbox-demo ngui-checkbox > .checkbox-indicator {
    position: relative;
    z-index: 1;
    inline-size: 0.65rem;
    block-size: 0.65rem;
    pointer-events: none;
    opacity: 0;
  }
  .checkbox-demo ngui-checkbox:state(checked) > .checkbox-indicator {
    inline-size: 0.35rem;
    block-size: 0.7rem;
    border: solid #ffffff;
    border-width: 0 2px 2px 0;
    opacity: 1;
    transform: translateY(-0.08rem) rotate(45deg);
  }
  .checkbox-demo ngui-checkbox:state(indeterminate) > .checkbox-indicator {
    inline-size: 0.7rem;
    block-size: 0.16rem;
    border: 0;
    border-radius: 999px;
    background: #0f766e;
    opacity: 1;
    transform: none;
  }
`;

function createDemoStyle() {
  const style = document.createElement('style');
  style.textContent = checkboxDemoCss;
  return style;
}

/**
 * @param {{ id: string, checked?: boolean, indeterminate?: boolean, readonly?: boolean }} options
 */
function createStyledControl({ id, checked = false, indeterminate = false, readonly = false }) {
  const host = document.createElement('ngui-checkbox');
  if (indeterminate) host.setAttribute('indeterminate', '');
  if (readonly) host.setAttribute('readonly', '');

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = id;
  input.checked = checked;

  const indicator = document.createElement('span');
  indicator.className = 'checkbox-indicator';
  indicator.setAttribute('aria-hidden', 'true');

  host.append(input, indicator);
  return { host, input, indicator };
}

/**
 * @param {{ id: string, label: string, checked?: boolean, indeterminate?: boolean, readonly?: boolean }} options
 */
function createSiblingField({ id, label, checked = false, indeterminate = false, readonly = false }) {
  const field = document.createElement('div');
  field.className = readonly
    ? 'checkbox-demo-field checkbox-demo-field--readonly'
    : 'checkbox-demo-field';

  const { host, input, indicator } = createStyledControl({
    id,
    checked,
    indeterminate,
    readonly,
  });
  const labelElement = document.createElement('label');
  labelElement.htmlFor = id;
  labelElement.textContent = label;

  field.append(host, labelElement);
  return { field, host, input, indicator, label: labelElement };
}

/**
 * @param {{ id: string, label: string, checked?: boolean, indeterminate?: boolean, readonly?: boolean }} options
 */
function createEnclosingField({ id, label, checked = false, indeterminate = false, readonly = false }) {
  const labelElement = document.createElement('label');
  labelElement.className = readonly
    ? 'checkbox-demo-field checkbox-demo-field--readonly'
    : 'checkbox-demo-field';

  const { host, input, indicator } = createStyledControl({
    id,
    checked,
    indeterminate,
    readonly,
  });
  const text = document.createElement('span');
  text.textContent = label;

  labelElement.append(host, text);
  return { field: labelElement, host, input, indicator, label: labelElement };
}

/**
 * @param {Element[]} children
 */
function createDemoWrapper(children) {
  const wrapper = document.createElement('div');
  wrapper.className = 'checkbox-demo';
  wrapper.append(createDemoStyle(), ...children);
  return wrapper;
}

/**
 * @param {{
 *   label?: string,
 *   checked?: boolean,
 *   indeterminate?: boolean,
 *   readonly?: boolean,
 * }} args
 */
function renderUnstyledCheckbox({
  label = 'Accept terms',
  checked = false,
  indeterminate = false,
  readonly = false,
}) {
  const id = nextId('checkbox-unstyled');
  const wrapper = document.createElement('div');
  wrapper.className = 'checkbox-unstyled-demo';

  const host = document.createElement('ngui-checkbox');
  if (indeterminate) host.setAttribute('indeterminate', '');
  if (readonly) host.setAttribute('readonly', '');

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = id;
  input.checked = checked;
  host.append(input);

  const labelElement = document.createElement('label');
  labelElement.htmlFor = id;
  labelElement.textContent = label;

  wrapper.append(host, ' ', labelElement);
  return wrapper;
}

export default {
  title: 'Primitives/Checkbox',
  tags: ['autodocs'],
  render: renderUnstyledCheckbox,
  argTypes: {
    label: { control: 'text' },
    checked: { control: 'boolean' },
    indeterminate: { control: 'boolean' },
    readonly: { control: 'boolean' },
  },
  args: {
    label: 'Accept terms',
    checked: false,
    indeterminate: false,
    readonly: false,
  },
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element enhancing one direct `<input type="checkbox">` child. It synchronizes `checked`, declarative `indeterminate` (mixed) and `readonly` with `:state(checked)`, `:state(indeterminate)` and `:state(readonly)` while leaving native labeling, form submission, reset and validation to the browser. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Place exactly one `<input type="checkbox">` as a **direct child** of `<ngui-checkbox>`. Nested inputs or additional inputs are ignored.',
          '- Give the input an accessible name with an enclosing `<label>` or a sibling `<label for="…">`; the native input remains the labeled control.',
          '- Add the boolean `indeterminate` attribute for a mixed state. A user activation clears it before `change` listeners run.',
          '- Add the boolean `readonly` attribute to block pointer, Space and label activation while keeping the checkbox focusable and submittable. `aria-readonly="true"` is added to the input and restored when `readonly` is removed.',
          '- Write state from script with the host `checked`, `indeterminate` and `readonly` properties. Script writes are silent.',
          '',
          '**Author styling (shown in styled stories):**',
          '- Apply `appearance: none` to the direct checkbox input and draw the box with author CSS.',
          '- Include author indicator markup (for example `<span class="checkbox-indicator" aria-hidden="true"></span>`) inside `<ngui-checkbox>` and style it through the host states `ngui-checkbox:state(checked)` and `ngui-checkbox:state(indeterminate)`. Keep the indicator `pointer-events: none` so the native input remains the hit target.',
          '- Style `ngui-checkbox:state(readonly)` for read-only affordance; the input still takes focus and submits its value.',
        ].join('\n'),
      },
    },
  },
};

export const Unstyled = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const checkbox = canvas.getByRole('checkbox', { name: 'Accept terms' });
    const host = canvasElement.querySelector('ngui-checkbox');

    expect(checkbox).not.toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(false);

    await userEvent.click(canvas.getByText('Accept terms'));
    expect(checkbox).toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(true);

    checkbox.focus();
    await userEvent.keyboard(' ');
    expect(checkbox).not.toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(false);
  },
};

export const AuthorStyled = {
  render: ({ label = 'Email notifications', checked = true } = {}) => {
    const id = nextId('checkbox-styled');
    const { field } = createSiblingField({ id, label, checked });
    return createDemoWrapper([field]);
  },
  args: {
    label: 'Email notifications',
    checked: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const checkbox = canvas.getByRole('checkbox', { name: 'Email notifications' });
    const host = canvasElement.querySelector('ngui-checkbox');
    const indicator = canvasElement.querySelector('.checkbox-indicator');
    if (!(indicator instanceof HTMLElement)) {
      throw new Error('The checkbox indicator markup is missing.');
    }

    expect(checkbox).toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(true);
    expect(getComputedStyle(indicator).opacity).toBe('1');

    await userEvent.click(canvas.getByText('Email notifications'));
    expect(checkbox).not.toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(false);
    expect(getComputedStyle(indicator).opacity).toBe('0');

    await userEvent.click(canvas.getByText('Email notifications'));
    expect(checkbox).toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(true);
    expect(getComputedStyle(indicator).opacity).toBe('1');
  },
};

export const Labels = {
  render: () => {
    const enclosingId = nextId('checkbox-enclosing');
    const enclosing = createEnclosingField({
      id: enclosingId,
      label: 'Enclosing label',
    });
    const siblingId = nextId('checkbox-sibling');
    const sibling = createSiblingField({
      id: siblingId,
      label: 'Sibling label',
    });

    const stack = document.createElement('div');
    stack.className = 'checkbox-demo-stack';
    stack.append(enclosing.field, sibling.field);
    return createDemoWrapper([stack]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const enclosingCheckbox = canvas.getByRole('checkbox', { name: 'Enclosing label' });
    const siblingCheckbox = canvas.getByRole('checkbox', { name: 'Sibling label' });
    const hosts = canvasElement.querySelectorAll('ngui-checkbox');

    expect(enclosingCheckbox).not.toBeChecked();
    expect(siblingCheckbox).not.toBeChecked();

    await userEvent.click(canvas.getByText('Enclosing label'));
    expect(enclosingCheckbox).toBeChecked();
    expect(hosts[0]?.matches(':state(checked)')).toBe(true);
    expect(siblingCheckbox).not.toBeChecked();

    await userEvent.click(canvas.getByText('Sibling label'));
    expect(siblingCheckbox).toBeChecked();
    expect(hosts[1]?.matches(':state(checked)')).toBe(true);
  },
};

export const Mixed = {
  render: () => {
    const id = nextId('checkbox-mixed');
    const { field } = createSiblingField({
      id,
      label: 'Select all items',
      indeterminate: true,
    });
    return createDemoWrapper([field]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const checkbox = /** @type {HTMLInputElement} */ (
      canvas.getByRole('checkbox', { name: 'Select all items' })
    );
    const host = canvasElement.querySelector('ngui-checkbox');
    const indicator = canvasElement.querySelector('.checkbox-indicator');
    if (!(indicator instanceof HTMLElement)) {
      throw new Error('The checkbox indicator markup is missing.');
    }

    expect(checkbox.indeterminate).toBe(true);
    expect(host?.matches(':state(indeterminate)')).toBe(true);
    expect(host?.matches(':state(checked)')).toBe(false);
    // The mixed indicator is a horizontal dash rather than a checkmark.
    expect(getComputedStyle(indicator).borderRightWidth).toBe('0px');

    await userEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    expect(checkbox.indeterminate).toBe(false);
    expect(host?.hasAttribute('indeterminate')).toBe(false);
    expect(host?.matches(':state(indeterminate)')).toBe(false);
    expect(host?.matches(':state(checked)')).toBe(true);
    expect(getComputedStyle(indicator).borderRightWidth).toBe('2px');
  },
};

export const ReadOnly = {
  render: () => {
    const id = nextId('checkbox-readonly');
    const { field } = createSiblingField({
      id,
      label: 'Read-only selection',
      checked: true,
      readonly: true,
    });
    return createDemoWrapper([field]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const checkbox = canvas.getByRole('checkbox', { name: 'Read-only selection' });
    const host = canvasElement.querySelector('ngui-checkbox');

    expect(checkbox).toBeChecked();
    expect(host?.matches(':state(readonly)')).toBe(true);
    expect(checkbox).toHaveAttribute('aria-readonly', 'true');
    expect(getComputedStyle(checkbox).cursor).toBe('not-allowed');

    let changes = 0;
    host?.addEventListener('change', () => {
      changes += 1;
    });

    checkbox.focus();
    await userEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(checkbox).toHaveFocus();

    await userEvent.keyboard(' ');
    expect(checkbox).toBeChecked();
    expect(checkbox).toHaveFocus();

    await userEvent.click(canvas.getByText('Read-only selection'));
    expect(checkbox).toBeChecked();
    expect(changes).toBe(0);
  },
};
