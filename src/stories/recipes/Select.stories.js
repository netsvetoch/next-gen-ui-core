import { expect, userEvent, within } from 'storybook/test';

const parityGaps = [
  'Multiple selection in a dropdown (`multiple`). Use `ngui-combobox` with `multiple`, or the Checkbox Group element (`ngui-checkbox-group`).',
  'A filterable select. Use `ngui-combobox`.',
  'Item alignment with the trigger (`alignItemWithTrigger`). The picker is placed beside the select.',
  'Scroll arrows (`Select.ScrollUpArrow` and `Select.ScrollDownArrow`). A long picker scrolls natively.',
  'A backdrop (`Select.Backdrop`).',
];

function renderSelectRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-select-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-select-demo {
        display: grid;
        gap: 0.5rem;
        max-inline-size: 24rem;
        font-family: system-ui, sans-serif;
      }
      .recipe-select-demo form {
        display: grid;
        gap: 0.5rem;
        justify-items: start;
      }
      .recipe-select,
      .recipe-select::picker(select) {
        appearance: base-select;
      }
      .recipe-select {
        min-inline-size: 16rem;
        padding: 0.5rem 0.65rem;
        border: 2px solid #64748b;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        font: inherit;
      }
      .recipe-select:open {
        border-color: #0f766e;
      }
      .recipe-select:focus-visible {
        outline: 3px solid #1d4ed8;
        outline-offset: 2px;
      }
      .recipe-select:user-invalid {
        border-color: #b91c1c;
      }
      .recipe-select:has(option[value=""]:checked) {
        color: #475569;
        font-style: italic;
      }
      .recipe-select::picker-icon {
        transition: rotate 0.15s;
      }
      .recipe-select:open::picker-icon {
        rotate: 180deg;
      }
      .recipe-select::picker(select) {
        position-area: block-end span-inline-end;
        position-try-fallbacks: flip-block;
        min-inline-size: anchor-size(inline);
        margin-block: 0.25rem;
        padding: 0.25rem;
        border: 1px solid #64748b;
        border-radius: 6px;
        background: #ffffff;
      }
      .recipe-select selectedcontent,
      .recipe-select option {
        display: flex;
        align-items: center;
        gap: 0.5rem;
      }
      .recipe-select option {
        padding: 0.35rem 0.5rem;
        border-radius: 4px;
        color: #0f172a;
        font-style: normal;
        font-weight: 400;
      }
      .recipe-select option:hover,
      .recipe-select option:focus-visible {
        background: #e2e8f0;
      }
      .recipe-select option::checkmark {
        order: 1;
        margin-inline-start: auto;
        color: #0f766e;
      }
      .recipe-select optgroup {
        font-weight: 700;
      }
      .recipe-select hr {
        margin-block: 0.25rem;
        border: 0;
        border-block-start: 1px solid #94a3b8;
      }
    </style>

    <form>
      <label for="recipe-select-fruit">Fruit</label>
      <select id="recipe-select-fruit" class="recipe-select" name="fruit" required>
        <button><selectedcontent></selectedcontent></button>
        <option value="">Choose a fruit</option>
        <optgroup label="Citrus">
          <option value="lemon" label="Lemon"><span aria-hidden="true">🍋</span> Lemon</option>
          <option value="orange" label="Orange"><span aria-hidden="true">🍊</span> Orange</option>
        </optgroup>
        <optgroup label="Berries">
          <option value="strawberry" label="Strawberry"><span aria-hidden="true">🍓</span> Strawberry</option>
          <option value="blueberry" label="Blueberry"><span aria-hidden="true">🫐</span> Blueberry</option>
        </optgroup>
        <hr />
        <option value="kiwi" label="Kiwi"><span aria-hidden="true">🥝</span> Kiwi</option>
      </select>
      <div>
        <button type="submit">Order fruit</button>
        <button type="reset">Reset choice</button>
      </div>
      <output aria-live="polite">No order yet.</output>
    </form>
  `;

  const form = /** @type {HTMLFormElement} */ (wrapper.querySelector('form'));
  const status = /** @type {HTMLOutputElement} */ (wrapper.querySelector('output'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = `Ordered: ${String(new FormData(form).get('fruit'))}`;
  });
  form.addEventListener('reset', () => {
    status.textContent = 'No order yet.';
  });

  return wrapper;
}

export default {
  title: 'Recipes/Select',
  tags: ['autodocs'],
  render: renderSelectRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Select**: a native customizable `<select>` with `appearance: base-select`. It needs no library module or library stylesheet. Keyboard, typeahead, form submission, reset and `required` validation are native. A script that calls `form.reset()` while the picker is open restores the value but leaves the picker open, so Enter chooses the focused option again. An option that starts with an icon repeats its text in `label`, because native typeahead would otherwise match the icon.',
          '',
          '**Markup contract:**',
          '- Name the select with `<label for="…">`.',
          '- Set `appearance: base-select` on both the `select` and its `::picker(select)`.',
          '- Make `<button><selectedcontent></selectedcontent></button>` the first child. `selectedcontent` shows a copy of the selected option.',
          '- Options may hold rich content. Hide decorative icons with `aria-hidden="true"` so the text names the option.',
          '- Group options with `<optgroup label="…">` and separate them with `<hr>`.',
          '- For a placeholder, make the first option a direct child of the `select` with `value=""`, and add `required`. Style that state with `select:has(option[value=""]:checked)`.',
          '- Style the selected mark with `option::checkmark`, the arrow with `::picker-icon` and the open state with `:open`.',
          '- Assistive technology gets a combobox named by the label, with the selected option text as its value. Its accessibility node reports `expanded=true` while the picker is open and `false` once it closes, so the recipe needs no ARIA attributes.',
          '- Place the popup with anchor positioning on `::picker(select)`, for example `position-area` and `position-try-fallbacks`. The select is its implicit anchor.',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: the `customizable-select` probe in `tests/browser/capability-probes.ts` on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const select = canvas.getByRole('combobox', { name: 'Fruit' });

    expect(select.matches(':invalid')).toBe(true);

    await userEvent.selectOptions(select, 'lemon');
    expect(select).toHaveValue('lemon');
    expect(select.matches(':invalid')).toBe(false);

    await userEvent.click(canvas.getByRole('button', { name: 'Reset choice' }));
    expect(select).toHaveValue('');
  },
};
