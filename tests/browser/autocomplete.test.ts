import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiAutocompleteElement } from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

type AXNodeLike = {
  ignored?: boolean;
  backendDOMNodeId?: number;
  role?: { value?: string };
  name?: { value?: string };
  properties?: Array<{
    name: string;
    value?: { value?: unknown; relatedNodes?: Array<{ backendDOMNodeId?: number }> };
  }>;
};
type CDPSessionLike = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

const mounted: Element[] = [];

function mount<T extends Element = NguiAutocompleteElement>(html: string): T {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const root = wrapper.firstElementChild as T;
  document.body.appendChild(root);
  mounted.push(root);
  return root;
}

const countries = ['Canada', 'Cameroon', 'Mexico'];

const optionMarkup = (entries: string[]) => entries.map((text) => `<div role="option">${text}</div>`).join('');

let ids = 0;

function autocomplete({
  attributes = '',
  inputAttributes = '',
  entries = countries,
}: { attributes?: string; inputAttributes?: string; entries?: string[] } = {}) {
  const id = `autocomplete-${++ids}`;
  return `
    <ngui-autocomplete lang="en" ${attributes}>
      <input id="${id}-input" name="q" aria-label="Query" autocomplete="off" ${inputAttributes}>
      <button type="button" command="--clear" commandfor="${id}-input">Clear</button>
      <div id="${id}-popup" popover="manual">
        <div role="listbox" aria-label="Suggestions">${optionMarkup(entries)}</div>
        <p data-empty>No matches</p>
      </div>
    </ngui-autocomplete>
  `;
}

/** An autocomplete in a form, followed by a text field and the form's buttons. */
function page(options?: Parameters<typeof autocomplete>[0]) {
  const root = mount<HTMLFormElement>(
    `<form>${autocomplete(options)}<input aria-label="After"><button>Send</button></form>`,
  );
  const host = root.querySelector('ngui-autocomplete') as NguiAutocompleteElement;
  const submissions: Array<Array<[string, FormDataEntryValue]>> = [];
  root.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions.push(Array.from(new FormData(root)));
  });
  return {
    root,
    host,
    input: host.querySelector('input')!,
    surface: host.querySelector<HTMLElement>('[popover]')!,
    clear: host.querySelector<HTMLButtonElement>('[command="--clear"]')!,
    after: root.querySelector<HTMLInputElement>('[aria-label="After"]')!,
    submissions,
  };
}

function getOption(host: ParentNode, text: string): HTMLElement {
  const option = Array.from(host.querySelectorAll<HTMLElement>('[role="option"]')).find(
    (candidate) => candidate.textContent?.trim() === text,
  );
  if (!option) throw new Error(`Expected the option ${text}.`);
  return option;
}

const visible = (host: ParentNode) =>
  Array.from(host.querySelectorAll('[role="option"]'))
    .filter((option) => !option.closest('[hidden]'))
    .map((option) => option.textContent);

const highlighted = (host: ParentNode) => host.querySelector('[data-highlighted]')?.textContent ?? null;

const selection = (input: HTMLInputElement) => input.value.slice(input.selectionStart!, input.selectionEnd!);

/** The `input` and `change` events of the input, with its text at each one. */
function record(input: HTMLInputElement) {
  const seen: string[] = [];
  for (const type of ['input', 'change']) {
    input.addEventListener(type, () => seen.push(`${type} ${input.value}`));
  }
  return seen;
}

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

