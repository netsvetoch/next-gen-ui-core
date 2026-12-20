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

const passwordDemoCss = `
  .password-demo {
    display: grid;
    gap: 1rem;
    max-inline-size: 20rem;
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .password-demo-field {
    display: grid;
    gap: 0.25rem;
  }
  .password-demo input {
    box-sizing: border-box;
    min-inline-size: 0;
    padding: 0.5rem 0.625rem;
    border: 1px solid #475569;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    font: inherit;
  }
  .password-demo ngui-password-field {
    display: flex;
    gap: 0.375rem;
  }
  .password-demo ngui-password-field > input {
    flex: 1;
  }
  .password-demo button {
    border: 1px solid #475569;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    font: inherit;
    cursor: pointer;
  }
  .password-demo ngui-password-field > button {
    display: inline-grid;
    place-items: center;
    inline-size: 2.5rem;
    padding: 0;
  }
  .password-demo ngui-password-field:state(revealed) > button {
    border-color: #0f766e;
    background: #ccfbf1;
    color: #115e59;
  }
  .password-demo :is(input, button):focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .password-demo-eye {
    inline-size: 1.25rem;
    block-size: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .password-demo-eye-slash {
    display: none;
  }
  .password-demo ngui-password-field:state(revealed) .password-demo-eye-slash {
    display: inline;
  }
  .password-demo-hint {
    margin: 0;
    color: #475569;
    font-size: 0.875rem;
  }
  .password-demo button[type="submit"] {
    padding: 0.5rem 0.875rem;
    border-color: #0f766e;
    background: #0f766e;
    color: #ffffff;
  }
`;

const eyeIcon = `
  <svg class="password-demo-eye" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
    <path class="password-demo-eye-slash" d="M4 4l16 16" />
  </svg>
`;

/**
 * The toggle keeps one accessible name; `aria-pressed` carries its state.
 * @param {{ id: string, autocomplete: string, minlength?: number, describedBy?: string }} options
 */
function passwordFieldHtml({ id, autocomplete, minlength, describedBy }) {
  return `
    <ngui-password-field>
      <input
        type="password"
        id="${id}"
        name="password"
        autocomplete="${autocomplete}"
        ${minlength ? `minlength="${minlength}"` : ''}
        ${describedBy ? `aria-describedby="${describedBy}"` : ''}
        required
      >
      <button type="button" commandfor="${id}" command="--toggle-reveal" aria-label="Show password">
        ${eyeIcon}
      </button>
    </ngui-password-field>
  `;
}

/**
 * @param {string} formHtml
 */
