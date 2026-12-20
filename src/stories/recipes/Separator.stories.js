import { expect, within } from 'storybook/test';

const parityGaps = [
  '`render` prop and state-driven `className` / `style` callbacks receiving `Separator.State` (`orientation`).',
  'The automatic `data-orientation` attribute on a single `<div>` element. The recipe uses a native `<hr>` for horizontal separators and `<div role="separator" aria-orientation="vertical">` for vertical separators.',
];

function renderSeparatorRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-separator-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-separator-demo {
        display: grid;
        gap: 0.75rem;
        max-inline-size: 34rem;
        font-family: system-ui, sans-serif;
      }
      .recipe-separator-demo p {
        margin: 0;
      }
      .recipe-separator-demo hr {
        inline-size: 100%;
        margin: 0;
        border: 0;
        border-block-start: 1px solid #94a3b8;
      }
      .recipe-separator-row {
        display: flex;
        align-items: center;
        gap: 1rem;
      }
      .recipe-separator-vertical {
        inline-size: 1px;
        block-size: 2rem;
        background: #94a3b8;
      }
    </style>

    <p>Shipping address</p>
    <hr />
    <p>Billing address</p>

    <div class="recipe-separator-row">
      <span>Overview</span>
      <div class="recipe-separator-vertical" role="separator" aria-orientation="vertical"></div>
      <span>Activity</span>
    </div>
  `;
  return wrapper;
}

export default {
  title: 'Recipes/Separator',
  tags: ['autodocs'],
  render: renderSeparatorRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Separator**: `<hr>` for horizontal separators and an element with `role="separator"` and `aria-orientation="vertical"` for vertical separators. Neither is focusable, and the recipe needs no library module or stylesheet.',
          '',
          '**Markup contract:**',
          '- Use `<hr>` for a horizontal separator. Its implicit ARIA role is `separator` with horizontal orientation.',
          '- For a vertical separator, use `<div role="separator" aria-orientation="vertical"></div>` and style its block size and inline border or background.',
          '- Never add `tabindex` or pointer handlers: a separator is not an interactive control.',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: `tests/browser/recipes.test.ts` (Separator recipe) on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const separators = canvas.getAllByRole('separator');
    expect(separators).toHaveLength(2);

    const horizontal = separators.find((separator) => separator instanceof HTMLHRElement);
    const vertical = separators.find((separator) => separator.getAttribute('role') === 'separator');
    expect(horizontal).toBeDefined();
    expect(vertical).toHaveAttribute('aria-orientation', 'vertical');
  },
};