async function inspect() {
  const session = cdp() as unknown as CDPSessionLike;
  await session.send('Accessibility.enable');
  const tree = (await session.send('Page.getFrameTree')) as {
    frameTree?: { childFrames?: Array<{ frame?: { id?: string; name?: string } }> };
  };
  const frames = tree.frameTree?.childFrames ?? [];
  const frameId = (frames.find(({ frame }) => frame?.name === 'vitest-iframe') ?? frames[0])?.frame?.id;
  const { nodes = [] } = (await session.send('Accessibility.getFullAXTree', frameId ? { frameId } : {})) as {
    nodes?: AXNodeLike[];
  };
  const node = nodes.find(
    (candidate) => !candidate.ignored && candidate.role?.value === 'combobox' && candidate.name?.value === 'Query',
  );
  if (!node) throw new Error('The accessibility tree has no combobox named Query.');
  const property = (name: string) => node.properties?.find((candidate) => candidate.name === name)?.value;
  const related = (name: string) =>
    property(name)?.relatedNodes?.map((relation) => {
      const target = nodes.find((candidate) => candidate.backendDOMNodeId === relation.backendDOMNodeId);
      return `${target?.role?.value} ${target?.name?.value}`;
    });
  return { property, related };
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('completes from text-only options and data-value', async () => {
  const { host, input } = page({ entries: ['  Red Sea  '] });
  host.querySelector('[role="listbox"]')!.insertAdjacentHTML('beforeend', '<div role="option" data-value="de">Germany</div>');

  await userEvent.type(input, 'r');
  await userEvent.click(getOption(host, 'Red Sea'));
  expect(input.value).toBe('Red Sea');

  await userEvent.fill(input, 'germ');
  await userEvent.click(getOption(host, 'Germany'));
  expect(input.value).toBe('de');
});

test('submits free text and nothing else', async () => {
  const { input, submissions } = page();

  await userEvent.type(input, 'pineapple pizza');
  await userEvent.keyboard('{Enter}');

  expect(submissions).toEqual([[['q', 'pineapple pizza']]]);
});

test('exposes an open combobox with its active descendant', async () => {
  const { host, input } = page({ attributes: 'mode="both" auto-highlight' });

  await userEvent.type(input, 'ca');
  const open = await inspect();

  expect(open.property('expanded')?.value).toBe(true);
  expect(open.property('autocomplete')?.value).toBe('both');
  expect(open.related('controls')).toEqual(['listbox Suggestions']);
  expect(open.related('activedescendant')).toEqual(['option Canada']);
  expect(document.activeElement).toBe(input);
  expect(host.querySelectorAll('[role="option"][tabindex], [role="option"][aria-selected]')).toHaveLength(0);
});

test('refilters when the text of an existing option is edited in place', async () => {
  const { host, input } = page({ attributes: 'auto-highlight' });
  await userEvent.type(input, 'can');
  expect(visible(host)).toEqual(['Canada']);
  expect(highlighted(host)).toBe('Canada');

  // Edits the existing text node, so no node is added or removed.
  getOption(host, 'Canada').firstChild!.nodeValue = 'United States';
  await nextTask();

  expect(visible(host)).toEqual([]);
  const active = (input as HTMLInputElement & { ariaActiveDescendantElement: Element | null })
    .ariaActiveDescendantElement;
  expect(active === null || !active.closest('[hidden]')).toBe(true);
  expect(highlighted(host)).toBeNull();
});

test('skips focusable options with Tab in both directions', async () => {
  const { host, input, clear } = page({ attributes: 'open-on-click' });
  const canada = getOption(host, 'Canada');
  canada.tabIndex = 0;
  await nextTask();

  await userEvent.click(input);
  await userEvent.tab();
  expect(document.activeElement).toBe(clear);
  expect(host.open).toBe(true);
  await userEvent.tab({ shift: true });
  expect(document.activeElement).toBe(input);

  host.remove();
  expect(canada.getAttribute('tabindex')).toBe('0');
});

test('maps mode to aria-autocomplete', () => {
  const { host, input } = page();
  expect(input.getAttribute('aria-autocomplete')).toBe('list');
  for (const mode of ['both', 'inline', 'none', 'list']) {
    host.setAttribute('mode', mode);
    expect(input.getAttribute('aria-autocomplete')).toBe(mode);
  }
  host.setAttribute('mode', 'unknown');
  expect(input.getAttribute('aria-autocomplete')).toBe('list');
});

test('filters in list mode and shows the empty part', async () => {
  const { host, input } = page();
  const empty = host.querySelector<HTMLElement>('[data-empty]')!;

  await userEvent.type(input, 'can');
  expect(host.open).toBe(true);
  expect(visible(host)).toEqual(['Canada']);
  expect(input.value).toBe('can');
  expect(empty.hidden).toBe(true);

  await userEvent.fill(input, 'zz');
  expect(visible(host)).toEqual([]);
  expect(empty.hidden).toBe(false);
});

test('keeps a static list in none mode', async () => {
  const { host, input } = page({ attributes: 'mode="none"', entries: ['Canada', 'Mexico'] });

  await userEvent.type(input, 'ca');

  expect(visible(host)).toEqual(['Canada', 'Mexico']);
  expect(input.value).toBe('ca');
});

test('completes inline and does not complete after deleting', async () => {
  const { host, input } = page({ attributes: 'mode="both"' });

  await userEvent.type(input, 'can');
  expect(input.value).toBe('Canada');
  expect(selection(input)).toBe('ada');
  expect(visible(host)).toEqual(['Canada']);

  await userEvent.keyboard('{Backspace}');
  expect(input.value).toBe('can');
  expect(input.selectionStart).toBe(3);
  expect(visible(host)).toEqual(['Canada']);
});

test('replaces the completed part by further typing in inline mode', async () => {
  const { host, input } = page({ attributes: 'mode="inline"' });

  await userEvent.type(input, 'ca');
  expect(input.value).toBe('Canada');
  await userEvent.keyboard('m');

  expect(input.value).toBe('Cameroon');
  expect(selection(input)).toBe('eroon');
  expect(visible(host)).toEqual(countries);
});

test('keeps the typed case after completion', async () => {
  const { input } = page({ attributes: 'mode="inline"' });

  await userEvent.type(input, 'cam');
  expect(input.value).toBe('Cameroon');
  await userEvent.keyboard('{Backspace}');

  expect(input.value).toBe('cam');
});

test('reports text edited after a choice', async () => {
  const { host, input, after } = page();
  await userEvent.type(input, 'mex');
  await userEvent.click(getOption(host, 'Mexico'));
  const seen = record(input);

  await userEvent.type(input, 'x');
  await userEvent.click(after);

  expect(seen).toEqual(['input Mexicox', 'change Mexicox']);
});

test('completes only at the end of the text', async () => {
  const { input } = page({ attributes: 'mode="inline"' });
  input.value = 'an';
  input.focus();
  input.setSelectionRange(0, 0);

  await userEvent.keyboard('c');

  expect(input.value).toBe('can');
});

test('completes a composition once it ends', () => {
  const { input } = page({ attributes: 'mode="inline"' });
  input.value = 'can';
  input.setSelectionRange(3, 3);

  input.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', isComposing: true }));
  expect(input.value).toBe('can');
  input.dispatchEvent(new CompositionEvent('compositionend'));

  expect(input.value).toBe('Canada');
});

test('leaves an input without a selection uncompleted', async () => {
  const { host, input } = page({ attributes: 'mode="both"', inputAttributes: 'type="email"' });

  await userEvent.type(input, 'can');
  expect(input.value).toBe('can');
  await userEvent.click(getOption(host, 'Canada'));

  expect(input.value).toBe('Canada');
});

test('reports the mode an input without a selection can honor', async () => {
  const { host, input } = page({ attributes: 'mode="both"', inputAttributes: 'type="email"' });
  expect(input.getAttribute('aria-autocomplete')).toBe('list');

  await userEvent.type(input, 'mex');
  expect(input.value).toBe('mex');
  expect(visible(host)).toEqual(['Mexico']);

  host.setAttribute('mode', 'inline');
  expect(input.getAttribute('aria-autocomplete')).toBe('none');

  input.type = 'text';
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve));
  expect(input.getAttribute('aria-autocomplete')).toBe('inline');
});

