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

// The overlay applies only once the element is defined, so without script the
// input stays a visible, ordinary field.
const otpDemoCss = `
  .otp-demo {
    display: grid;
    gap: 0.5rem;
    justify-items: start;
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .otp-demo input {
    box-sizing: border-box;
    padding: 0.5rem 0.625rem;
    border: 1px solid #475569;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    font: inherit;
  }
  .otp-demo ngui-otp-field {
    display: inline-block;
    position: relative;
  }
  .otp-demo [data-otp-slots] {
    display: none;
    align-items: center;
    gap: 0.375rem;
  }
  .otp-demo ngui-otp-field:defined > [data-otp-slots] {
    display: flex;
  }
  /* The invisible input covers the boxes, so pointer and touch reach it. */
  .otp-demo ngui-otp-field:defined > input {
    position: absolute;
    inset: 0;
    z-index: 1;
    inline-size: 100%;
    block-size: 100%;
    opacity: 0;
  }
  .otp-demo [data-otp-slots] > span {
    box-sizing: border-box;
    display: grid;
    place-items: center;
    inline-size: 2.5rem;
    block-size: 3rem;
    border: 1px solid #475569;
    border-radius: 6px;
    background: #ffffff;
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
  }
  .otp-demo [data-otp-slots] > span[data-filled] {
    background: #f1f5f9;
  }
  .otp-demo [data-otp-slots] > span[data-active] {
    border-color: #1d4ed8;
    box-shadow: 0 0 0 2px #1d4ed8;
  }
  .otp-demo ngui-otp-field:state(complete) > [data-otp-slots] > span {
    border-color: #0f766e;
  }
  /* The input is invisible, so its focus indication goes around the boxes. */
  .otp-demo ngui-otp-field:has(> input:focus-visible) > [data-otp-slots] {
    outline: 3px solid #1d4ed8;
    outline-offset: 4px;
  }
  .otp-demo button {
    padding: 0.5rem 0.875rem;
    border: 1px solid #0f766e;
    border-radius: 6px;
    background: #0f766e;
    color: #ffffff;
    font: inherit;
    cursor: pointer;
  }
  .otp-demo button:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .otp-demo p {
    margin: 0;
    color: #475569;
    font-size: 0.875rem;
  }
`;

/**
 * A separator is plain text between the boxes: every element child of the
 * container is a box for one character.
 * @param {{ id: string, length: number, name?: string, type?: string,
 *   hostAttributes?: string, separatorAfter?: number, describedBy?: string }} options
 */
function otpFieldHtml({
  id,
  length,
  name = 'code',
  type = 'text',
  hostAttributes = '',
  separatorAfter,
  describedBy,
}) {
  const slots = Array.from(
    { length },
    (_, index) => `<span></span>${index + 1 === separatorAfter ? '–' : ''}`,
  ).join('');
  return `
    <ngui-otp-field length="${length}" ${hostAttributes}>
      <input
        type="${type}"
        id="${id}"
        name="${name}"
        ${describedBy ? `aria-describedby="${describedBy}"` : ''}
        required
      >
      <div data-otp-slots aria-hidden="true">${slots}</div>
    </ngui-otp-field>
  `;
}

/**
 * @param {string} formHtml
 */
