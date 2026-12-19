import { expect, userEvent, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

/**
 * @param {{
 *   label?: string,
 *   pressed?: boolean,
 *   disabled?: boolean,
 * }} args
 */
function renderToggle({ label = 'Mute', pressed = false, disabled = false }) {
  const host = document.createElement('ngui-toggle');
  if (pressed) host.setAttribute('pressed', '');
  if (disabled) host.setAttribute('disabled', '');

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  host.appendChild(button);

  return host;
}

export default {
  title: 'Primitives/Toggle',
  tags: ['autodocs'],
  render: renderToggle,
  argTypes: {
    label: { control: 'text' },
    pressed: { control: 'boolean' },
    disabled: { control: 'boolean' },
  },
  args: {
    label: 'Mute',
    pressed: false,
    disabled: false,
  },
  parameters: {
    docs: {
      description: {
        component:
          'Headless autonomous custom element enhancing a single direct `button[type="button"]` child. Synchronizes `pressed`, `:state(pressed)`, and `aria-pressed`, reflects `disabled`, and emits one bubbling composed `change` event per user activation. No library stylesheet is required.',
      },
    },
  },
};

export const Unstyled = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Mute' });
    const host = canvasElement.querySelector('ngui-toggle');

    expect(button).toHaveAttribute('aria-pressed', 'false');
    let changes = 0;
    host?.addEventListener('change', () => {
      changes += 1;
    });

    await userEvent.click(button);
    expect(host?.hasAttribute('pressed')).toBe(true);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(changes).toBe(1);
  },
};

export const Pressed = {
  args: {
    label: 'Captions',
    pressed: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Captions' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
  },
};

export const Disabled = {
  args: {
    label: 'Mute',
    pressed: true,
    disabled: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Mute' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-pressed', 'true');
  },
};

export const AuthorStyled = {
  render: ({ label = 'Notifications', pressed = false, disabled = false }) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'toggle-author-demo';

    // Scoped consumer-owned styling demonstrating :state(pressed) and :focus-visible
    // without introducing global CSS or library resets.
    const style = document.createElement('style');
    style.textContent = `
      .toggle-author-demo {
        display: inline-flex;
        align-items: center;
        gap: 0.75rem;
        font-family: system-ui, sans-serif;
      }
      .toggle-author-demo ngui-toggle > button {
        appearance: none;
        border: 2px solid #334155;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        padding: 0.5rem 0.9rem;
        font: inherit;
        cursor: pointer;
      }
      .toggle-author-demo ngui-toggle:state(pressed) > button {
        border-color: #0f766e;
        background: #0f766e;
        color: #ffffff;
      }
      .toggle-author-demo ngui-toggle > button:focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
      .toggle-author-demo ngui-toggle > button:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
    `;

    const host = renderToggle({ label, pressed, disabled });
    const status = document.createElement('output');
    status.textContent = pressed ? 'State: on (0 changes)' : 'State: off (0 changes)';

    let changes = 0;
    host.addEventListener('change', () => {
      changes += 1;
      status.textContent = `State: ${host.hasAttribute('pressed') ? 'on' : 'off'} (${changes} ${
        changes === 1 ? 'change' : 'changes'
      })`;
    });

    wrapper.append(style, host, status);
    return wrapper;
  },
  args: {
    label: 'Notifications',
    pressed: false,
    disabled: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Notifications' });
    const status = canvasElement.querySelector('output');

    expect(button).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(status?.textContent).toBe('State: on (1 change)');
  },
};

export const InsideForm = {
  render: () => {
    const form = document.createElement('form');
    const host = renderToggle({ label: 'Pin item', pressed: false, disabled: false });
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Save';

    const status = document.createElement('output');
    status.textContent = 'Submissions: 0';

    let submissions = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submissions += 1;
      status.textContent = `Submissions: ${submissions}`;
    });

    form.append(host, ' ', submit, ' ', status);
    return form;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: 'Pin item' });
    const status = canvasElement.querySelector('output');

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(status?.textContent).toBe('Submissions: 0');
  },
};
