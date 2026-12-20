import { userEvent } from 'storybook/test';

import { bindFieldPatterns, fieldPatternCss, fieldPatternHtml } from './field-pattern.js';

const parityGaps = [
  '`validate` custom validation functions (including async validation), `validationMode` (`onSubmit`, `onBlur`, `onChange`), `validationDebounceTime` and `actionsRef.validate()`. The recipe uses native constraint validation and `:user-valid` / `:user-invalid`.',
  '`Field.Validity` render functions and `Field.Error` `match` filtering by ValidityState flag. The recipe toggles one author-written message (or the current custom validity message) without per-flag matching.',
  '`Field.Item` grouping for checkbox and radio groups, controlled `dirty`, `touched`, `invalid` and `disabled` props, and `name` / `id` coordination props.',
  'Automatic field state data attributes (`data-valid`, `data-invalid`, `data-dirty`, `data-touched`, `data-filled`, `data-focused`, `data-disabled`) on every part. The recipe uses native CSS states such as `:user-valid`, `:user-invalid`, `:placeholder-shown` and `:focus-within`.',
  '`render` prop, state-driven `className` / `style` callbacks, and `Field.Label` `nativeLabel` composition.',
];

function renderFieldRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-field-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-field-demo {
        font-family: system-ui, sans-serif;
      }
      ${fieldPatternCss}
    </style>
    <form>
      ${fieldPatternHtml({
        id: 'recipe-field-name',
        label: 'Full name',
        name: 'full-name',
        type: 'text',
        description: 'Shown on your public profile.',
        errorMessage: 'Enter your full name.',
        required: true,
        autocomplete: 'name',
        placeholder: 'Ada Lovelace',
      })}
      <div class="recipe-field-actions">
        <button type="submit" class="recipe-field-button recipe-field-button--primary">Save profile</button>
        <output class="recipe-status" aria-live="polite">Nothing saved yet.</output>
      </div>
    </form>
  `;

  bindFieldPatterns(wrapper);

  const form = /** @type {HTMLFormElement} */ (wrapper.querySelector('form'));
  const status = /** @type {HTMLOutputElement} */ (wrapper.querySelector('output'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = `Saved profile for ${String(new FormData(form).get('full-name'))}.`;
  });

  return wrapper;
}

export default {
  title: 'Recipes/Field',
  tags: ['autodocs'],
  render: renderFieldRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Field**: a native control associated with a `<label>`, description and hidden error message. Visible valid and invalid styling uses `:user-valid` and `:user-invalid`. It needs no library module or library stylesheet.',
          '',
          '**Markup contract:**',
          '- Put the `<label for="…">` before the control, or wrap the control in the label.',
          '- Point `aria-describedby` at the description. Keep the error hidden and out of `aria-describedby` until the error is visible.',
          '- The error stays quiet on load. After the value is edited and the control loses focus, or after submission, `:user-invalid` matches and the author script reveals the error. Focusing and leaving without an edit stays quiet.',
          '',
          '**Author validation script (required on Canary):** Chrome Canary does not expose native `:invalid` or `:user-invalid` as an invalid state in the accessibility tree, and `aria-errormessage` is only exposed when `aria-invalid="true"` is authored. The smallest script toggles `aria-invalid` and the error reference on `invalid`, `input`, `blur` and form `reset`, and keeps a reported custom error until it is cleared:',
          '',
          '```js',
          "const control = document.querySelector('#recipe-field-name-control')",
          "const error = document.querySelector('#recipe-field-name-error')",
          'const descriptionId = control.getAttribute(\'aria-describedby\')',
          'const defaultMessage = error.textContent',
          '',
          '// reportValidity() alone does not set :user-invalid.',
          'let reported = false',
          '',
          'function sync() {',
          '  reported &&= control.validity.customError',
          "  const invalid = reported || control.matches(':user-invalid')",
          '  if (control.validity.customError) error.textContent = control.validationMessage',
          '  else error.textContent = defaultMessage',
          '  error.hidden = !invalid',
          "  if (invalid) control.setAttribute('aria-invalid', 'true')",
          "  else control.removeAttribute('aria-invalid')",
          '  control.setAttribute(',
          "    'aria-describedby',",
          '    invalid ? `${descriptionId} ${error.id}`.trim() : descriptionId,',
          '  )',
          '}',
          '',
          "control.addEventListener('invalid', () => {",
          '  reported = control.validity.customError',
          '  sync()',
          '  // A native constraint failure from reportValidity() is shown right away too.',
          '  error.hidden = false',
          "  control.setAttribute('aria-invalid', 'true')",
          "  control.setAttribute('aria-describedby', `${descriptionId} ${error.id}`)",
          '})',
          "control.addEventListener('input', sync)",
          "control.addEventListener('blur', sync)",
          "control.form?.addEventListener('reset', () => setTimeout(sync))",
          '```',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: `tests/browser/recipes.test.ts` (Field recipe) on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const input = /** @type {HTMLInputElement} */ (
      canvasElement.querySelector('#recipe-field-name-control')
    );
    const error = canvasElement.querySelector('#recipe-field-name-error');
    const submit = canvasElement.querySelector('button[type="submit"]');

    if (!(input instanceof HTMLInputElement) || !(error instanceof HTMLElement) || !submit) {
      throw new Error('The Field recipe markup is incomplete.');
    }

    if (input.matches(':user-invalid') || !error.hidden) {
      throw new Error('The Field recipe should stay quiet before interaction.');
    }

    await userEvent.click(submit);
    if (!input.matches(':user-invalid') || error.hidden) {
      throw new Error('Submitting an empty required Field should show its error.');
    }

    await userEvent.click(input);
    await userEvent.keyboard('Ada Lovelace');
    if (!error.hidden || input.hasAttribute('aria-invalid')) {
      throw new Error('A valid Field should clear its error and aria-invalid.');
    }
  },
};