function createDemoForm(formHtml) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <style>${otpDemoCss}</style>
    <form class="otp-demo">
      ${formHtml}
      <output aria-live="polite"></output>
    </form>
  `;

  const form = /** @type {HTMLFormElement} */ (wrapper.querySelector('form'));
  const status = /** @type {HTMLOutputElement} */ (wrapper.querySelector('output'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = `Submitted ${String(new FormData(form).get('code'))}`;
  });

  return wrapper;
}

function renderNumeric() {
  const id = nextId('otp-numeric');
  return createDemoForm(`
    <label for="${id}">Verification code</label>
    ${otpFieldHtml({ id, length: 6, describedBy: `${id}-hint` })}
    <p id="${id}-hint">Enter the 6-digit code we sent you.</p>
    <button type="submit">Verify</button>
  `);
}

function renderAlphanumeric() {
  const id = nextId('otp-recovery');
  return createDemoForm(`
    <label for="${id}">Recovery code</label>
    ${otpFieldHtml({
      id,
      length: 6,
      hostAttributes: 'validation="alphanumeric"',
      separatorAfter: 3,
      describedBy: `${id}-hint`,
    })}
    <p id="${id}-hint">6 letters or digits. Spaces and hyphens are ignored.</p>
    <button type="submit">Recover account</button>
  `);
}

function renderMasked() {
  const id = nextId('otp-masked');
  return createDemoForm(`
    <label for="${id}">Security code</label>
    ${otpFieldHtml({ id, length: 4, type: 'password', describedBy: `${id}-hint` })}
    <p id="${id}-hint">4 digits, hidden as you type.</p>
    <button type="submit">Unlock</button>
  `);
}

function renderAutoSubmit() {
  const id = nextId('otp-auto');
  return createDemoForm(`
    <label for="${id}">Sign-in code</label>
    ${otpFieldHtml({ id, length: 6, hostAttributes: 'auto-submit', describedBy: `${id}-hint` })}
    <p id="${id}-hint">The form is sent when you enter the sixth digit.</p>
  `);
}

export default {
  title: 'Primitives/OtpField',
  tags: ['autodocs'],
  render: renderNumeric,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element enhancing one direct text-entry `input` for a one-time code. The native input keeps labeling, form submission, reset, validation and one-time-code autofill. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Place one `<input>` of type `text`, `password`, `tel`, `search` or `url` as a **direct child** of `<ngui-otp-field length="6">`, and label it with a `<label for="…">`.',
          '- `validation` is `numeric` (default), `alpha`, `alphanumeric` or `none`. Disallowed characters, spaces and hyphens are dropped from typed, pasted and autofilled text.',
          '- The host defaults `autocomplete="one-time-code"`, `inputmode` and `pattern`; author values are kept. `maxlength` and `minlength` follow `length`.',
          '- Optionally add a direct `<div data-otp-slots aria-hidden="true">` child. Each of its element children shows one character, or "•" for a password input. The host makes the container `inert`, so nothing in it can be focused or clicked.',
          '- Every element child of that container is a slot, so write a separator as plain text or draw it with CSS.',
          '- A full code matches `:state(complete)`, and user input that completes it dispatches `complete`. With `auto-submit`, the owning form is then submitted through its normal validation.',
          '',
          '**Author styling:** lay the input invisibly over the slots, and style `[data-filled]`, `[data-active]` and `:state(complete)`. Show focus on the slots, and scope the overlay to `:defined` so the input stays visible without script.',
          '',
          '**Base UI parity gaps (not reproduced):** no input per slot, no `normalizeValue` function, no `onValueInvalid` event, no `Separator` part and no non-ASCII letters for `alpha`.',
        ].join('\n'),
      },
    },
  },
};

/**
 * @param {HTMLElement} canvasElement
 * @param {string} label
 */
function getParts(canvasElement, label) {
  const canvas = within(canvasElement);
  const host = canvasElement.querySelector('ngui-otp-field');
  const container = host?.querySelector('[data-otp-slots]');
  const status = canvasElement.querySelector('output');
  if (!host || !container || !status) {
    throw new Error('The OTP field markup is incomplete.');
  }
  const input = /** @type {HTMLInputElement} */ (canvas.getByLabelText(label));
  const slots = Array.from(container.children);
  const shown = () => slots.map((slot) => slot.textContent).join('');

  // The boxes are hidden from assistive technology and cannot take focus, so
  // the input is the only exposed part of the field.
  expect(container).toHaveAttribute('aria-hidden', 'true');
  expect(container.querySelector('a, button, input, [tabindex]')).toBeNull();

  return { canvas, host, input, slots, shown, status };
}

/**
 * Types without the simulated click of `userEvent.type`, which leaves the
 * document selection outside the input, so that no text can be inserted.
 * @param {HTMLInputElement} input
 * @param {string} text
 */
async function type(input, text) {
  input.focus();
  await userEvent.type(input, text, { skipClick: true });
}

export const Numeric = {
  play: async ({ canvasElement }) => {
    const { canvas, host, input, slots, shown, status } = getParts(
      canvasElement,
      'Verification code',
    );

    await type(input, '12a');
    expect(input).toHaveValue('12');
    expect(shown()).toBe('12');
    expect(slots[1]).toHaveAttribute('data-filled');
    expect(slots[2]).toHaveAttribute('data-active');

    await type(input, '3456');
    expect(host.matches(':state(complete)')).toBe(true);
    expect(status.textContent).toBe('');

    await userEvent.click(canvas.getByRole('button', { name: 'Verify' }));
    expect(status.textContent).toBe('Submitted 123456');
  },
};

export const AlphanumericWithSeparator = {
  render: renderAlphanumeric,
  play: async ({ canvasElement }) => {
    const { host, input, slots, shown } = getParts(canvasElement, 'Recovery code');

    input.focus();
    await userEvent.paste('a1b-2c3');
    expect(input).toHaveValue('a1b2c3');
    expect(slots).toHaveLength(6);
    expect(shown()).toBe('a1b2c3');
    expect(host.matches(':state(complete)')).toBe(true);
  },
};

export const Masked = {
  render: renderMasked,
  play: async ({ canvasElement }) => {
    const { input, shown } = getParts(canvasElement, 'Security code');

    await type(input, '42');
    expect(input).toHaveValue('42');
    expect(shown()).toBe('••');
  },
};

export const AutoSubmit = {
  render: renderAutoSubmit,
  play: async ({ canvasElement }) => {
    const { input, status } = getParts(canvasElement, 'Sign-in code');

    await type(input, '12345');
    expect(status.textContent).toBe('');
    await type(input, '6');
    expect(status.textContent).toBe('Submitted 123456');
  },
};
