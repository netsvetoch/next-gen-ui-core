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

/*
 * A native thumb's center travels from half a thumb inside one end of the track
 * to half a thumb inside the other, so the fill edges use the same math.
 */
const sliderDemoCss = `
  .slider-demo {
    --slider-thumb: 1.25rem;
    display: grid;
    gap: 0.5rem;
    inline-size: min(100%, 20rem);
    margin: 0;
    padding: 0;
    border: 0;
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .slider-demo :is(label, legend) {
    padding: 0;
  }
  .slider-demo ngui-slider {
    display: grid;
    grid-template-areas: "value" "control";
    gap: 0.5rem;
  }
  .slider-demo output {
    grid-area: value;
    font-variant-numeric: tabular-nums;
  }
  .slider-demo-track {
    grid-area: control;
    align-self: center;
    position: relative;
    block-size: 0.375rem;
    border-radius: 999px;
    background: #cbd5e1;
  }
  .slider-demo-fill {
    position: absolute;
    inset-block: 0;
    inset-inline-start: calc(
      var(--slider-thumb) / 2 +
      var(--ngui-slider-start, 0) * (100% - var(--slider-thumb)) / 100
    );
    inset-inline-end: calc(
      var(--slider-thumb) / 2 +
      (100 - var(--ngui-slider-end, 0)) * (100% - var(--slider-thumb)) / 100
    );
    border-radius: inherit;
    background: #0f766e;
  }
  .slider-demo-single .slider-demo-fill {
    inset-inline-start: 0;
  }
  .slider-demo input {
    appearance: none;
    -webkit-appearance: none;
    grid-area: control;
    position: relative;
    inline-size: 100%;
    block-size: var(--slider-thumb);
    margin: 0;
    background: transparent;
  }
  .slider-demo input:focus {
    outline: none;
  }
  .slider-demo input::-webkit-slider-thumb {
    -webkit-appearance: none;
    box-sizing: border-box;
    inline-size: var(--slider-thumb);
    block-size: var(--slider-thumb);
    border: 2px solid #0f766e;
    border-radius: 50%;
    background: #ffffff;
    cursor: grab;
  }
  .slider-demo input:focus-visible::-webkit-slider-thumb {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .slider-demo ngui-slider:state(dragging) input::-webkit-slider-thumb {
    cursor: grabbing;
  }
  /*
   * Overlaid thumbs: the inputs let the pointer through, and only their thumbs
   * take it back. Without this, the last input covers the thumbs below it.
   */
  .slider-demo-range input {
    pointer-events: none;
  }
  .slider-demo-range input::-webkit-slider-thumb {
    pointer-events: auto;
  }
  .slider-demo-vertical ngui-slider {
    grid-template-areas: "control" "value";
    justify-items: center;
    inline-size: max-content;
  }
  /* A vertical input's inline size is its height. */
  .slider-demo-vertical input {
    writing-mode: vertical-lr;
    direction: rtl;
    inline-size: 12rem;
    block-size: var(--slider-thumb);
  }
  .slider-demo-vertical .slider-demo-track {
    justify-self: center;
    inline-size: 0.375rem;
    block-size: 12rem;
  }
  .slider-demo-vertical .slider-demo-fill {
    inset-inline: 0;
    inset-block-start: auto;
    inset-block-end: 0;
    block-size: calc(
      var(--slider-thumb) / 2 +
      var(--ngui-slider-end, 0) * (100% - var(--slider-thumb)) / 100
    );
  }
`;

const trackHtml = `
  <span class="slider-demo-track" aria-hidden="true">
    <span class="slider-demo-fill"></span>
  </span>
`;

/**
 * @param {string} html
 */
function createDemo(html) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `<style>${sliderDemoCss}</style>${html}`;
  return wrapper;
}

function renderSingle() {
  const id = nextId('slider-volume');
  return createDemo(`
    <div class="slider-demo slider-demo-single">
      <label for="${id}">Volume</label>
      <ngui-slider large-step="10">
        <output for="${id}"></output>
        ${trackHtml}
        <input type="range" id="${id}" name="volume" value="40">
      </ngui-slider>
    </div>
  `);
}

/**
 * @param {{ legend: string, hostAttributes: string,
 *   thumbs: Array<{ id: string, label: string, name: string, value: number }> }} options
 */
function rangeHtml({ legend, hostAttributes, thumbs }) {
  const inputs = thumbs.map(
    ({ id, label, name, value }) =>
      `<input type="range" id="${id}" name="${name}" value="${value}" aria-label="${label}">`,
  );
  return `
    <fieldset class="slider-demo slider-demo-range">
      <legend>${legend}</legend>
      <ngui-slider ${hostAttributes}>
        <output for="${thumbs.map(({ id }) => id).join(' ')}"></output>
        ${trackHtml}
        ${inputs.join('')}
      </ngui-slider>
    </fieldset>
  `;
}

function renderRange() {
  const id = nextId('slider-hours');
  return createDemo(
    rangeHtml({
      legend: 'Quiet hours',
      // The gap keeps the two thumbs from covering each other.
      hostAttributes: 'min="0" max="24" min-steps-between="2" large-step="4"',
      thumbs: [
        { id: `${id}-from`, label: 'From hour', name: 'from', value: 8 },
        { id: `${id}-to`, label: 'To hour', name: 'to', value: 18 },
      ],
    }),
  );
}

