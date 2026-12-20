import { expect, userEvent, within } from 'storybook/test';

import { bindFieldPatterns, fieldPatternCss, fieldPatternHtml } from './field-pattern.js';

const parityGaps = [
  'React `errors` prop for server-returned errors keyed by field name and consolidated error rendering. The recipe applies messages to a named control with `setCustomValidity()` and `reportValidity()`, and clears them with `setCustomValidity(\'\')` followed by an `input` event to resynchronize the field.',
  '`onFormSubmit` value objects (`Form.Values`) and `SubmitEventDetails`, plus React server-action / `useActionState` integration. The recipe reads native `FormData` in a native `submit` listener.',
  '`actionsRef.validate()` imperative validation and `validationMode` (`onSubmit`, `onBlur`, `onChange`). The recipe uses native constraint validation and `:user-invalid`.',
  '`render` prop and state-driven `className` / `style` callbacks receiving `Form.State`.',
  'Canary requires the small author script from the Field recipe to expose native invalid state and the error message to assistive technology.',
];

function renderFormRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-form-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-form-demo {
        font-family: system-ui, sans-serif;
      }
      ${fieldPatternCss}
    </style>
    <form>
      ${fieldPatternHtml({
        id: 'recipe-form-email',
        label: 'Work email',
        name: 'email',
        type: 'email',
        description: 'We only use this address for receipts.',
        errorMessage: 'Enter your work email.',
        required: true,
        autocomplete: 'email',
        placeholder: 'name@company.com',
      })}
      <div class="recipe-field-actions">
        <button type="submit" class="recipe-field-button recipe-field-button--primary">
          Create account
        </button>
        <button type="button" class="recipe-field-button" data-simulate-server-error>
          Simulate server error
        </button>
        <button type="button" class="recipe-field-button" data-clear-server-error>
          Clear server error
        </button>
      </div>
      <output class="recipe-status" aria-live="polite">No submission yet.</output>
    </form>
  `;

  bindFieldPatterns(wrapper);

  const form = /** @type {HTMLFormElement} */ (wrapper.querySelector('form'));
  const email = /** @type {HTMLInputElement} */ (wrapper.querySelector('input[name="email"]'));
  const status = /** @type {HTMLOutputElement} */ (wrapper.querySelector('output'));
  const simulateServerError = /** @type {HTMLButtonElement} */ (
    wrapper.querySelector('[data-simulate-server-error]')
  );
  const clearServerError = /** @type {HTMLButtonElement} */ (
    wrapper.querySelector('[data-clear-server-error]')
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    status.textContent = `Submitted work email: ${String(data.get('email'))}`;
  });

  simulateServerError.addEventListener('click', () => {
    email.setCustomValidity('This email is already registered.');
    email.reportValidity();
    status.textContent = 'Server error applied; submission is blocked.';
  });

  clearServerError.addEventListener('click', () => {
    email.setCustomValidity('');
    email.dispatchEvent(new Event('input', { bubbles: true }));
    status.textContent = 'Server error cleared.';
  });

  return wrapper;
}

export default {
  title: 'Recipes/Form',
  tags: ['autodocs'],
  render: renderFormRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Form**: a native `<form>` using native constraint validation and the Field pattern. It needs no library module or library stylesheet. Server-returned errors are applied to a named control with `setCustomValidity()` and `reportValidity()`; clearing the message lets the next submission proceed.',
          '',
          '**Markup contract:**',
          '- Use a native `<form>` and native `required`, `type` and other constraint attributes. Let the browser block invalid submission.',
          '- Read submitted values with `new FormData(form)` in a `submit` listener.',
          '- For a server error, call `control.setCustomValidity(message)` and `control.reportValidity()`. The `invalid` event fires and the Field recipe script exposes `aria-invalid` and the error description until the message is cleared, even though `reportValidity()` alone does not set `:user-invalid`.',
          '- To clear a server error, call `control.setCustomValidity(\'\')` and resync the field (for example, dispatch an `input` event). The next valid submission proceeds.',
          '',
          '```js',
          "const control = document.querySelector('input[name=\"email\"]')",
          "control.setCustomValidity('This email is already registered.')",
          'control.reportValidity()',
          '',
          '// Later, clear the server error:',
          "control.setCustomValidity('')",
          "control.dispatchEvent(new Event('input', { bubbles: true }))",
          '```',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: `tests/browser/recipes.test.ts` (Form recipe) on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const email = canvas.getByLabelText('Work email');
    const error = canvasElement.querySelector('.recipe-error');
    const status = canvasElement.querySelector('output');
    const submit = canvas.getByRole('button', { name: 'Create account' });

    if (!(email instanceof HTMLInputElement) || !(error instanceof HTMLElement)) {
      throw new Error('The Form recipe markup is incomplete.');
    }

    expect(error.hidden).toBe(true);
    await userEvent.click(submit);
    expect(email.matches(':user-invalid')).toBe(true);
    expect(error.hidden).toBe(false);

    await userEvent.type(email, 'person@example.com');
    await userEvent.click(canvas.getByRole('button', { name: 'Simulate server error' }));
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(error.textContent).toBe('This email is already registered.');

    await userEvent.click(canvas.getByRole('button', { name: 'Clear server error' }));
    expect(error.hidden).toBe(true);
    await userEvent.click(submit);
    expect(status?.textContent).toContain('Submitted work email: person@example.com');
  },
};
