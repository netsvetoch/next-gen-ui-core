import { expect, userEvent, within } from 'storybook/test';

const parityGaps = [
  '`render` prop and `nativeButton` for rendering the button as another tag or composing it with another component. The recipe uses a native `<button>` and sends link-styled actions to a styled `<a>`.',
  '`focusableWhenDisabled` and the automatic disabled guard and `data-disabled` attribute. The recipe keeps the loading button focusable with author-owned `aria-disabled="true"`, a click guard and author styling.',
  'State-driven `className` and `style` callbacks receiving `Button.State` (`disabled`).',
];

function renderButtonRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-button-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-button-demo {
        display: grid;
        gap: 1rem;
        max-inline-size: 34rem;
        font-family: system-ui, sans-serif;
      }
      .recipe-button-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
      }
      .recipe-button {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 2px solid #334155;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        padding: 0.5rem 0.9rem;
        font: inherit;
        line-height: 1.2;
        text-decoration: none;
        cursor: pointer;
      }
      .recipe-button--primary {
        border-color: #0f766e;
        background: #0f766e;
        color: #ffffff;
      }
      .recipe-button--secondary {
        border-color: #94a3b8;
        color: #334155;
      }
      .recipe-button:focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
      .recipe-button[aria-disabled="true"] {
        opacity: 0.6;
        cursor: progress;
      }
      .recipe-button-status {
        color: #334155;
        font-size: 0.875rem;
      }
      .recipe-button-note {
        margin: 0;
        color: #475569;
        font-size: 0.875rem;
      }
    </style>

    <form class="recipe-button-row" data-button-form>
      <button type="button" class="recipe-button" data-action-button>Run action</button>
      <button type="submit" class="recipe-button recipe-button--primary">Submit order</button>
      <output class="recipe-button-status" aria-live="polite" data-action-status>
        Actions: 0 · Submissions: 0
      </output>
    </form>

    <div class="recipe-button-row">
      <button
        type="button"
        class="recipe-button"
        aria-labelledby="recipe-button-loading-label"
        data-loading-button
      >
        <span id="recipe-button-loading-label">Save changes</span>
      </button>
      <button type="button" class="recipe-button recipe-button--secondary" data-reset-loading>
        Reset loading demo
      </button>
      <output class="recipe-button-status" aria-live="polite" data-loading-status>Idle</output>
    </div>

    <p class="recipe-button-note">
      <a class="recipe-button recipe-button--secondary" href="#recipe-button-link-target">Link-styled action</a>
      stays a real anchor with link semantics.
    </p>
    <p class="recipe-button-note" id="recipe-button-link-target">
      Use a styled <code>a</code> for navigation and a native <code>button</code> for actions.
    </p>
  `;

  const form = /** @type {HTMLFormElement} */ (wrapper.querySelector('[data-button-form]'));
  const actionButton = /** @type {HTMLButtonElement} */ (wrapper.querySelector('[data-action-button]'));
  const actionStatus = /** @type {HTMLOutputElement} */ (wrapper.querySelector('[data-action-status]'));
  const loadingButton = /** @type {HTMLButtonElement} */ (wrapper.querySelector('[data-loading-button]'));
  const loadingLabel = /** @type {HTMLElement} */ (wrapper.querySelector('#recipe-button-loading-label'));
  const loadingStatus = /** @type {HTMLOutputElement} */ (wrapper.querySelector('[data-loading-status]'));
  const resetButton = /** @type {HTMLButtonElement} */ (wrapper.querySelector('[data-reset-loading]'));

  let actions = 0;
  let submissions = 0;
  const updateActionStatus = () => {
    actionStatus.textContent = `Actions: ${actions} · Submissions: ${submissions}`;
  };

  actionButton.addEventListener('click', () => {
    actions += 1;
    updateActionStatus();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions += 1;
    updateActionStatus();
  });

  let requests = 0;
  loadingButton.addEventListener('click', () => {
    // aria-disabled does not block native activation, so the author handler guards it.
    if (loadingButton.getAttribute('aria-disabled') === 'true') return;
    requests += 1;
    loadingButton.setAttribute('aria-disabled', 'true');
    loadingLabel.textContent = 'Saving…';
    loadingStatus.textContent = `Loading request ${requests}`;
  });

  resetButton.addEventListener('click', () => {
    loadingButton.removeAttribute('aria-disabled');
    loadingLabel.textContent = 'Save changes';
    loadingStatus.textContent = 'Idle';
  });

  return wrapper;
}

export default {
  title: 'Recipes/Button',
  tags: ['autodocs'],
  render: renderButtonRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Button**: a native `<button>` with an explicit `type`. It needs no library module or stylesheet. The loading example documents a disabled state that stays focusable through `aria-disabled="true"` plus an author guard, and link-styled actions use a styled `<a>` element.',
          '',
          '**Markup contract:**',
          '- Always give `<button>` an explicit `type`. Use `type="button"` for actions so Enter and Space never submit a surrounding form, and `type="submit"` only for real submission.',
          '- For a focusable loading or disabled state, set `aria-disabled="true"` instead of the `disabled` attribute, keep focus on the button, and ignore activation in the click handler.',
          '- Keep the accessible name stable or reference changing loading text with `aria-labelledby` so assistive technology announces the new label.',
          '- Use a styled `<a href="…">` for navigation actions. Do not put button semantics on links.',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: `tests/browser/recipes.test.ts` (Button recipe) on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const actionButton = canvas.getByRole('button', { name: 'Run action' });
    const status = canvasElement.querySelector('[data-action-status]');

    await userEvent.click(actionButton);
    expect(status?.textContent).toContain('Actions: 1');
    expect(status?.textContent).toContain('Submissions: 0');

    const loadingButton = canvas.getByRole('button', { name: 'Save changes' });
    loadingButton.focus();
    await userEvent.click(loadingButton);
    expect(loadingButton).toHaveAttribute('aria-disabled', 'true');
    expect(document.activeElement).toBe(loadingButton);

    await userEvent.keyboard('{Enter}');
    expect(canvasElement.querySelector('[data-loading-status]')?.textContent).toBe('Loading request 1');
  },
};
