import { expect, userEvent, waitFor, within } from 'storybook/test';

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

const switchDemoCss = `
  .switch-demo {
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .switch-demo-stack {
    display: grid;
    gap: 0.75rem;
  }
  .switch-demo-field {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: #0f172a;
    font-family: system-ui, sans-serif;
    cursor: pointer;
  }
  .switch-demo-field--readonly {
    cursor: not-allowed;
  }
  .switch-demo ngui-switch {
    position: relative;
    display: inline-grid;
    flex: none;
    inline-size: 2.75rem;
    block-size: 1.5rem;
    vertical-align: middle;
  }
  .switch-demo ngui-switch > input {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    border: 2px solid #475569;
    border-radius: 999px;
    background: #cbd5e1;
    cursor: pointer;
  }
  .switch-demo ngui-switch > input:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .switch-demo ngui-switch:state(checked) > input {
    border-color: #0f766e;
    background: #0f766e;
  }
  .switch-demo ngui-switch:state(readonly) > input {
    cursor: not-allowed;
    box-shadow: 0 0 0 2px #cbd5e1;
  }
  .switch-demo ngui-switch > .switch-thumb {
    position: absolute;
    inset-block-start: 0.1875rem;
    inset-inline-start: 0.1875rem;
    inline-size: 1.125rem;
    block-size: 1.125rem;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 2px rgb(15 23 42 / 0.35);
    pointer-events: none;
    transition: transform 120ms ease;
  }
  @media (prefers-reduced-motion: reduce) {
    .switch-demo ngui-switch > .switch-thumb {
      transition: none;
    }
  }
  .switch-demo ngui-switch:state(checked) > .switch-thumb {
    transform: translateX(1.25rem);
  }
`;

function createDemoStyle() {
  const style = document.createElement('style');
  style.textContent = switchDemoCss;
  return style;
}

/**
 * @param {{ id: string, checked?: boolean, readonly?: boolean }} options
 */
function createStyledControl({ id, checked = false, readonly = false }) {
  const host = document.createElement('ngui-switch');
  if (readonly) host.setAttribute('readonly', '');

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = id;
  input.checked = checked;

  const thumb = document.createElement('span');
  thumb.className = 'switch-thumb';
  thumb.setAttribute('aria-hidden', 'true');

  host.append(input, thumb);
  return { host, input, thumb };
}

/**
 * @param {{ id: string, label: string, checked?: boolean, readonly?: boolean }} options
 */
function createSiblingField({ id, label, checked = false, readonly = false }) {
  const field = document.createElement('div');
  field.className = readonly
    ? 'switch-demo-field switch-demo-field--readonly'
    : 'switch-demo-field';

  const { host, input, thumb } = createStyledControl({ id, checked, readonly });
  const labelElement = document.createElement('label');
  labelElement.htmlFor = id;
  labelElement.textContent = label;

  field.append(host, labelElement);
  return { field, host, input, thumb, label: labelElement };
}

/**
 * @param {{ id: string, label: string, checked?: boolean, readonly?: boolean }} options
 */
function createEnclosingField({ id, label, checked = false, readonly = false }) {
  const labelElement = document.createElement('label');
  labelElement.className = readonly
    ? 'switch-demo-field switch-demo-field--readonly'
    : 'switch-demo-field';

  const { host, input, thumb } = createStyledControl({ id, checked, readonly });
  const text = document.createElement('span');
  text.textContent = label;

  labelElement.append(host, text);
  return { field: labelElement, host, input, thumb, label: labelElement };
}

/**
 * @param {Element[]} children
 */
function createDemoWrapper(children) {
  const wrapper = document.createElement('div');
  wrapper.className = 'switch-demo';
  wrapper.append(createDemoStyle(), ...children);
  return wrapper;
}

/**
 * @param {{
 *   label?: string,
 *   checked?: boolean,
 *   readonly?: boolean,
 * }} args
 */
function renderUnstyledSwitch({
  label = 'Email notifications',
  checked = false,
  readonly = false,
}) {
  const id = nextId('switch-unstyled');
  const wrapper = document.createElement('div');
  wrapper.className = 'switch-unstyled-demo';

  const host = document.createElement('ngui-switch');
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
  title: 'Primitives/Switch',
  tags: ['autodocs'],
  render: renderUnstyledSwitch,
  argTypes: {
    label: { control: 'text' },
    checked: { control: 'boolean' },
    readonly: { control: 'boolean' },
  },
  args: {
    label: 'Email notifications',
    checked: false,
    readonly: false,
  },
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element enhancing one direct `<input type="checkbox">` child with the `switch` role and on/off `:state(checked)` semantics while leaving native labeling, form submission, reset and validation to the browser. It keeps an author-provided `role` and never exposes a mixed state. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Place exactly one `<input type="checkbox">` as a **direct child** of `<ngui-switch>`. Nested inputs or additional inputs are ignored.',
          '- Give the input an accessible name with an enclosing `<label>` or a sibling `<label for="…">`; the native input remains the labeled control.',
          '- The library adds `role="switch"` to the input only when no author `role` is present, and releases it when the input is removed.',
          '- Add the boolean `readonly` attribute to block pointer, Space and label activation while keeping the switch focusable, submittable and reported as read-only. `aria-readonly="true"` is added to the input and restored when `readonly` is removed.',
          '- Any `indeterminate` value or attribute is ignored; a switch is always on or off.',
          '- Write state from script with the host `checked` and `readonly` properties. Script writes are silent.',
          '',
          '**Author styling (shown in styled stories):**',
          '- Apply `appearance: none` to the direct checkbox input and draw the track with author CSS.',
          '- Include author thumb markup (for example `<span class="switch-thumb" aria-hidden="true"></span>`) inside `<ngui-switch>` and move or recolor it through `ngui-switch:state(checked)`. Keep the thumb `pointer-events: none` so the native input remains the hit target.',
          '- Style `ngui-switch:state(readonly)` for read-only affordance; the input still takes focus and submits its value.',
        ].join('\n'),
      },
    },
  },
};