test('fires one change when focus leaves completed text', async () => {
  const { input, after } = page({ attributes: 'mode="inline"' });
  const seen = record(input);

  await userEvent.type(input, 'can');
  await userEvent.click(after);

  expect(seen.filter((entry) => entry.startsWith('change'))).toEqual(['change Canada']);
});

test('opens on click only with open-on-click', async () => {
  const first = page({ attributes: 'open-on-click' });
  const second = page();

  await userEvent.click(first.input);
  expect(first.host.open).toBe(true);
  expect(visible(first.host)).toEqual(countries);

  await userEvent.click(second.input);
  expect(second.host.open).toBe(false);
  await userEvent.keyboard('c');
  expect(second.host.open).toBe(true);
});

test('keeps free text and native Enter without a highlight', async () => {
  const { host, input, submissions } = page();

  await userEvent.type(input, 'mex');
  expect(highlighted(host)).toBeNull();
  await userEvent.keyboard('{Enter}');

  expect(input.value).toBe('mex');
  expect(submissions).toEqual([[['q', 'mex']]]);
});

test('moves the automatic highlight to the option completed inline', async () => {
  const { host, input, submissions } = page({
    attributes: 'mode="both" auto-highlight submit-on-select',
    entries: ['Cameroon', 'Mexico'],
  });

  await userEvent.type(input, 'me');
  expect(visible(host)).toEqual(['Cameroon', 'Mexico']);
  expect(input.value).toBe('Mexico');
  expect(highlighted(host)).toBe('Mexico');

  await userEvent.keyboard('{Enter}');
  expect(input.value).toBe('Mexico');
  expect(submissions).toEqual([[['q', 'Mexico']]]);
});

