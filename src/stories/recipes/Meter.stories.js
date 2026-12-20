import { expect, fireEvent, within } from 'storybook/test';

const parityGaps = [
  'Intl value formatting: the `format`, `locale` and `getAriaValueText` props, and the automatically formatted `Meter.Value`. The recipe shows author-written value text and keeps it in sync with an author script.',
  'The `Meter.Root`, `Meter.Track`, `Meter.Indicator`, `Meter.Value` and `Meter.Label` parts. The recipe uses one native `<meter>` with a `<label>`, styled through `::-webkit-meter-*` pseudo-elements.',
  '`render` prop and state-driven `className` / `style` callbacks.',
];

function renderMeterRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-meter-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-meter-demo {
        display: grid;
        gap: 1rem;
        max-inline-size: 24rem;
        font-family: system-ui, sans-serif;
      }
      .recipe-meter-field {
        display: grid;
        gap: 0.35rem;
      }
      .recipe-meter {
        appearance: none;
        inline-size: 100%;
        block-size: 0.75rem;
      }
      .recipe-meter::-webkit-meter-bar {
        block-size: 0.75rem;
        border: 1px solid #64748b;
        border-radius: 999px;
        background: #e2e8f0;
      }
      .recipe-meter::-webkit-meter-optimum-value {
        background: #15803d;
      }
      .recipe-meter::-webkit-meter-suboptimum-value {
        background: #b45309;
      }
      .recipe-meter::-webkit-meter-even-less-good-value {
        background: #b91c1c;
      }
    </style>

    <div class="recipe-meter-field">
      <label for="recipe-meter-storage">Storage used</label>
      <meter
        id="recipe-meter-storage"
        class="recipe-meter"
        min="0"
        max="1"
        low="0.5"
        high="0.8"
        optimum="0"
        value="0.6"
        aria-valuetext="6 GB of 10 GB used"
      ></meter>
      <span>6 GB of 10 GB used</span>
    </div>

    <div class="recipe-meter-field">
      <label for="recipe-meter-humidity">Room humidity</label>
      <meter
        id="recipe-meter-humidity"
        class="recipe-meter"
        min="0"
        max="100"
        low="30"
        high="60"
        optimum="45"
        value="45"
        aria-valuetext="45% relative humidity"
      ></meter>
      <span id="recipe-meter-humidity-text">45% relative humidity</span>
    </div>

    <div class="recipe-meter-field">
      <label for="recipe-meter-reading">Simulated humidity reading</label>
      <input id="recipe-meter-reading" type="range" min="0" max="100" value="45" />
    </div>
  `;

  const meter = /** @type {HTMLMeterElement} */ (wrapper.querySelector('#recipe-meter-humidity'));
  const text = /** @type {HTMLElement} */ (wrapper.querySelector('#recipe-meter-humidity-text'));
  const reading = /** @type {HTMLInputElement} */ (wrapper.querySelector('#recipe-meter-reading'));
  reading.addEventListener('input', () => {
    meter.value = reading.valueAsNumber;
    text.textContent = `${meter.value}% relative humidity`;
    meter.setAttribute('aria-valuetext', text.textContent);
  });

  return wrapper;
}

export default {
  title: 'Recipes/Meter',
  tags: ['autodocs'],
  render: renderMeterRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Meter**: a native `<meter>` named by a `<label>`, with author-written value text. It needs no library module or library stylesheet.',
          '',
          '**Markup contract:**',
          '- Name the meter with `<label for="…">` or `aria-labelledby`, and set `min`, `max` and `value`.',
          '- Where ranges matter, set `low`, `high` and `optimum`. The browser picks the optimum, suboptimum or even-less-good state from `value` alone.',
          '- Show the value as text and repeat it in `aria-valuetext`, which assistive technology reads instead of the number. A meter is not a control, so never add `tabindex`.',
          '- To style the bar, set `appearance: none` and use the `::-webkit-meter-*` pseudo-elements. Do not rely on color alone: the value text carries the information.',
          '',
          '**Keeping the value text in sync** is the author script’s job:',
          '',
          '```js',
          "const meter = document.querySelector('#recipe-meter-humidity')",
          "const text = document.querySelector('#recipe-meter-humidity-text')",
          '',
          'function setHumidity(value) {',
          '  meter.value = value',
          '  text.textContent = `${meter.value}% relative humidity`',
          "  meter.setAttribute('aria-valuetext', text.textContent)",
          '}',
          '```',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: `tests/browser/recipes.test.ts` (Meter recipe) on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByLabelText('Storage used')).toHaveProperty('value', 0.6);

    await fireEvent.input(canvas.getByLabelText('Simulated humidity reading'), {
      target: { value: '80' },
    });
    expect(canvas.getByLabelText('Room humidity')).toHaveProperty('value', 80);
    expect(canvas.getByText('80% relative humidity')).toBeDefined();
  },
};
