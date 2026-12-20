import { userEvent } from 'storybook/test';

import { bindFieldPatterns, fieldPatternCss, fieldPatternHtml } from './field-pattern.js';

const parityGaps = [
  'Controlled and uncontrolled React `value`, `defaultValue` and `onValueChange` props with `Input.ChangeEventDetails` (`reason`, `event`, `cancel`, `allowPropagation`). The recipe uses native `value`, `defaultValue` and native input events.',
  '`render` prop and state-driven `className` and `style` callbacks receiving `Input.State`.',
  'Automatic Field-integration data attributes (`data-valid`, `data-invalid`, `data-dirty`, `data-touched`, `data-filled`, `data-focused`, `data-disabled`). The recipe uses native CSS states such as `:user-valid`, `:user-invalid`, `:focus-within` and `:placeholder-shown`.',
  'Automatic label, description and error wiring from Base UI `Field`. The recipe wires ids, `aria-describedby`, `aria-invalid` and error visibility with the documented author script.',
  'Canary does not expose native `:invalid` or `:user-invalid` as an invalid state in the accessibility tree, so the recipe ships the small author script that toggles `aria-invalid` and the error reference on `invalid`, `input` and `blur`.',
];

function renderInputRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-input-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-input-demo {
        font-family: system-ui, sans-serif;
      }
      ${fieldPatternCss}
    </style>
    <form>
      ${fieldPatternHtml({
        id: 'recipe-input-email',
        label: 'Work email',
        name: 'email',
        type: 'email',
        description: 'We only use this address for receipts.',
        errorMessage: 'Enter a valid work email.',
        required: true,
        autocomplete: 'email',
        placeholder: 'name@company.com',
      })}
      <div class="recipe-field-actions">
        <button type="submit" class="recipe-field-button recipe-field-button--primary">Subscribe</button>
        <output class="recipe-status" aria-live="polite">No submission yet.</output>
      </div>
    </form>
  `;

  bindFieldPatterns(wrapper);

  const form = /** @type {HTMLFormElement} */ (wrapper.querySelector('form'));
  const status = /** @type {HTMLOutputElement} */ (wrapper.querySelector('output'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = `Submitted work email: ${String(new FormData(form).get('email'))}`;
  });

  return wrapper;
}

export default {
  title: 'Recipes/Input',
  tags: ['autodocs'],
  render: renderInputRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Input**: a native `<input>` inside the Field pattern, with a `<label>`, description, hidden error message and visible `:user-valid` / `:user-invalid` styling. It needs no library module or library stylesheet.',
          '',
          '**Markup contract:**',
          '- Give the native `<input>` an explicit `type`, `id` and `name`, and associate it with a `<label for="…">`.',
          '- Reference the description with `aria-describedby`. Keep the error element hidden and out of `aria-describedby` until validation becomes user-visible.',
          '- Style valid and invalid states with `:user-valid` and `:user-invalid`, which stay quiet until an edited value loses focus or the form is submitted. Focusing and leaving without an edit stays quiet.',
          '',
          '**Validation script:** on Canary, native validity is not exposed to the accessibility tree and `aria-errormessage` is ignored without `aria-invalid`. The recipe toggles `aria-invalid="true"` and adds the error id to `aria-describedby` on `invalid`, `input` and `blur`, removing them when the control is no longer `:user-invalid`. See the Field recipe for the full snippet.',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: `tests/browser/recipes.test.ts` (Input and Field recipes) on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const input = /** @type {HTMLInputElement} */ (
      canvasElement.querySelector('#recipe-input-email-control')
    );
    const error = canvasElement.querySelector('#recipe-input-email-error');
    const submit = canvasElement.querySelector('button[type="submit"]');

    if (!(input instanceof HTMLInputElement) || !(error instanceof HTMLElement) || !submit) {
      throw new Error('The Input recipe markup is incomplete.');
    }

    if (input.matches(':user-invalid') || !error.hidden || input.hasAttribute('aria-invalid')) {
      throw new Error('The Input recipe should stay quiet before interaction.');
    }

    await userEvent.click(input);
    await userEvent.keyboard('not-an-email');
    await userEvent.click(submit);

    if (!input.matches(':user-invalid') || error.hidden) {
      throw new Error('Submitting an invalid Input recipe should show its error.');
    }
    if (input.getAttribute('aria-invalid') !== 'true') {
      throw new Error('The Input recipe should expose aria-invalid after interaction.');
    }
  },
};
