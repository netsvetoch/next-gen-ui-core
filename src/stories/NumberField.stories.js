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

const numberDemoCss = `
  .number-demo {
    display: grid;
    gap: 0.5rem;
    justify-items: start;
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .number-demo ngui-number-field {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }
  .number-demo input {
    box-sizing: border-box;
    inline-size: 6rem;
    block-size: 2.5rem;
    padding-inline: 0.625rem;
    border: 1px solid #475569;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    font: inherit;
  }
  .number-demo input:read-only {
    background: #f1f5f9;
  }
  .number-demo input:user-invalid {
    border-color: #b91c1c;
  }
  .number-demo button {
    min-inline-size: 2.5rem;
    block-size: 2.5rem;
    border: 1px solid #475569;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    font: inherit;
    cursor: pointer;
    /* Holding a stepper must not select text or zoom. */
    touch-action: manipulation;
    user-select: none;
  }
  .number-demo button:is(:disabled, [aria-disabled="true"]) {
    border-style: dashed;
    color: #64748b;
    cursor: default;
  }
  .number-demo button[type="submit"] {
    padding-inline: 0.875rem;
    border-color: #0f766e;
    background: #0f766e;
    color: #ffffff;
  }
  .number-demo :is(input, button):focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .number-demo [data-scrub-area] {
    cursor: ew-resize;
    /* Lets touch drags scrub instead of scrolling. */
    touch-action: none;
    user-select: none;
    text-decoration: underline dotted;
  }
  .number-demo ngui-number-field:state(scrubbing) > input {
    border-color: #0f766e;
    background: #ccfbf1;
  }
  .number-demo p {
    margin: 0;
    color: #475569;
    font-size: 0.875rem;
  }
  .number-demo .number-demo-error {
    display: none;
    color: #b91c1c;
  }
  .number-demo ngui-number-field:has(> input:user-invalid) ~ .number-demo-error {
    display: block;
  }
`;

/**
 * The buttons keep their names; the library reports availability on them.
 * @param {{ id: string, label: string, name: string, inputAttributes: string,
 *   hostAttributes?: string, scrubLabel?: boolean }} options
 */
function numberFieldHtml({ id, label, name, inputAttributes, hostAttributes = '', scrubLabel }) {
  const labelHtml = `<label for="${id}" ${scrubLabel ? 'data-scrub-area' : ''}>${label}</label>`;
  return `
    <ngui-number-field ${hostAttributes}>
      ${labelHtml}
      <button type="button" commandfor="${id}" command="--step-down" aria-label="Decrease ${name}">−</button>
      <input type="number" id="${id}" name="${name}" ${inputAttributes}>
      <button type="button" commandfor="${id}" command="--step-up" aria-label="Increase ${name}">+</button>
    </ngui-number-field>
  `;
}

/**
 * @param {string} html
 * @param {string} [tag]
 */
