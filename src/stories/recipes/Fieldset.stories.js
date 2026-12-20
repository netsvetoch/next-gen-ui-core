import { expect, userEvent, within } from 'storybook/test';

const parityGaps = [
  'React `render` prop and state-driven `className` / `style` callbacks for `Fieldset.Root` and `Fieldset.Legend`.',
  'Base UI renders `Fieldset.Legend` as a `<div>` with library-managed label association and exposes `data-disabled` on its parts. The recipe uses a native `<fieldset>` with a native `<legend>` and the native `fieldset[disabled]` attribute.',
  'No `disabled` prop or state plumbing is added by the library; the author toggles the native `disabled` attribute (or property) on the fieldset.',
];

function renderFieldsetRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-fieldset-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-fieldset-demo {
        display: grid;
        gap: 0.75rem;
        max-inline-size: 28rem;
        font-family: system-ui, sans-serif;
      }
      .recipe-fieldset-demo fieldset {
        display: grid;
        gap: 0.75rem;
        margin: 0;
        padding: 1rem;
        border: 1px solid #94a3b8;
        border-radius: 6px;
      }
      .recipe-fieldset-demo legend {
        padding-inline: 0.25rem;
        color: #0f172a;
        font-weight: 700;
      }
      .recipe-fieldset-field {
        display: grid;
        gap: 0.25rem;
      }
      .recipe-fieldset-demo label {
        color: #0f172a;
      }
      .recipe-fieldset-demo input[type="text"] {
        box-sizing: border-box;
        padding: 0.45rem 0.55rem;
        border: 1px solid #64748b;
        border-radius: 4px;
        font: inherit;
      }
      .recipe-fieldset-demo input:focus-visible {
        outline: 3px solid #1d4ed8;
        outline-offset: 2px;
      }
      .recipe-fieldset-demo input:disabled {
        cursor: not-allowed;
      }
      .recipe-fieldset-choice {
        display: flex;
        align-items: center;
        gap: 0.4rem;
      }
      .recipe-fieldset-hint {
        margin: 0;
        color: #475569;
        font-size: 0.875rem;
      }
    </style>

    <form>
      <fieldset data-fieldset>
        <legend>Billing details</legend>

        <div class="recipe-fieldset-field">
          <label for="recipe-fieldset-company">Company name</label>
          <input id="recipe-fieldset-company" name="company" type="text" autocomplete="organization" />
        </div>

        <div class="recipe-fieldset-field">
          <label for="recipe-fieldset-tax-id">Tax ID</label>
          <input id="recipe-fieldset-tax-id" name="tax-id" type="text" />
        </div>

        <div class="recipe-fieldset-choice">
          <input id="recipe-fieldset-receipts" name="receipts" type="checkbox" value="yes" />
          <label for="recipe-fieldset-receipts">Email receipts</label>
        </div>

        <div class="recipe-fieldset-choice">
          <ngui-checkbox>
            <input id="recipe-fieldset-copy" name="invoice-copy" type="checkbox" value="yes" />
          </ngui-checkbox>
          <label for="recipe-fieldset-copy">Send invoice copies</label>
        </div>
      </fieldset>

      <div class="recipe-fieldset-choice">
        <input id="recipe-fieldset-toggle" type="checkbox" />
        <label for="recipe-fieldset-toggle">Disable billing details</label>
      </div>
    </form>
    <p class="recipe-fieldset-hint">
      Native inputs, including the input inside a library form-control element, inherit
      <code>fieldset[disabled]</code> natively.
    </p>
  `;

  const fieldset = /** @type {HTMLFieldSetElement} */ (wrapper.querySelector('fieldset'));
  const toggle = /** @type {HTMLInputElement} */ (wrapper.querySelector('#recipe-fieldset-toggle'));
  toggle.addEventListener('change', () => {
    fieldset.disabled = toggle.checked;
  });

  return wrapper;
}

export default {
  title: 'Recipes/Fieldset',
  tags: ['autodocs'],
  render: renderFieldsetRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Fieldset**: native `<fieldset>` and `<legend>` grouping related controls, with `fieldset[disabled]` disabling the whole group. It needs no library module or library stylesheet.',
          '',
          '**Markup contract:**',
          '- Put a `<legend>` first inside `<fieldset>` to name the group.',
          '- Disable every contained control by setting the `disabled` attribute or property on the `<fieldset>`. Native inputs inside library form-control elements inherit `:disabled` automatically.',
          '- Label each control with a `<label for="…">` associated with its native input.',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: `tests/browser/recipes.test.ts` (Fieldset recipe) on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fieldset = canvasElement.querySelector('fieldset');
    const toggle = canvas.getByRole('checkbox', { name: 'Disable billing details' });
    const company = canvas.getByLabelText('Company name');

    if (!(fieldset instanceof HTMLFieldSetElement)) {
      throw new Error('The Fieldset recipe is missing its fieldset.');
    }

    await userEvent.click(toggle);
    expect(fieldset.disabled).toBe(true);
    expect(company).toBeDisabled();

    await userEvent.click(toggle);
    expect(fieldset.disabled).toBe(false);
    expect(company).toBeEnabled();
  },
};