export const Unstyled = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const switchControl = canvas.getByRole('switch', { name: 'Email notifications' });
    const host = canvasElement.querySelector('ngui-switch');

    expect(switchControl).toHaveAttribute('role', 'switch');
    expect(switchControl).not.toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(false);

    await userEvent.click(canvas.getByText('Email notifications'));
    expect(switchControl).toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(true);

    switchControl.focus();
    await userEvent.keyboard(' ');
    expect(switchControl).not.toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(false);
  },
};

export const AuthorStyled = {
  render: ({ label = 'Dark mode', checked = true } = {}) => {
    const id = nextId('switch-styled');
    const { field } = createSiblingField({ id, label, checked });
    return createDemoWrapper([field]);
  },
  args: {
    label: 'Dark mode',
    checked: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const switchControl = canvas.getByRole('switch', { name: 'Dark mode' });
    const host = canvasElement.querySelector('ngui-switch');
    const thumb = canvasElement.querySelector('.switch-thumb');
    if (!(thumb instanceof HTMLElement)) {
      throw new Error('The switch thumb markup is missing.');
    }

    expect(switchControl).toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(true);
    expect(getComputedStyle(thumb).transform).not.toBe('none');

    await userEvent.click(canvas.getByText('Dark mode'));
    expect(switchControl).not.toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(false);
    await waitFor(() => {
      expect(getComputedStyle(thumb).transform).toBe('none');
    });

    await userEvent.click(canvas.getByText('Dark mode'));
    expect(switchControl).toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(true);
    await waitFor(() => {
      expect(getComputedStyle(thumb).transform).not.toBe('none');
    });
  },
};

export const Labels = {
  render: () => {
    const enclosingId = nextId('switch-enclosing');
    const enclosing = createEnclosingField({
      id: enclosingId,
      label: 'Wi-Fi',
    });
    const siblingId = nextId('switch-sibling');
    const sibling = createSiblingField({
      id: siblingId,
      label: 'Bluetooth',
    });

    const stack = document.createElement('div');
    stack.className = 'switch-demo-stack';
    stack.append(enclosing.field, sibling.field);
    return createDemoWrapper([stack]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const enclosingSwitch = canvas.getByRole('switch', { name: 'Wi-Fi' });
    const siblingSwitch = canvas.getByRole('switch', { name: 'Bluetooth' });
    const hosts = canvasElement.querySelectorAll('ngui-switch');

    expect(enclosingSwitch).not.toBeChecked();
    expect(siblingSwitch).not.toBeChecked();

    await userEvent.click(canvas.getByText('Wi-Fi'));
    expect(enclosingSwitch).toBeChecked();
    expect(hosts[0]?.matches(':state(checked)')).toBe(true);
    expect(siblingSwitch).not.toBeChecked();

    await userEvent.click(canvas.getByText('Bluetooth'));
    expect(siblingSwitch).toBeChecked();
    expect(hosts[1]?.matches(':state(checked)')).toBe(true);
  },
};

export const ReadOnly = {
  render: () => {
    const id = nextId('switch-readonly');
    const { field } = createSiblingField({
      id,
      label: 'Read-only setting',
      checked: true,
      readonly: true,
    });
    return createDemoWrapper([field]);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const switchControl = canvas.getByRole('switch', { name: 'Read-only setting' });
    const host = canvasElement.querySelector('ngui-switch');

    expect(switchControl).toBeChecked();
    expect(host?.matches(':state(checked)')).toBe(true);
    expect(host?.matches(':state(readonly)')).toBe(true);
    expect(switchControl).toHaveAttribute('aria-readonly', 'true');
    expect(getComputedStyle(switchControl).cursor).toBe('not-allowed');

    let changes = 0;
    host?.addEventListener('change', () => {
      changes += 1;
    });

    switchControl.focus();
    await userEvent.click(switchControl);
    expect(switchControl).toBeChecked();
    expect(switchControl).toHaveFocus();

    await userEvent.keyboard(' ');
    expect(switchControl).toBeChecked();
    expect(switchControl).toHaveFocus();

    await userEvent.click(canvas.getByText('Read-only setting'));
    expect(switchControl).toBeChecked();
    expect(changes).toBe(0);
  },
};