function createDemo(html, tag = 'div') {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <style>${numberDemoCss}</style>
    <${tag} class="number-demo">${html}</${tag}>
  `;
  return wrapper;
}

function renderSteppers() {
  return createDemo(
    numberFieldHtml({
      id: nextId('number-quantity'),
      label: 'Quantity',
      name: 'quantity',
      inputAttributes: 'value="8" min="0" max="10"',
    }),
  );
}

function renderScrubArea() {
  const id = nextId('number-opacity');
  return createDemo(`
    ${numberFieldHtml({
      id,
      label: 'Opacity',
      name: 'opacity',
      inputAttributes: `value="50" min="0" max="100" aria-describedby="${id}-hint"`,
      hostAttributes: 'large-step="10" wheel-scrub',
      scrubLabel: true,
    })}
    <p id="${id}-hint">
      Drag the label sideways, scroll over the focused field, or press Shift with
      the up and down arrows to step by 10.
    </p>
  `);
}

function renderReadOnly() {
  return createDemo(
    numberFieldHtml({
      id: nextId('number-seats'),
      label: 'Licensed seats',
      name: 'seats',
      inputAttributes: 'value="25" readonly',
    }),
  );
}

function renderInForm() {
  const id = nextId('number-guests');
  const wrapper = createDemo(
    `
      ${numberFieldHtml({
        id,
        label: 'Guests',
        name: 'guests',
        inputAttributes: `value="2" min="1" max="10" required aria-describedby="${id}-hint"`,
      })}
      <p id="${id}-hint">From 1 to 10.</p>
      <p class="number-demo-error" id="${id}-error">Error: enter a number of guests from 1 to 10.</p>
      <button type="submit">Book</button>
      <button type="reset">Reset</button>
      <output aria-live="polite"></output>
    `,
    'form',
  );

  const form = /** @type {HTMLFormElement} */ (wrapper.querySelector('form'));
  const input = /** @type {HTMLInputElement} */ (wrapper.querySelector('input'));
  const status = /** @type {HTMLOutputElement} */ (wrapper.querySelector('output'));

  // Exposes the error to assistive technology only while it is shown.
  const syncError = () => {
    const invalid = input.matches(':user-invalid');
    input.setAttribute('aria-invalid', String(invalid));
    input.setAttribute('aria-describedby', invalid ? `${id}-hint ${id}-error` : `${id}-hint`);
  };
  for (const type of ['change', 'blur', 'invalid']) input.addEventListener(type, syncError);
  input.addEventListener('input', () => {
    if (input.getAttribute('aria-invalid') === 'true') syncError();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = `Booked for ${String(new FormData(form).get('guests'))}`;
  });
  form.addEventListener('reset', () => {
    status.textContent = '';
    // `:user-invalid` clears after the event.
    setTimeout(syncError);
  });

  return wrapper;
}

export default {
  title: 'Primitives/NumberField',
  tags: ['autodocs'],
  render: renderSteppers,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element enhancing one direct `<input type="number">` child with stepper buttons and scrubbing. The native input keeps labeling, typing, form submission, reset and validation. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Place one `<input type="number">` with an `id` as a **direct child** of `<ngui-number-field>`, and label it with a `<label for="…">`.',
          '- Add direct `<button type="button">` children with `commandfor` naming the input and `command="--step-up"` or `command="--step-down"`. Give each a name such as "Increase quantity".',
          '- A press steps once, and holding the pointer repeats. `min`, `max` and `step` stay native attributes of the input.',
          '- A button that cannot move the value is reported as unavailable and stays focusable. A disabled input disables its buttons.',
          '- Set `large-step` to step by that amount with Shift+ArrowUp and Shift+ArrowDown.',
          '- Set `wheel-scrub` to step the focused input with the wheel.',
          '- A direct child with `data-scrub-area`, such as the label, steps once per `scrub-distance` CSS pixels (default 2) of horizontal drag.',
          '',
          '**Author styling:** style unavailable buttons with `:disabled` and `[aria-disabled="true"]`, and a drag with `ngui-number-field:state(scrubbing)`. Give the scrub area `touch-action: none` and `user-select: none`.',
          '',
          '**Base UI parity gaps (not reproduced):** no locale formatting or parsing while editing, no `smallStep` (Alt), no `snapOnStep`, and no pointer-lock scrubbing, so a drag stops at the screen edge.',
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
  const input = /** @type {HTMLInputElement} */ (canvas.getByLabelText(label));
  const name = input.name;
  return {
    canvas,
    input,
    down: canvas.getByRole('button', { name: `Decrease ${name}` }),
    up: canvas.getByRole('button', { name: `Increase ${name}` }),
  };
}

export const Steppers = {
  play: async ({ canvasElement }) => {
    const { input, down, up } = getParts(canvasElement, 'Quantity');

    up.focus();
    await userEvent.keyboard('{Enter}{Enter}{Enter}');
    expect(input).toHaveValue(10);
    expect(up).toHaveAttribute('aria-disabled', 'true');
    expect(up).toHaveFocus();

    await userEvent.click(down);
    expect(input).toHaveValue(9);
    expect(up).not.toHaveAttribute('aria-disabled');
  },
};

export const ScrubArea = {
  render: renderScrubArea,
  play: async ({ canvasElement }) => {
    // Dragging needs a real pointer, so only the keyboard flow runs here.
    const { input } = getParts(canvasElement, 'Opacity');

    input.focus();
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(input).toHaveValue(60);
  },
};

export const ReadOnly = {
  render: renderReadOnly,
  play: async ({ canvasElement }) => {
    const { input, down, up } = getParts(canvasElement, 'Licensed seats');

    expect(up).toHaveAttribute('aria-disabled', 'true');
    expect(down).toHaveAttribute('aria-disabled', 'true');
    up.focus();
    await userEvent.keyboard('{Enter}');
    expect(input).toHaveValue(25);
  },
};

export const InForm = {
  render: renderInForm,
  play: async ({ canvasElement }) => {
    const { canvas, input } = getParts(canvasElement, 'Guests');
    const status = canvasElement.querySelector('output');
    const book = canvas.getByRole('button', { name: 'Book' });

    await userEvent.clear(input);
    await userEvent.type(input, '12');
    await userEvent.click(book);
    expect(input.validity.rangeOverflow).toBe(true);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(status?.textContent).toBe('');

    await userEvent.clear(input);
    await userEvent.type(input, '4');
    await userEvent.click(book);
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(status?.textContent).toBe('Booked for 4');
  },
};