function renderVertical() {
  const id = nextId('slider-gain');
  return createDemo(`
    <div class="slider-demo slider-demo-single slider-demo-vertical">
      <label for="${id}">Gain</label>
      <ngui-slider large-step="10">
        <output for="${id}"></output>
        ${trackHtml}
        <input type="range" id="${id}" name="gain" value="60">
      </ngui-slider>
    </div>
  `);
}

function renderPriceRange() {
  const id = nextId('slider-price');
  const wrapper = createDemo(
    rangeHtml({
      legend: 'Price',
      hostAttributes:
        'lang="en-US" min="0" max="500" step="5" min-steps-between="10" large-step="50"',
      thumbs: [
        { id: `${id}-min`, label: 'Minimum price', name: 'min-price', value: 100 },
        { id: `${id}-max`, label: 'Maximum price', name: 'max-price', value: 350 },
      ],
    }),
  );
  const slider = /** @type {import('../slider.js').NguiSliderElement} */ (
    wrapper.querySelector('ngui-slider')
  );
  slider.formatOptions = { style: 'currency', currency: 'USD' };
  return wrapper;
}

export default {
  title: 'Primitives/Slider',
  tags: ['autodocs'],
  render: renderSingle,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element enhancing its direct `<input type="range">` children as thumbs. The native inputs keep labeling, keyboard and pointer input, form submission and reset. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Place one or more `<input type="range">` as **direct children** of `<ngui-slider>`, in ascending order, and name each with a `<label for=".">` or `aria-label`.',
          '- Set `min`, `max` and `step` on the host. A thumb keeps its own attribute when it has one.',
          '- Thumbs stop at their neighbors. `min-steps-between` keeps them that many steps apart.',
          '- Set `large-step` to move by that amount with PageUp, PageDown and Shift+Arrow.',
          '- A direct `<output>` whose `for` names one thumb shows its value; naming two shows both.',
          '- Set the `formatOptions` property to format values with `Intl.NumberFormat` in the nearest `lang`. It also sets each thumb\'s `aria-valuetext`.',
          '- Read or write the host `value`, a number for one thumb and an array for several. Script writes are silent.',
          '',
          '**Author styling:**',
          '- Draw the fill from `--ngui-slider-start` and `--ngui-slider-end`, unitless numbers from 0 to 100: `calc(var(--ngui-slider-end) * 1%)`. To line up with native thumbs, subtract the thumb width from the travel, as these stories do.',
          '- To overlay several thumbs, set `pointer-events: none` on the inputs and `pointer-events: auto` on `::-webkit-slider-thumb`.',
          '- Make a slider vertical with `writing-mode: vertical-lr; direction: rtl` on the input.',
          '- Style a held thumb with `ngui-slider:state(dragging)`.',
          '',
          '**Base UI parity gaps (not reproduced):** thumbs stop at neighbors, with no `push` or `swap` collision behavior; no `thumbAlignment="edge"`; clicking the track does not move the nearest thumb in multi-thumb sliders; no neighbor-aware `aria-valuemin`/`aria-valuemax`; and no marks API.',
        ].join('\n'),
      },
    },
  },
};

/**
 * @param {HTMLElement} canvasElement
 * @param {string} label
 */
function getThumb(canvasElement, label) {
  return /** @type {HTMLInputElement} */ (within(canvasElement).getByLabelText(label));
}

/**
 * @param {HTMLElement} canvasElement
 */
function getParts(canvasElement) {
  const host = /** @type {import('../slider.js').NguiSliderElement} */ (
    canvasElement.querySelector('ngui-slider')
  );
  const output = /** @type {HTMLOutputElement} */ (canvasElement.querySelector('output'));
  return { host, output };
}

// Synthetic keys do not move a native range, so the plays use the large-step
// keys, which the library handles.

export const Single = {
  play: async ({ canvasElement }) => {
    const { host, output } = getParts(canvasElement);

    getThumb(canvasElement, 'Volume').focus();
    await userEvent.keyboard('{PageUp}');
    expect(host.value).toBe(50);
    expect(output.value).toBe('50');
    expect(host.style.getPropertyValue('--ngui-slider-end')).toBe('50');
  },
};

export const Range = {
  render: renderRange,
  play: async ({ canvasElement }) => {
    const { host, output } = getParts(canvasElement);

    getThumb(canvasElement, 'From hour').focus();
    await userEvent.keyboard('{PageDown}');
    getThumb(canvasElement, 'To hour').focus();
    await userEvent.keyboard('{PageUp}');

    expect(host.value).toEqual([4, 22]);
    expect(output.value).toBe('4\u201322');
  },
};

export const Vertical = {
  render: renderVertical,
  play: async ({ canvasElement }) => {
    const { host } = getParts(canvasElement);
    const thumb = getThumb(canvasElement, 'Gain');
    const { width, height } = thumb.getBoundingClientRect();
    expect(height).toBeGreaterThan(width);

    thumb.focus();
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(host.value).toBe(70);
  },
};

export const PriceRange = {
  render: renderPriceRange,
  play: async ({ canvasElement }) => {
    const { output } = getParts(canvasElement);
    const minimum = getThumb(canvasElement, 'Minimum price');

    expect(output.value).toBe('$100.00\u2013$350.00');
    minimum.focus();
    await userEvent.keyboard('{PageUp}');
    expect(minimum).toHaveAttribute('aria-valuetext', '$150.00');
    expect(output.value).toBe('$150.00\u2013$350.00');
  },
};