test('does not complete inline from an option the author hid', async () => {
  const { host, input } = page({ attributes: 'mode="inline"', entries: ['Canada', 'Cameroon'] });
  getOption(host, 'Canada').hidden = true;

  await userEvent.type(input, 'ca');
  expect(input.value).toBe('Cameroon');
  expect(selection(input)).toBe('meroon');

  getOption(host, 'Cameroon').hidden = true;
  await userEvent.keyboard('{Backspace}m');
  expect(input.value).toBe('cam');
  expect(input.selectionStart).toBe(3);
  expect(input.selectionEnd).toBe(3);
});

test('highlights the first visible option after each text change', async () => {
  const { host, input, after } = page({ attributes: 'auto-highlight' });

  await userEvent.type(input, 'c');
  expect(highlighted(host)).toBe('Canada');
  await userEvent.keyboard('{ArrowDown}');
  expect(highlighted(host)).toBe('Cameroon');
  await userEvent.keyboard('a');
  expect(highlighted(host)).toBe('Canada');

  await userEvent.hover(getOption(host, 'Cameroon'));
  await userEvent.hover(after);
  expect(highlighted(host)).toBe('Cameroon');
});

test('returns the highlight when the pointer leaves with auto-highlight="always"', async () => {
  const { host, input, after } = page({ attributes: 'auto-highlight="always"' });

  await userEvent.type(input, 'c');
  await userEvent.hover(getOption(host, 'Cameroon'));
  expect(highlighted(host)).toBe('Cameroon');
  await userEvent.hover(after);

  expect(highlighted(host)).toBe('Canada');
});

test('highlights suggestions that arrive after the text', async () => {
  const { host, input } = page({ attributes: 'auto-highlight', entries: [] });

  await userEvent.type(input, 'br');
  host.querySelector('[role="listbox"]')!.innerHTML = optionMarkup(['Brazil']);
  await nextTask();

  expect(highlighted(host)).toBe('Brazil');
});

test.each(['Enter', 'click'])('chooses by %s with one input and one change event', async (way) => {
  const { host, input, after, submissions } = page({ attributes: 'auto-highlight' });
  await userEvent.type(input, 'mex');
  const seen = record(input);

  if (way === 'Enter') await userEvent.keyboard('{Enter}');
  else await userEvent.click(getOption(host, 'Mexico'));

  expect(input.value).toBe('Mexico');
  expect(input.selectionStart).toBe(6);
  expect(host.open).toBe(false);
  expect(document.activeElement).toBe(input);
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).not.toBe(input);
  await userEvent.click(after);
  expect(seen).toEqual(['input Mexico', 'change Mexico']);
  expect(submissions).toEqual([]);
});

test.each([
  ['email', '  red@example.org  ', 'red@example.org'],
  ['text', 'Red&#10; Sea', 'Red Sea'],
])('fires one change when the %s input sanitizes the completion', async (type, completion, value) => {
  const { root, host, input, after } = page({
    attributes: 'auto-highlight',
    inputAttributes: `type="${type}"`,
    entries: [],
  });
  host.querySelector('[role="listbox"]')!.innerHTML = `<div role="option" data-value="${completion}">Red</div>`;
  await userEvent.type(input, 'r');
  const seen: string[] = [];
  root.addEventListener('change', (event) => {
    if (event.target === input) seen.push(input.value);
  });

  await userEvent.keyboard('{Enter}');
  // An email input has no selection to read the caret from.
  if (type === 'text') expect(input.selectionStart).toBe(value.length);
  await userEvent.keyboard('{Tab}');
  await userEvent.click(after);

  expect(seen).toEqual([value]);
});

test('submits once after choosing with submit-on-select', async () => {
  const { host, input, submissions } = page({ attributes: 'auto-highlight submit-on-select' });
  await userEvent.type(input, 'mex');
  const seen = record(input);

  await userEvent.keyboard('{Enter}');

  expect(input.value).toBe('Mexico');
  expect(host.open).toBe(false);
  expect(seen).toEqual(['input Mexico', 'change Mexico']);
  expect(submissions).toEqual([[['q', 'Mexico']]]);
});

