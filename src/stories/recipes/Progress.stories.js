import { expect, userEvent, within } from 'storybook/test';

const parityGaps = [
  'Intl value formatting: the `format`, `locale` and `getAriaValueText` props, and the automatically formatted `Progress.Value`. The recipe shows author-written status text and keeps it in sync with an author script.',
  'A completion state: the `complete` status and the `data-complete`, `data-progressing` and `data-indeterminate` attributes. The author script detects completion, and only the indeterminate state has a native selector, `:indeterminate`.',
  'The `Progress.Root`, `Progress.Track`, `Progress.Indicator`, `Progress.Value` and `Progress.Label` parts. The recipe uses one native `<progress>` with a `<label>`, styled through `::-webkit-progress-*` pseudo-elements.',
  '`render` prop and state-driven `className` / `style` callbacks.',
];

function renderProgressRecipe() {
  const wrapper = document.createElement('div');
  wrapper.className = 'recipe-progress-demo';
  wrapper.innerHTML = `
    <style>
      .recipe-progress-demo {
        display: grid;
        gap: 0.5rem;
        max-inline-size: 24rem;
        font-family: system-ui, sans-serif;
      }
      .recipe-progress {
        appearance: none;
        inline-size: 100%;
        block-size: 0.75rem;
        border: 1px solid #64748b;
        border-radius: 999px;
        overflow: hidden;
      }
      .recipe-progress::-webkit-progress-bar {
        background: #e2e8f0;
      }
      .recipe-progress::-webkit-progress-value {
        background: #0f766e;
      }
      .recipe-progress:indeterminate::-webkit-progress-bar {
        background: repeating-linear-gradient(135deg, #0f766e 0 0.5rem, #e2e8f0 0.5rem 1rem);
      }
      .recipe-progress-actions {
        display: flex;
        gap: 0.5rem;
      }
    </style>

    <label for="recipe-progress-upload">Upload report</label>
    <progress id="recipe-progress-upload" class="recipe-progress" max="100"></progress>
    <output id="recipe-progress-status" for="recipe-progress-upload">Preparing upload…</output>
    <div id="recipe-progress-files" aria-busy="true">
      <p>Attached files: report.pdf</p>
    </div>
    <div class="recipe-progress-actions">
      <button type="button" data-advance>Advance upload</button>
      <button type="button" data-restart>Restart upload</button>
    </div>
  `;

  const progress = /** @type {HTMLProgressElement} */ (wrapper.querySelector('progress'));
  const status = /** @type {HTMLOutputElement} */ (wrapper.querySelector('output'));
  const files = /** @type {HTMLElement} */ (wrapper.querySelector('#recipe-progress-files'));

  wrapper.querySelector('[data-advance]')?.addEventListener('click', () => {
    // An indeterminate progress reports value 0, so the first step is 30.
    progress.value = Math.min(progress.value + 30, progress.max);
    const done = progress.value === progress.max;
    status.textContent = done ? 'Upload complete' : `Uploading: ${progress.value}%`;
    progress.setAttribute('aria-valuetext', status.textContent);
    if (done) files.removeAttribute('aria-busy');
  });
  wrapper.querySelector('[data-restart]')?.addEventListener('click', () => {
    progress.removeAttribute('value');
    progress.removeAttribute('aria-valuetext');
    status.textContent = 'Preparing upload…';
    files.setAttribute('aria-busy', 'true');
  });

  return wrapper;
}

export default {
  title: 'Recipes/Progress',
  tags: ['autodocs'],
  render: renderProgressRecipe,
  parameters: {
    docs: {
      description: {
        component: [
          'Plain-HTML recipe for Base UI **Progress**: a native `<progress>` named by a `<label>`, with author-written status text. It needs no library module or library stylesheet.',
          '',
          '**Markup contract:**',
          '- Name the progress bar with `<label for="…">` or `aria-labelledby`, and set `max`.',
          '- Omit `value` while the amount of work is unknown. The bar is then indeterminate and matches `:indeterminate`.',
          '- Show the status as text. An `<output>` announces changes politely.',
          '- Repeat the status in `aria-valuetext`, and remove the attribute when the bar returns to indeterminate.',
          '- Mark the area being updated with `aria-busy="true"` while the task runs, and remove it when the task ends. Keep the progress bar and status outside that area.',
          '- To style the bar, set `appearance: none` and use the `::-webkit-progress-*` pseudo-elements.',
          '',
          '**Keeping the status in sync** is the author script’s job:',
          '',
          '```js',
          "const progress = document.querySelector('#recipe-progress-upload')",
          "const status = document.querySelector('#recipe-progress-status')",
          "const files = document.querySelector('#recipe-progress-files')",
          '',
          'function setProgress(value) {',
          '  progress.value = value',
          '  const done = progress.value === progress.max',
          "  status.textContent = done ? 'Upload complete' : `Uploading: ${progress.value}%`",
          "  progress.setAttribute('aria-valuetext', status.textContent)",
          "  if (done) files.removeAttribute('aria-busy')",
          '}',
          '```',
          '',
          '**Base UI parity gaps (not reproduced):**',
          ...parityGaps.map((gap) => `- ${gap}`),
          '',
          'Browser check: `tests/browser/recipes.test.ts` (Progress recipe) on the documented Chrome Canary build.',
        ].join('\n'),
      },
    },
  },
};

export const Default = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const progress = canvas.getByLabelText('Upload report');
    const advance = canvas.getByRole('button', { name: 'Advance upload' });
    const files = canvasElement.querySelector('#recipe-progress-files');

    expect(progress.matches(':indeterminate')).toBe(true);
    expect(files).toHaveAttribute('aria-busy', 'true');

    await userEvent.click(advance);
    expect(progress.matches(':indeterminate')).toBe(false);
    expect(progress).toHaveProperty('value', 30);

    for (let step = 0; step < 3; step += 1) await userEvent.click(advance);
    expect(progress).toHaveProperty('value', 100);
    expect(files).not.toHaveAttribute('aria-busy');
  },
};
