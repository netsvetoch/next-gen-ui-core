import { expect, fn, userEvent, within } from 'storybook/test';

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
const autocompleteDemoCss = `
  .autocomplete-demo {
    color: #0f172a;
    font-family: system-ui, sans-serif;
    min-block-size: 20rem;
  }
  .autocomplete-demo__label {
    display: block;
    margin-block-end: 0.5rem;
    font-weight: 700;
  }
  .autocomplete-demo ngui-autocomplete {
    display: flex;
    gap: 0.35rem;
    max-inline-size: 22rem;
  }
  .autocomplete-demo__row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .autocomplete-demo input {
    flex: 1;
    min-inline-size: 8rem;
    padding: 0.45rem 0.65rem;
    border: 2px solid #64748b;
    border-radius: 6px;
    font: inherit;
  }
  /* The --clear button replaces the browser's own one. */
  .autocomplete-demo input::-webkit-search-cancel-button {
    display: none;
  }
  .autocomplete-demo input:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 1px;
  }
  .autocomplete-demo button {
    padding: 0.35rem 0.65rem;
    border: 1px solid #64748b;
    border-radius: 6px;
    background: #f1f5f9;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .autocomplete-demo__popup {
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
  .autocomplete-demo [role="option"] {
    padding: 0.35rem 0.65rem;
    border: 2px solid transparent;
    border-radius: 6px;
    cursor: pointer;
    user-select: none;
  }
  .autocomplete-demo [role="option"][data-highlighted] {
    border-color: #1d4ed8;
    background: #dbeafe;
  }
  .autocomplete-demo [data-empty] {
    margin: 0;
    padding: 0.35rem 0.65rem;
    color: #475569;
  }
  .autocomplete-demo__status {
    display: block;
    margin-block: 0.85rem 0;
    color: #475569;
    font-size: 0.875rem;
  }
`;

/**
 * @param {{
 *   label: string,
 *   suggestions: string[],
 *   attributes?: Record<string, string>,
 *   name?: string,
 *   empty?: string,
 *   clear?: string,
 * }} options
 */
function createAutocomplete({ label, suggestions, attributes = {}, name = 'q', empty, clear }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'autocomplete-demo';

  const style = document.createElement('style');
  style.textContent = autocompleteDemoCss;

  const input = document.createElement('input');
  input.type = 'search';
  input.id = nextId('autocomplete-input');
  input.name = name;
  input.autocomplete = 'off';

  const visibleLabel = document.createElement('label');
  visibleLabel.className = 'autocomplete-demo__label';
  visibleLabel.htmlFor = input.id;
  visibleLabel.textContent = label;

  const surface = document.createElement('div');
  surface.className = 'autocomplete-demo__popup';
  surface.popover = 'manual';
  // A scrolling box would otherwise become a focus stop of its own.
  surface.tabIndex = -1;

  const list = document.createElement('div');
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', `${label} suggestions`);
  list.append(
    ...suggestions.map((text) => {
      const option = document.createElement('div');
      option.setAttribute('role', 'option');
      option.textContent = text;
      return option;
    })
  );
  surface.append(list);

  if (empty) {
    const part = document.createElement('p');
    part.setAttribute('data-empty', '');
    part.textContent = empty;
    surface.append(part);
  }

  const autocomplete = document.createElement('ngui-autocomplete');
  for (const [attribute, value] of Object.entries(attributes)) {
    autocomplete.setAttribute(attribute, value);
  }
  autocomplete.append(input);
  if (clear) {
    const button = document.createElement('button');
    button.type = 'button';
    // Out of the tab order: Escape and editing already work from the input.
    button.tabIndex = -1;
    button.setAttribute('command', '--clear');
    button.setAttribute('commandfor', input.id);
    button.setAttribute('aria-label', clear);
    button.textContent = '×';
    autocomplete.append(button);
  }
  autocomplete.append(surface);

  wrapper.append(style, visibleLabel, autocomplete);
  return { wrapper, autocomplete, input };
}

/** @param {string} text */
function createStatus(text) {
  const status = document.createElement('output');
  status.className = 'autocomplete-demo__status';
  status.textContent = text;
  return status;
}

const searches = [
  'Accessible combobox pattern',
  'Anchor positioning',
  'Custom elements',
  'Form-associated elements',
  'Invoker commands',
  'Popover API',
];

const countries = [
  'Brazil',
  'Cameroon',
  'Canada',
  'Egypt',
  'France',
  'Germany',
  'India',
  'Japan',
  'Mexico',
  'Norway',
];

function renderSearchBox() {
  const { wrapper, input } = createAutocomplete({
    label: 'Search the docs',
    suggestions: searches,
    empty: 'No suggestions. Your text is kept as typed.',
    clear: 'Clear search',
  });
  const status = createStatus('Query: none');
  // Choosing a suggestion reports `input` too, so this follows both.
  input.addEventListener('input', () => {
    status.textContent = `Query: ${input.value || 'none'}`;
  });
  wrapper.append(status);
  return wrapper;
}

function renderInlineCompletion() {
  const { wrapper } = createAutocomplete({
    label: 'Country',
    attributes: { mode: 'both', lang: 'en' },
    name: 'country',
    suggestions: countries,
    empty: 'No matching countries',
    clear: 'Clear country',
  });
  return wrapper;
}

const onSearch = fn();

