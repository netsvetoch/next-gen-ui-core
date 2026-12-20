import { expect, userEvent, waitFor, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

let instanceCounter = 0;

/**
 * Generates unique per-instance IDs so multiple stories rendered together in
 * Storybook Docs never collide on `id`, `for` or `commandfor`.
 * @param {string} prefix
 */
function nextId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

// Options, groups and `[data-empty]` get no `display` of their own, so that the
// `hidden` attribute written while filtering keeps working.
const comboboxDemoCss = `
  .combobox-demo {
    color: #0f172a;
    font-family: system-ui, sans-serif;
    min-block-size: 22rem;
  }
  .combobox-demo__label {
    display: block;
    margin-block-end: 0.5rem;
    font-weight: 700;
  }
  .combobox-demo ngui-combobox {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    max-inline-size: 22rem;
  }
  .combobox-demo input {
    flex: 1;
    min-inline-size: 8rem;
    padding: 0.45rem 0.65rem;
    border: 2px solid #64748b;
    border-radius: 6px;
    font: inherit;
  }
  .combobox-demo input:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 1px;
  }
  .combobox-demo ngui-combobox:state(user-invalid) input {
    border-color: #b91c1c;
    border-style: dashed;
  }
  .combobox-demo button {
    padding: 0.35rem 0.65rem;
    border: 1px solid #64748b;
    border-radius: 6px;
    background: #f1f5f9;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .combobox-demo__popup {
    position-area: block-end span-inline-end;
    position-try-fallbacks: flip-block;
    inset: auto;
    margin: 0;
    box-sizing: border-box;
    min-inline-size: anchor-size(inline);
    max-block-size: 14rem;
    overflow: auto;
    padding: 0.35rem;
    border: 1px solid #64748b;
    border-radius: 8px;
    background: #ffffff;
    color: #0f172a;
  }
  .combobox-demo__group-label {
    padding: 0.35rem 0.5rem 0.15rem;
    color: #475569;
    font-size: 0.875rem;
    font-weight: 700;
  }
  .combobox-demo [role="option"] {
    padding: 0.35rem 0.65rem;
    border: 2px solid transparent;
    border-radius: 6px;
    cursor: pointer;
    user-select: none;
  }
  .combobox-demo [role="option"][aria-selected="true"] {
    font-weight: 700;
  }
  .combobox-demo [role="option"][aria-selected="true"]::after {
    content: " ✓" / "";
  }
  .combobox-demo [role="option"][data-highlighted] {
    border-color: #1d4ed8;
    background: #dbeafe;
  }
  .combobox-demo [data-empty] {
    margin: 0;
    padding: 0.35rem 0.65rem;
    color: #475569;
  }
  .combobox-demo__chips:not(:empty) {
    display: flex;
    flex-basis: 100%;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .combobox-demo__status {
    display: block;
    margin-block: 0.85rem 0;
    color: #475569;
    font-size: 0.875rem;
  }
`;

/**
 * @typedef {{ value: string, label: string, selected?: boolean }} Option
 * @typedef {{ group: string, options: Option[] }} Group
 */

/** @param {Option} option */
function createOption({ value, label, selected = false }) {
  const option = document.createElement('div');
  option.setAttribute('role', 'option');
  option.setAttribute('data-value', value);
  if (selected) option.setAttribute('aria-selected', 'true');
  option.textContent = label;
  return option;
}

/** @param {Group} group */
function createOptionGroup({ group, options }) {
  const element = document.createElement('div');
  element.setAttribute('role', 'group');

  const heading = document.createElement('div');
  heading.className = 'combobox-demo__group-label';
  heading.id = nextId('combobox-group');
  // The text names the group; hidden so it isn't read a second time.
  heading.setAttribute('aria-hidden', 'true');
  heading.textContent = group;
  element.setAttribute('aria-labelledby', heading.id);

  element.append(heading, ...options.map(createOption));
  return element;
}

/**
 * A button that stays out of the tab order, leaving the input as the
 * combobox's only focus stop.
 * @param {{ command: string, target: string, label: string, text: string }} options
 */
function createCommandButton({ command, target, label, text }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.tabIndex = -1;
  button.setAttribute('command', command);
  button.setAttribute('commandfor', target);
  button.setAttribute('aria-label', label);
  button.textContent = text;
  return button;
}

/**
 * @param {{
 *   label: string,
 *   items: (Option | Group)[],
 *   attributes?: Record<string, string>,
 *   empty?: string,
 *   trigger?: string,
 *   clear?: string,
 * }} options
 */
function createCombobox({ label, items, attributes = {}, empty, trigger, clear }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'combobox-demo';

  const style = document.createElement('style');
  style.textContent = comboboxDemoCss;

  const input = document.createElement('input');
  input.type = 'text';
  input.id = nextId('combobox-input');
  input.autocomplete = 'off';

  const visibleLabel = document.createElement('label');
  visibleLabel.className = 'combobox-demo__label';
  visibleLabel.htmlFor = input.id;
  visibleLabel.textContent = label;

  const surface = document.createElement('div');
  surface.className = 'combobox-demo__popup';
  surface.id = nextId('combobox-popup');
  surface.popover = 'manual';
  // A scrolling box would otherwise become a focus stop of its own.
  surface.tabIndex = -1;

  const list = document.createElement('div');
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', label);
  list.append(
    ...items.map((item) => ('group' in item ? createOptionGroup(item) : createOption(item)))
  );
  surface.append(list);

  if (empty) {
    const part = document.createElement('p');
    part.setAttribute('data-empty', '');
    part.textContent = empty;
    surface.append(part);
  }

  const combobox = document.createElement('ngui-combobox');
  for (const [name, value] of Object.entries(attributes)) combobox.setAttribute(name, value);
  combobox.append(input);
  if (clear) {
    combobox.append(
      createCommandButton({ command: '--clear', target: input.id, label: clear, text: '×' })
    );
  }
  if (trigger) {
    combobox.append(
      createCommandButton({
        command: 'toggle-popover',
        target: surface.id,
        label: trigger,
        text: '▾',
      })
    );
  }
  combobox.append(surface);

  wrapper.append(style, visibleLabel, combobox);
  return { wrapper, combobox, input, surface, list };
}

/** @param {string} [text] */
function createStatus(text = '') {
  const status = document.createElement('output');
  status.className = 'combobox-demo__status';
  status.textContent = text;
  return status;
}

const countries = [
  { value: 'br', label: 'Brazil' },
  { value: 'cm', label: 'Cameroon' },
  { value: 'ca', label: 'Canada' },
  { value: 'ci', label: 'Côte d’Ivoire' },
  { value: 'eg', label: 'Egypt' },
  { value: 'fr', label: 'France' },
  { value: 'de', label: 'Germany' },
  { value: 'in', label: 'India' },
  { value: 'jp', label: 'Japan' },
  { value: 'mx', label: 'Mexico' },
  { value: 'no', label: 'Norway' },
];

function renderCountryPicker() {
  const { wrapper, combobox } = createCombobox({
    label: 'Country',
    items: countries,
    empty: 'No countries found',
    trigger: 'Show countries',
    clear: 'Clear country',
  });
  const status = createStatus('Value: none');
  combobox.addEventListener('change', () => {
    status.textContent = `Value: ${/** @type {any} */ (combobox).value ?? 'none'}`;
  });
  wrapper.append(status);
  return wrapper;
}

function renderGrouped() {
  const { wrapper } = createCombobox({
    label: 'City',
    attributes: { lang: 'en' },
    empty: 'No cities found',
    trigger: 'Show cities',
    items: [
      {
        group: 'Americas',
        options: [
          { value: 'bog', label: 'Bogotá' },
          { value: 'mtl', label: 'Montréal' },
          { value: 'sao', label: 'São Paulo' },
        ],
      },
      {
        group: 'Europe',
        options: [
          { value: 'krk', label: 'Kraków' },
          { value: 'agp', label: 'Málaga' },
          { value: 'rek', label: 'Reykjavík' },
          { value: 'zrh', label: 'Zürich' },
        ],
      },
    ],
  });
  return wrapper;
}

const languages = [
  'Arabic',
  'Bengali',
  'English',
  'French',
  'German',
  'Hindi',
  'Indonesian',
  'Japanese',
  'Korean',
  'Mandarin',
  'Portuguese',
  'Spanish',
  'Swahili',
  'Turkish',
  'Vietnamese',
].map((label) => ({ value: label.toLowerCase(), label }));

const popularLanguages = languages.filter((language) =>
  ['english', 'mandarin', 'spanish'].includes(language.value)
);

/** Stands in for a request to a server. */
const searchLanguages = (/** @type {string} */ query) =>
  new Promise((resolve) => {
    const needle = query.toLowerCase();
    setTimeout(
      () => resolve(languages.filter(({ label }) => label.toLowerCase().includes(needle))),
      200
    );
  });

function renderAsync() {
  const { wrapper, input, surface, list } = createCombobox({
    label: 'Language',
    attributes: { filter: 'none' },
    items: popularLanguages,
    empty: 'No languages found',
    trigger: 'Show languages',
  });

  // The library fills no status part, so the author announces the result count.
  const status = createStatus();
  status.setAttribute('role', 'status');

  let latest = 0;
  const showOptions = (/** @type {Option[]} */ options) => {
    list.replaceChildren(...options.map(createOption));
  };

  input.addEventListener('input', async () => {
    const request = ++latest;
    const query = input.value.trim();
    if (!query) {
      showOptions(popularLanguages);
      status.textContent = '';
      return;
    }
    status.textContent = 'Searching…';
    const results = /** @type {Option[]} */ (await searchLanguages(query));
    // A newer keystroke or a closed popup makes this response stale.
    if (request !== latest) return;
    showOptions(results);
    status.textContent = `${results.length} ${results.length === 1 ? 'result' : 'results'}`;
  });

  surface.addEventListener('toggle', (event) => {
    if (/** @type {ToggleEvent} */ (event).newState !== 'closed') return;
    latest += 1;
    showOptions(popularLanguages);
    status.textContent = '';
  });

  wrapper.append(status);
  return wrapper;
}

function renderMultiple() {
  const selected = ['ca', 'mx'];
  const { wrapper, combobox, input } = createCombobox({
    label: 'Countries to visit',
    attributes: { multiple: '' },
    items: countries.map((country) => ({
      ...country,
      selected: selected.includes(country.value),
    })),
    empty: 'No countries found',
    trigger: 'Show countries',
    clear: 'Clear countries',
  });

  const chips = document.createElement('span');
  chips.className = 'combobox-demo__chips';
  combobox.prepend(chips);

  // The library writes no chip markup: render it from `value` on each `change`.
  const renderChips = () => {
    const values = /** @type {string[]} */ (/** @type {any} */ (combobox).value);
    chips.replaceChildren(
      ...values.map((value) => {
        const label = countries.find((country) => country.value === value)?.label ?? value;
        const chip = createCommandButton({
          command: '--deselect',
          target: input.id,
          label: `Remove ${label}`,
          text: `${label} ×`,
        });
        chip.value = value;
        return chip;
      })
    );
  };
  combobox.addEventListener('change', renderChips);
  // `value` is available once the host is upgraded and connected.
  queueMicrotask(renderChips);

  return wrapper;
}

function renderRequiredInForm() {
  const { wrapper, combobox } = createCombobox({
    label: 'Country (required)',
    attributes: { name: 'country', required: '' },
    items: countries,
    empty: 'No countries found',
    trigger: 'Show countries',
  });

  const form = document.createElement('form');
  const label = /** @type {HTMLLabelElement} */ (wrapper.querySelector('label'));

  const actions = document.createElement('p');
  const submit = document.createElement('button');
  submit.textContent = 'Submit';
  const reset = document.createElement('button');
  reset.type = 'reset';
  reset.textContent = 'Reset';
  actions.append(submit, ' ', reset);

  const status = createStatus('Not submitted');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = `Submitted: ${new URLSearchParams(/** @type {any} */ (new FormData(form)))}`;
  });
  form.addEventListener('reset', () => {
    status.textContent = 'Not submitted';
  });

  form.append(label, combobox, actions, status);
  wrapper.append(form);
  return wrapper;
}