function createDemoForm(formHtml) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <style>${passwordDemoCss}</style>
    <form class="password-demo">
      ${formHtml}
      <output aria-live="polite"></output>
    </form>
  `;

  const form = /** @type {HTMLFormElement} */ (wrapper.querySelector('form'));
  const status = /** @type {HTMLOutputElement} */ (wrapper.querySelector('output'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    // Never echo the password itself.
    status.textContent = `Submitted for ${String(new FormData(form).get('email'))}`;
  });

  return wrapper;
}

/**
 * @param {string} id
 */
function emailFieldHtml(id) {
  return `
    <div class="password-demo-field">
      <label for="${id}">Email</label>
      <input type="email" id="${id}" name="email" autocomplete="username" required>
    </div>
  `;
}

function renderSignIn() {
  const id = nextId('password-sign-in');
  return createDemoForm(`
    ${emailFieldHtml(`${id}-email`)}
    <div class="password-demo-field">
      <label for="${id}">Password</label>
      ${passwordFieldHtml({ id, autocomplete: 'current-password' })}
    </div>
    <button type="submit">Sign in</button>
  `);
}

function renderSignUp() {
  const id = nextId('password-sign-up');
  return createDemoForm(`
    ${emailFieldHtml(`${id}-email`)}
    <div class="password-demo-field">
      <label for="${id}">New password</label>
      ${passwordFieldHtml({
        id,
        autocomplete: 'new-password',
        minlength: 8,
        describedBy: `${id}-hint`,
      })}
      <p class="password-demo-hint" id="${id}-hint">Use at least 8 characters.</p>
    </div>
    <button type="submit">Create account</button>
  `);
}

export default {
  title: 'Primitives/PasswordField',
  tags: ['autodocs'],
  render: renderSignIn,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element enhancing one direct `<input type="password">` child with a reveal toggle. The native input keeps labeling, form submission, reset, validation and autofill. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Place one `<input type="password">` with an `id` as a **direct child** of `<ngui-password-field>`, and label it with a `<label for=".">`.',
          '- Add a direct `<button type="button">` child with `commandfor` naming the input and `command="--toggle-reveal"`. Buttons elsewhere are ignored.',
          '- Give the button a stable name such as "Show password". The library reports its state through `aria-pressed`, so do not change the name.',
          '- Set `autocomplete="current-password"` to sign in and `autocomplete="new-password"` to sign up. The attribute stays author-owned.',
          '- Submitting the form with a submit button, `Enter` or `form.requestSubmit()`, or resetting it, hides the password.',
          '- `form.submit()` fires no `submit` event, so the password stays revealed. Set `revealed = false` before calling it, or use `requestSubmit()`, which also runs validation and `submit` listeners.',
          '- Read or write visibility with the host `revealed` property. Script writes are silent; user, submit and reset changes dispatch `revealchange`.',
          '- The boolean `disabled` attribute disables the input and toggle.',
          '',
          '**Author styling:** swap or decorate the toggle icon through `ngui-password-field:state(revealed)`. Mark the icon `aria-hidden="true"`.',
          '',
          '**Base UI parity gaps (not reproduced):** there is no `ToggleIndicator` part; style your own icon through `:state(revealed)`.',
        ].join('\n'),
      },
    },
  },
};

/**
 * @param {HTMLElement} canvasElement
 */
function getParts(canvasElement) {
  const canvas = within(canvasElement);
  const host = canvasElement.querySelector('ngui-password-field');
  const slash = canvasElement.querySelector('.password-demo-eye-slash');
  if (!host || !slash) {
    throw new Error('The password field markup is incomplete.');
  }
  const toggle = canvas.getByRole('button', { name: 'Show password' });
  return { canvas, host, slash, toggle };
}

export const SignIn = {
  play: async ({ canvasElement }) => {
    const { canvas, host, slash, toggle } = getParts(canvasElement);
    const password = canvas.getByLabelText('Password');

    await userEvent.type(canvas.getByLabelText('Email'), 'person@example.com');
    await userEvent.type(password, 'correct horse');
    expect(password).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(getComputedStyle(slash).display).toBe('none');

    await userEvent.click(toggle);
    expect(password).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(host.matches(':state(revealed)')).toBe(true);
    expect(getComputedStyle(slash).display).not.toBe('none');

    await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }));
    expect(password).toHaveAttribute('type', 'password');
    expect(host.matches(':state(revealed)')).toBe(false);
    expect(canvasElement.querySelector('output')?.textContent).toBe(
      'Submitted for person@example.com',
    );
  },
};

export const SignUp = {
  render: renderSignUp,
  play: async ({ canvasElement }) => {
    const { canvas, host, toggle } = getParts(canvasElement);
    const password = canvas.getByLabelText('New password');

    expect(password).toHaveAttribute('autocomplete', 'new-password');
    await userEvent.type(password, 'a long passphrase');

    toggle.focus();
    await userEvent.keyboard(' ');
    expect(password).toHaveAttribute('type', 'text');
    expect(host.matches(':state(revealed)')).toBe(true);
    expect(password).toHaveValue('a long passphrase');

    await userEvent.keyboard(' ');
    expect(password).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
  },
};