function renderSubmitOnSelect() {
  const { wrapper, autocomplete } = createAutocomplete({
    label: 'Site search',
    attributes: { 'auto-highlight': '', 'submit-on-select': '' },
    suggestions: searches,
    clear: 'Clear search',
  });

  const form = document.createElement('form');
  form.setAttribute('role', 'search');
  const submit = document.createElement('button');
  submit.textContent = 'Search';
  const status = createStatus('Not searched');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = String(new FormData(form).get('q'));
    onSearch(query);
    status.textContent = `Searched for: ${query}`;
  });

  const label = /** @type {HTMLLabelElement} */ (wrapper.querySelector('label'));
  const row = document.createElement('div');
  row.className = 'autocomplete-demo__row';
  // Beside the input, so that the open popup never covers the button.
  row.append(autocomplete, submit);
  form.append(label, row, status);
  wrapper.append(form);
  return wrapper;
}

function renderStaticList() {
  const { wrapper } = createAutocomplete({
    label: 'Tag',
    attributes: { mode: 'none', 'open-on-click': '' },
    name: 'tag',
    suggestions: ['bug', 'documentation', 'enhancement', 'question'],
    clear: 'Clear tag',
  });
  return wrapper;
}

export default {
  title: 'Primitives/Autocomplete',
  tags: ['autodocs'],
  render: renderSearchBox,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element that completes free text in a native input from a popup list of suggestions you write as your own markup. The input keeps its value, name and validation. No library stylesheet is required; these examples position the popup with their own anchor rules.',
          '',
          '**Markup contract:**',
          '- Put one text-entry `<input>` and one `popover="manual"` surface directly inside `<ngui-autocomplete>`. The surface is, or contains, an element with `role="listbox"` holding `role="option"` elements. Choosing one writes its `data-value`, or else its trimmed text.',
          '- Name the input with a `<label>` and the listbox with `aria-label` or `aria-labelledby`.',
          '- `mode` is `list` (default), `both`, `inline` or `none`. `list` and `both` filter the suggestions; `both` and `inline` complete the typed text in the input.',
          '- `open-on-click` opens the popup from a click, `auto-highlight` (or `auto-highlight="always"`) highlights the first suggestion, and `submit-on-select` submits the form after choosing.',
          '- A `[data-empty]` element in the surface shows only when no option is visible.',
          '- An optional button with `command="--clear"` targeting the input empties it. Give a scrolling surface `tabindex="-1"`.',
          '- Choosing fires one `input` and one `change` event from the input. Listen on the input, or in the bubbling phase above it: a capturing listener above the host also sees the native `change` the browser fires when focus leaves.',
          '- Style `[data-highlighted]` and `:state(open)`. Don\'t set `display` on options, groups or `[data-empty]` without excluding `[hidden]`.',
          '',
          '**Out of scope:** virtualization (every option is real DOM), grid layout (the list is one-dimensional), creatable items (free text stays in the input, but it isn\'t added as a suggestion) and a status part that the library fills. Write your own live region to announce result counts.',
        ].join('\n'),
      },
    },
  },
};

export const SearchBox = {
  render: renderSearchBox,
  parameters: {
    docs: {
      description: {
        story:
          'The default `list` mode filters suggestions as you type and keeps free text. A `--clear` button empties the input.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('combobox', { name: 'Search the docs' });

    expect(input).toHaveAttribute('aria-autocomplete', 'list');
    await userEvent.click(input);
    expect(input).toHaveAttribute('aria-expanded', 'false');

    await userEvent.type(input, 'element');
    expect(canvas.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Custom elements',
      'Form-associated elements',
    ]);

    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(input).toHaveValue('Custom elements');
    expect(input).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(canvas.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();

    await userEvent.type(input, 'zz');
    expect(canvas.getByText('No suggestions. Your text is kept as typed.')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveValue('zz');
  },
};

export const InlineCompletion = {
  render: renderInlineCompletion,
  parameters: {
    docs: {
      description: {
        story:
          '`mode="both"` filters the list and completes the input with the first suggestion that starts with the typed text. The added part is selected, so typing on replaces it.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = /** @type {HTMLInputElement} */ (
      canvas.getByRole('combobox', { name: 'Country' })
    );

    expect(input).toHaveAttribute('aria-autocomplete', 'both');
    await userEvent.type(input, 'can');
    expect(input).toHaveValue('Canada');
    expect(input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0)).toBe('ada');
    expect(canvas.getAllByRole('option')).toHaveLength(1);

    await userEvent.keyboard('{Backspace}');
    expect(input).toHaveValue('can');

    await userEvent.click(canvas.getByRole('option', { name: 'Canada' }));
    expect(input).toHaveValue('Canada');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  },
};

export const SubmitOnSelect = {
  render: renderSubmitOnSelect,
  parameters: {
    docs: {
      description: {
        story:
          'A search form with `auto-highlight` and `submit-on-select`: Enter or a click on a suggestion fills the input and submits.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('combobox', { name: 'Site search' });
    onSearch.mockClear();

    await userEvent.type(input, 'po');
    await userEvent.keyboard('{Enter}');
    expect(input).toHaveValue('Anchor positioning');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(onSearch.mock.calls).toEqual([['Anchor positioning']]);

    await userEvent.clear(input);
    await userEvent.type(input, 'po');
    await userEvent.click(canvas.getByRole('option', { name: 'Popover API' }));
    expect(onSearch.mock.calls).toEqual([['Anchor positioning'], ['Popover API']]);
  },
};

export const StaticList = {
  render: renderStaticList,
  parameters: {
    docs: {
      description: {
        story:
          '`mode="none"` with `open-on-click`: every suggestion stays visible whatever you type, and nothing is completed.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('combobox', { name: 'Tag' });

    expect(input).toHaveAttribute('aria-autocomplete', 'none');
    await userEvent.click(input);
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(canvas.getAllByRole('option')).toHaveLength(4);

    await userEvent.type(input, 'do');
    expect(input).toHaveValue('do');
    expect(canvas.getAllByRole('option')).toHaveLength(4);

    await userEvent.click(canvas.getByRole('option', { name: 'bug' }));
    expect(input).toHaveValue('bug');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  },
};