/**
 * Only the input takes sequential focus: neither the buttons, the popup nor the
 * options do.
 * @param {HTMLElement} canvasElement
 */
function expectOnlyInputTabbable(canvasElement) {
  const combobox = /** @type {HTMLElement} */ (canvasElement.querySelector('ngui-combobox'));
  const tabbable = Array.from(combobox.querySelectorAll('*')).filter(
    (element) => /** @type {HTMLElement} */ (element).tabIndex >= 0
  );
  expect(tabbable).toEqual([combobox.querySelector('input')]);
}

export default {
  title: 'Primitives/Combobox',
  tags: ['autodocs'],
  render: renderCountryPicker,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless form-associated custom element that filters a popup list of options you write as your own markup, and submits the chosen values. No library stylesheet is required; these examples position the popup with their own anchor rules.',
          '',
          '**Markup contract:**',
          '- Put one text-entry `<input>` and one `popover="manual"` surface directly inside `<ngui-combobox>`. The surface is, or contains, an element with `role="listbox"` holding `role="option"` elements with a non-empty `data-value`. An option\'s label is its `data-label`, or else its trimmed text.',
          '- Name the input with a `<label>` and the listbox with `aria-label` or `aria-labelledby`.',
          '- Typing shows the options whose label contains the text, ignoring case and accents for the nearest `lang`. Use `filter="starts-with"` for prefixes, or `filter="none"` to filter yourself.',
          '- A `[data-empty]` element in the surface shows only when no option is visible. There is no status part: write your own live region to announce result counts.',
          '- Optional buttons: `command="toggle-popover"` targeting the surface as a direct child, and `command="--clear"` targeting the input. These examples give them `tabindex="-1"`, as arrow keys and Escape already work from the input. Give a scrolling surface `tabindex="-1"` too.',
          '- With `multiple`, `value` is an array in selection order and Backspace in the empty input removes the last value. Render chips yourself on `change`, each with `command="--deselect"` and the value it removes.',
          '- With a `name`, the form submits one entry per selected value; leave the input unnamed. `required`, `readonly`, `disabled`, form reset and state restoration are supported.',
          '- Style `[data-highlighted]`, `[aria-selected="true"]`, `:state(open)` and `:state(user-invalid)`. Don\'t set `display` on options, groups or `[data-empty]` without excluding `[hidden]`.',
          '',
          '**Out of scope:** virtualization (every option is real DOM), grid layout (the list is one-dimensional) and creatable items (a typed value that matches no option can\'t be added). The status part is covered above: you write the live region yourself.',
        ].join('\n'),
      },
    },
  },
};