test('closes only itself on Escape from its clear button inside a dialog', async () => {
  const dialog = mount<HTMLDialogElement>(`<dialog aria-label="Outer">${autocomplete()}</dialog>`);
  const host = dialog.querySelector('ngui-autocomplete') as NguiAutocompleteElement;
  const input = host.querySelector('input')!;
  const clear = host.querySelector<HTMLButtonElement>('[command="--clear"]')!;
  dialog.showModal();

  await userEvent.fill(input, 'Ca');
  input.setSelectionRange(0, 1);
  expect(host.open).toBe(true);
  clear.focus();
  await userEvent.keyboard('{Escape}');

  expect(host.open).toBe(false);
  expect(dialog.open).toBe(true);
  expect(document.activeElement).toBe(clear);
  expect(input.value).toBe('Ca');
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, 1]);

  await userEvent.keyboard('{Escape}');
  await expect.poll(() => dialog.open).toBe(false);
});

test('clears the query', async () => {
  const { host, input, clear } = page();
  await userEvent.type(input, 'mex');
  const seen = record(input);

  await userEvent.click(clear);

  expect(input.value).toBe('');
  expect(document.activeElement).toBe(input);
  expect(host.open).toBe(false);
  expect(seen).toEqual(['input ', 'change ']);

  await userEvent.click(clear);
  expect(seen).toHaveLength(2);
});

test.each(['readonly', 'disabled'])('does not clear a %s input', async (lock) => {
  const { input, clear } = page({ inputAttributes: `value="red" ${lock}` });
  const seen = record(input);

  await userEvent.click(clear);

  expect(input.value).toBe('red');
  expect(seen).toEqual([]);
});

test.each(['readonly', 'disabled'])('stays closed on native opening of a %s input', (lock) => {
  const { host, input } = page({ inputAttributes: lock });
  const surface = host.querySelector<HTMLElement>('[popover]')!;

  surface.showPopover();

  expect(surface.matches(':popover-open')).toBe(false);
  expect(host.open).toBe(false);
  expect(input.getAttribute('aria-expanded')).toBe('false');
});

test('resets natively and closes the popup', async () => {
  const { root, host, input } = page({ inputAttributes: 'value="start"' });
  await userEvent.fill(input, 'mex');
  expect(host.open).toBe(true);

  root.reset();
  await nextTask();

  expect(input.value).toBe('start');
  expect(host.open).toBe(false);
});

function lifecycleInput(): HTMLInputElement {
  const input = document.createElement('input');
  input.setAttribute('aria-label', 'Lifecycle autocomplete');
  return input;
}

registerLifecycleTests<NguiAutocompleteElement, HTMLInputElement>({
  name: 'ngui-autocomplete',
  actionEvent: 'change',
  releasedControlAttributes: ['role', 'aria-expanded', 'aria-autocomplete'],
  createHost() {
    return document.createElement('ngui-autocomplete') as NguiAutocompleteElement;
  },
  createMarkup() {
    const control = lifecycleInput();
    const surface = document.createElement('div');
    surface.popover = 'manual';
    surface.innerHTML = `<div role="listbox">${optionMarkup(['Lifecycle option'])}</div>`;
    return { nodes: [control, surface], control };
  },
  createReplacement: lifecycleInput,
  async activate(control) {
    await userEvent.click(control);
    await userEvent.keyboard('{ArrowDown}{Enter}');
  },
  readState(host) {
    return host.querySelector('input')?.value ?? '';
  },
});

test('ignores an option of a replaced surface before the parts are rebound', async () => {
  const { host, input, surface, submissions } = page({ attributes: 'submit-on-select' });
  await userEvent.click(input);
  await userEvent.type(input, 'm');
  expect(host.open).toBe(true);

  const stale = getOption(surface, 'Mexico');
  const replacement = surface.cloneNode(true) as HTMLElement;
  surface.replaceWith(replacement);
  const events: string[] = [];
  input.addEventListener('input', () => events.push('input'));
  input.addEventListener('change', () => events.push('change'));
  const before = input.value;
  stale.click();

  expect(input.value).toBe(before);
  expect(events).toEqual([]);
  expect(submissions).toEqual([]);
});

test('releases the filter of an option that leaves the list', async () => {
  const { host, input, surface } = page();
  await userEvent.click(input);
  await userEvent.fill(input, 'ca');
  const mexico = getOption(surface, 'Mexico');
  expect(mexico.hasAttribute('hidden')).toBe(true);

  const elsewhere = document.createElement('div');
  document.body.appendChild(elsewhere);
  mounted.push(elsewhere);
  elsewhere.appendChild(mexico);
  await nextTask();

  expect(host.open).toBe(true);
  expect(mexico.hasAttribute('hidden')).toBe(false);
});