export const CountryPicker = {
  render: renderCountryPicker,
  parameters: {
    docs: {
      description: {
        story: 'A trigger button, a `--clear` button and a `data-empty` message.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const combobox = canvasElement.querySelector('ngui-combobox');
    const input = canvas.getByRole('combobox', { name: 'Country' });

    expectOnlyInputTabbable(canvasElement);

    await userEvent.click(canvas.getByRole('button', { name: 'Show countries' }));
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-expanded', 'true');

    await userEvent.type(input, 'zz');
    expect(canvas.getByText('No countries found')).toBeVisible();

    await userEvent.clear(input);
    await userEvent.type(input, 'mex');
    await userEvent.click(canvas.getByRole('option', { name: 'Mexico' }));
    expect(combobox).toHaveProperty('value', 'mx');
    expect(input).toHaveValue('Mexico');
    expect(input).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(canvas.getByRole('button', { name: 'Clear country' }));
    expect(combobox).toHaveProperty('value', null);
    expect(input).toHaveValue('');
  },
};

export const GroupedAccentInsensitive = {
  render: renderGrouped,
  parameters: {
    docs: {
      description: {
        story:
          'Grouped options. Typing "sao" or "zurich" finds the accented names, and groups without a match are hidden.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('combobox', { name: 'City' });

    expectOnlyInputTabbable(canvasElement);

    await userEvent.type(input, 'sao');
    expect(canvas.getByRole('option', { name: 'São Paulo' })).toBeVisible();
    expect(canvas.getByRole('group', { name: 'Americas' })).toBeVisible();
    expect(canvas.queryByRole('group', { name: 'Europe' })).toBeNull();

    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(input).toHaveValue('São Paulo');
  },
};

export const AsyncSearch = {
  render: renderAsync,
  parameters: {
    docs: {
      description: {
        story:
          '`filter="none"`: the page fetches and replaces the options itself, and announces the count through its own `role="status"` region.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const combobox = canvasElement.querySelector('ngui-combobox');
    const input = canvas.getByRole('combobox', { name: 'Language' });
    const status = canvas.getByRole('status');

    expectOnlyInputTabbable(canvasElement);

    await userEvent.type(input, 'ese');
    await waitFor(() => expect(status).toHaveTextContent('3 results'));

    await userEvent.click(canvas.getByRole('option', { name: 'Japanese' }));
    expect(combobox).toHaveProperty('value', 'japanese');
    expect(input).toHaveValue('Japanese');
    await waitFor(() => expect(status).toHaveTextContent(''));
  },
};

export const MultipleWithChips = {
  render: renderMultiple,
  parameters: {
    docs: {
      description: {
        story:
          'A `multiple` picker whose chips are author markup, rendered from `value`. Remove one with its chip, by toggling its option, or with Backspace in the empty input.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const combobox = canvasElement.querySelector('ngui-combobox');
    const input = canvas.getByRole('combobox', { name: 'Countries to visit' });

    await waitFor(() => canvas.getByRole('button', { name: 'Remove Canada' }));
    expectOnlyInputTabbable(canvasElement);

    await userEvent.type(input, 'jap');
    await userEvent.click(canvas.getByRole('option', { name: 'Japan' }));
    expect(combobox).toHaveProperty('value', ['ca', 'mx', 'jp']);
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{Escape}{Backspace}');
    expect(combobox).toHaveProperty('value', ['ca', 'mx']);

    await userEvent.click(canvas.getByRole('button', { name: 'Remove Canada' }));
    expect(combobox).toHaveProperty('value', ['mx']);
    expect(canvas.queryByRole('button', { name: 'Remove Canada' })).toBeNull();
  },
};

export const RequiredInForm = {
  render: renderRequiredInForm,
  parameters: {
    docs: {
      description: {
        story:
          'A `required` combobox with a `name`. Submitting it empty is blocked with the browser\'s own message and sets `:state(user-invalid)`.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const combobox = canvasElement.querySelector('ngui-combobox');
    const input = canvas.getByRole('combobox', { name: 'Country (required)' });
    const status = canvasElement.querySelector('output');

    expectOnlyInputTabbable(canvasElement);

    await userEvent.click(canvas.getByRole('button', { name: 'Submit' }));
    expect(status).toHaveTextContent('Not submitted');
    expect(combobox?.matches(':state(user-invalid)')).toBe(true);
    expect(input).toHaveAttribute('aria-invalid', 'true');

    await userEvent.type(input, 'can');
    await userEvent.click(canvas.getByRole('option', { name: 'Canada' }));
    expect(input).not.toHaveAttribute('aria-invalid');

    await userEvent.click(canvas.getByRole('button', { name: 'Submit' }));
    expect(status).toHaveTextContent('Submitted: country=ca');
  },
};
