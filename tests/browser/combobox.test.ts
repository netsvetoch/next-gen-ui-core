import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiComboboxElement } from '../../src/index.js';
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

function mount<T extends Element = NguiComboboxElement>(html: string): T {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const root = wrapper.firstElementChild as T;
  document.body.appendChild(root);
  mounted.push(root);
  return root;
}

const countries: Array<[string, string]> = [
  ['ca', 'Canada'],
  ['cm', 'Cameroon'],
  ['mx', 'Mexico'],
];

const optionMarkup = (entries: Array<[string, string]>, selected?: string) =>
  entries
    .map(
      ([value, label]) =>
        `<div role="option" data-value="${value}" ${value === selected ? 'aria-selected="true"' : ''}>${label}</div>`,
    )
    .join('');

let ids = 0;

function combobox({
  attributes = '',
  selected,
  entries = countries,
}: { attributes?: string; selected?: string; entries?: Array<[string, string]> } = {}) {
  const id = `combobox-${++ids}`;
  return `
    <ngui-combobox lang="en" ${attributes}>
      <input id="${id}-input" aria-label="Country" autocomplete="off">
      <button type="button" tabindex="-1" command="toggle-popover" commandfor="${id}-popup">Open</button>
      <button type="button" tabindex="-1" command="--clear" commandfor="${id}-input">Clear</button>
      <div id="${id}-popup" popover="manual">
        <div role="listbox" aria-label="Countries">${optionMarkup(entries, selected)}</div>
        <p data-empty>No matches</p>
      </div>
    </ngui-combobox>
  `;
}

/** A combobox between two text fields. */
function page(options?: Parameters<typeof combobox>[0]) {
  const root = mount<HTMLFormElement>(
    `<form><input aria-label="Before">${combobox(options)}<input aria-label="After"></form>`,
  );
  const host = root.querySelector('ngui-combobox') as NguiComboboxElement;
  return { root, host, ...parts(host), after: root.querySelector<HTMLInputElement>('[aria-label="After"]')! };
}

function parts(host: ParentNode) {
  return {
    input: host.querySelector<HTMLInputElement>('input')!,
    surface: host.querySelector<HTMLElement>('[popover]')!,
    trigger: host.querySelector<HTMLButtonElement>('[command="toggle-popover"]')!,
    clear: host.querySelector<HTMLButtonElement>('[command="--clear"]')!,
    empty: host.querySelector<HTMLElement>('[data-empty]')!,
  };
}

function getOption(host: ParentNode, value: string): HTMLElement {
  const option = host.querySelector<HTMLElement>(`[data-value="${value}"]`);
  if (!option) throw new Error(`Expected an option with the value ${value}.`);
  return option;
}

const visible = (host: ParentNode) =>
  Array.from(host.querySelectorAll('[role="option"]'))
    .filter((option) => !option.closest('[hidden]'))
    .map((option) => option.getAttribute('data-value'));

const highlighted = (host: ParentNode) =>
  host.querySelector('[data-highlighted]')?.getAttribute('data-value') ?? null;

const activeDescendant = (input: Element) =>
  (input as Element & { ariaActiveDescendantElement: Element | null }).ariaActiveDescendantElement;

function countChanges(host: Element): () => number {
  let total = 0;
  host.addEventListener('change', () => {
    total += 1;
  });
  return () => total;
}

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

async function getAxNodes(): Promise<AXNodeLike[]> {
  const session = cdp() as unknown as CDPSessionLike;
  await session.send('Accessibility.enable');
  const tree = (await session.send('Page.getFrameTree')) as {
    frameTree?: { childFrames?: Array<{ frame?: { id?: string; name?: string } }> };
  };
  const frames = tree.frameTree?.childFrames ?? [];
  const frameId = (frames.find(({ frame }) => frame?.name === 'vitest-iframe') ?? frames[0])?.frame?.id;
  const result = (await session.send('Accessibility.getFullAXTree', frameId ? { frameId } : {})) as {
    nodes?: AXNodeLike[];
  };
  return result.nodes ?? [];
}

async function inspectCombobox() {
  const nodes = await getAxNodes();
  const node = nodes.find(
    (candidate) => !candidate.ignored && candidate.role?.value === 'combobox' && candidate.name?.value === 'Country',
  );
  if (!node) throw new Error('The accessibility tree has no combobox named Country.');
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

test('binds a popup added after upgrade', async () => {
  const host = mount('<ngui-combobox><input aria-label="Country"></ngui-combobox>');
  const input = host.querySelector('input')!;
  await userEvent.type(input, 'c');

  host.insertAdjacentHTML(
    'beforeend',
    `<div popover="manual"><div role="listbox">${optionMarkup(countries)}</div></div>`,
  );
  await nextTask();
  await userEvent.fill(input, 'mex');

  expect(host.open).toBe(true);
  expect(visible(host)).toEqual(['mx']);
});

test('refilters when the text of an existing option is edited in place', async () => {
  const { host, input } = page();
  await userEvent.type(input, 'can');
  expect(visible(host)).toEqual(['ca']);
  await userEvent.keyboard('{ArrowDown}');
  expect(highlighted(host)).toBe('ca');
  expect(activeDescendant(input)).toBe(getOption(host, 'ca'));

  // Edits the existing text node, so no node is added or removed.
  getOption(host, 'ca').firstChild!.nodeValue = 'United States';
  await nextTask();

  expect(visible(host)).toEqual([]);
  const active = activeDescendant(input);
  expect(active === null || !active.closest('[hidden]')).toBe(true);
  expect(highlighted(host)).toBeNull();
});

test('exposes a collapsed combobox that controls its listbox', async () => {
  const { host, input } = page();

  const closed = await inspectCombobox();
  expect(closed.property('expanded')?.value).toBe(false);
  expect(closed.property('autocomplete')?.value).toBe('list');
  // Chrome leaves relations to hidden targets out of the tree, so read the reference itself.
  expect((input as Element & { ariaControlsElements: Element[] }).ariaControlsElements).toEqual([
    host.querySelector('[role="listbox"]'),
  ]);
  expect(closed.related('activedescendant')).toBeUndefined();

  input.focus();
  await userEvent.keyboard('{ArrowDown}');
  const open = await inspectCombobox();
  expect(open.property('expanded')?.value).toBe(true);
  expect(open.related('controls')).toEqual(['listbox Countries']);
  expect(open.related('activedescendant')).toEqual(['option Canada']);
  expect(document.activeElement).toBe(input);
  expect(host.querySelectorAll('[role="option"][tabindex]')).toHaveLength(0);
});

test('restores authored ARIA relationships when the input is released', async () => {
  const { host, input } = page();
  const authored = document.createElement('div');
  authored.id = `authored-${++ids}`;
  authored.setAttribute('role', 'listbox');
  host.after(authored);
  input.setAttribute('aria-controls', authored.id);
  input.setAttribute('aria-activedescendant', authored.id);
  await nextTask();
  input.focus();
  await userEvent.keyboard('{ArrowDown}');
  expect(input.getAttribute('aria-controls')).not.toBe(authored.id);

  // Moves the input out, so the host releases it.
  host.after(input);
  await nextTask();

  expect(input.getAttribute('aria-controls')).toBe(authored.id);
  expect(input.getAttribute('aria-activedescendant')).toBe(authored.id);
});

test('keeps authored ARIA relationships across a transfer between hosts', async () => {
  const first = page();
  const second = page();
  const target = document.createElement('div');
  target.id = `authored-${++ids}`;
  first.root.append(target);
  first.input.setAttribute('aria-controls', target.id);
  await nextTask();

  second.host.replaceChild(first.input, second.input);
  await nextTask();
  expect((first.input as HTMLInputElement & { ariaControlsElements: Element[] }).ariaControlsElements).toEqual([
    second.host.querySelector('[role="listbox"]'),
  ]);

  // The former host releasing must not undo the new host's relationship.
  first.host.remove();
  await nextTask();
  expect((first.input as HTMLInputElement & { ariaControlsElements: Element[] }).ariaControlsElements).toEqual([
    second.host.querySelector('[role="listbox"]'),
  ]);

  second.host.after(first.input);
  await nextTask();
  expect(first.input.getAttribute('aria-controls')).toBe(target.id);
});

test('keeps focusable options out of the tab order while bound', async () => {
  const { host, input, after } = page();
  const canada = getOption(host, 'ca');
  const mexico = getOption(host, 'mx');
  canada.tabIndex = 0;
  await nextTask();
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('role', 'option');
  button.dataset.value = 'us';
  button.textContent = 'United States';
  host.querySelector('[role="listbox"]')!.append(button);
  await nextTask();

  expect(canada.getAttribute('tabindex')).toBe('-1');
  expect(button.getAttribute('tabindex')).toBe('-1');
  expect(mexico.hasAttribute('tabindex')).toBe(false);

  input.focus();
  await userEvent.keyboard('{ArrowDown}');
  await userEvent.tab();
  expect(document.activeElement).toBe(after);
  expect(host.open).toBe(false);

  mexico.tabIndex = 0;
  await nextTask();
  expect(mexico.getAttribute('tabindex')).toBe('-1');

  button.remove();
  await nextTask();
  expect(button.hasAttribute('tabindex')).toBe(false);

  host.remove();
  expect(canada.getAttribute('tabindex')).toBe('0');
  expect(mexico.getAttribute('tabindex')).toBe('0');
});

test('keeps an author role on the input', () => {
  const host = mount(
    '<ngui-combobox><input role="searchbox"><div popover="manual" role="listbox"></div></ngui-combobox>',
  );
  expect(host.querySelector('input')!.getAttribute('role')).toBe('searchbox');
});

test('filters by typing and restores the options on close', async () => {
  const { host, input, empty } = page();

  await userEvent.type(input, 'can');
  expect(host.open).toBe(true);
  expect(visible(host)).toEqual(['ca']);
  expect(input.getAttribute('aria-expanded')).toBe('true');
  expect(empty.hidden).toBe(true);

  await userEvent.fill(input, 'ERO');
  expect(visible(host)).toEqual(['cm']);

  await userEvent.keyboard('{Escape}');
  expect(host.querySelectorAll('[hidden]')).toHaveLength(0);
});

test('matches without accents and follows the filter mode', async () => {
  const { host, input } = page({
    entries: [
      ['st', 'São Tomé'],
      ['sm', 'San Marino'],
      ['mx', 'Mexico'],
    ],
  });

  await userEvent.type(input, 'sao');
  expect(visible(host)).toEqual(['st']);
  await userEvent.fill(input, 'tome');
  expect(visible(host)).toEqual(['st']);

  host.setAttribute('filter', 'starts-with');
  expect(visible(host)).toEqual([]);
  await userEvent.fill(input, 'sa');
  expect(visible(host)).toEqual(['st', 'sm']);

  host.setAttribute('filter', 'none');
  await userEvent.fill(input, 'zz');
  expect(visible(host)).toEqual(['st', 'sm', 'mx']);
});

test('filters options that arrive while open and keeps a removed selection', async () => {
  const { host, input, surface } = page({ attributes: 'filter="contains"' });
  const list = surface.querySelector('[role="listbox"]')!;

  await userEvent.type(input, 'br');
  expect(visible(host)).toEqual([]);
  list.insertAdjacentHTML('beforeend', optionMarkup([['br', 'Brazil'], ['cl', 'Chile']]));
  await nextTask();
  expect(visible(host)).toEqual(['br']);
  expect(getOption(host, 'cl').hidden).toBe(true);

  await userEvent.click(getOption(host, 'br'));
  list.replaceChildren();
  await nextTask();
  await userEvent.keyboard('{Tab}');
  expect(host.value).toBe('br');
  expect(input.value).toBe('Brazil');
});

test('shows the empty state and hides empty groups', async () => {
  const host = mount(`
    <ngui-combobox>
      <input aria-label="Country">
      <div popover="manual">
        <div role="listbox">
          <div role="group" aria-label="America">${optionMarkup([['ca', 'Canada']])}</div>
          <div role="group" aria-label="Africa">${optionMarkup([['cm', 'Cameroon']])}</div>
        </div>
        <p data-empty hidden>No matches</p>
      </div>
    </ngui-combobox>
  `);
  const { input, empty } = parts(host);
  const groups = Array.from(host.querySelectorAll<HTMLElement>('[role="group"]'));

  await userEvent.type(input, 'cana');
  expect(groups.map((group) => group.hidden)).toEqual([false, true]);
  expect(empty.hidden).toBe(true);

  await userEvent.fill(input, 'zz');
  expect(groups.map((group) => group.hidden)).toEqual([true, true]);
  expect(visible(host)).toEqual([]);
  expect(empty.hidden).toBe(false);

  await userEvent.keyboard('{Escape}');
  expect(groups.map((group) => group.hidden)).toEqual([false, false]);
  expect(host.querySelectorAll('[role="option"][hidden]')).toHaveLength(0);
  expect(empty.hidden).toBe(true);
});

test('moves the highlight and wraps through the input', async () => {
  const { host, input } = page({ selected: 'cm' });
  input.focus();

  await userEvent.keyboard('{ArrowUp}');
  expect(highlighted(host)).toBe('cm');
  await userEvent.keyboard('{ArrowDown}');
  expect(highlighted(host)).toBe('mx');
  await userEvent.keyboard('{ArrowDown}');
  expect(highlighted(host)).toBeNull();
  expect(activeDescendant(input)).toBeNull();
  await userEvent.keyboard('{ArrowDown}');
  expect(highlighted(host)).toBe('ca');
  expect(activeDescendant(input)).toBe(getOption(host, 'ca'));

  await userEvent.hover(getOption(host, 'mx'));
  expect(highlighted(host)).toBe('mx');
});

test('opens on the first or last option without a selection and scrolls to it', async () => {
  const many = Array.from({ length: 30 }, (_, index): [string, string] => [`v${index}`, `Item ${index}`]);
  const { host, input, surface } = page({ entries: many });
  surface.style.cssText = 'max-height: 80px; overflow: auto';
  input.focus();

  await userEvent.keyboard('{ArrowUp}');
  expect(highlighted(host)).toBe('v29');
  expect(surface.scrollTop).toBeGreaterThan(0);

  await userEvent.keyboard('{Escape}{ArrowDown}');
  expect(highlighted(host)).toBe('v0');
});

test('chooses with the keyboard without submitting', async () => {
  const { root, host, input } = page();
  root.insertAdjacentHTML('beforeend', '<button>Send</button>');
  let submissions = 0;
  root.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions += 1;
  });
  input.focus();

  await userEvent.keyboard('{ArrowDown}');
  expect(highlighted(host)).toBe('ca');
  await userEvent.keyboard('{ArrowDown}');
  expect(highlighted(host)).toBe('cm');
  await userEvent.keyboard('{Enter}');

  expect(host.value).toBe('cm');
  expect(input.value).toBe('Cameroon');
  expect(host.open).toBe(false);
  expect(submissions).toBe(0);

  await userEvent.keyboard('{Enter}');
  expect(submissions).toBe(1);
});

test('keeps the text on Escape and reverts it when focus leaves', async () => {
  const { host, input } = page({ selected: 'ca' });
  expect(input.value).toBe('Canada');
  const changes = countChanges(host);

  await userEvent.fill(input, 'Mex');
  await userEvent.keyboard('{Escape}');
  expect(host.open).toBe(false);
  expect(input.value).toBe('Mex');
  expect(host.value).toBe('ca');

  await userEvent.keyboard('{Tab}');
  expect(input.value).toBe('Canada');
  expect(changes()).toBe(0);
});

test('reverts unmatched text when focus leaves or the popup closes', async () => {
  const { host, input, trigger, after } = page({ selected: 'ca' });

  await userEvent.fill(input, 'Mex');
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(after);
  expect(input.value).toBe('Canada');
  expect(host.value).toBe('ca');
  expect(host.open).toBe(false);

  await userEvent.fill(input, 'Mex');
  await userEvent.click(trigger);
  expect(host.open).toBe(false);
  expect(input.value).toBe('Canada');
});

test.each(['pointer', 'keyboard'])('restores the label when the trigger closes an emptied input by %s', async (way) => {
  const { root, host, input, trigger } = form({ attributes: 'name="country"', selected: 'ca' });
  const changes = countChanges(host);
  await userEvent.click(input);
  input.select();
  await userEvent.keyboard('{Backspace}');
  expect(host.open).toBe(true);

  if (way === 'pointer') {
    await userEvent.click(trigger);
  } else {
    trigger.focus();
    await userEvent.keyboard('{Enter}');
  }

  expect(host.open).toBe(false);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('Canada');
  expect(host.value).toBe('ca');
  expect(submitted(root)).toEqual([['country', 'ca']]);
  expect(changes()).toBe(0);
});

test('skips disabled options and never selects them', async () => {
  const { host, input } = page();
  getOption(host, 'cm').setAttribute('aria-disabled', 'true');
  const changes = countChanges(host);
  input.focus();

  await userEvent.keyboard('{ArrowDown}{ArrowDown}');
  expect(highlighted(host)).toBe('mx');
  await userEvent.click(getOption(host, 'cm'), { force: true });
  await userEvent.hover(getOption(host, 'cm'), { force: true });
  expect(highlighted(host)).not.toBe('cm');
  expect(host.value).toBeNull();
  expect(changes()).toBe(0);
});

test('selects one option by pointer', async () => {
  const { host, input } = page({ selected: 'ca' });
  await userEvent.click(input);
  await userEvent.click(getOption(host, 'mx'));

  expect(host.value).toBe('mx');
  expect(input.value).toBe('Mexico');
  expect(host.open).toBe(false);
  expect(document.activeElement).toBe(input);
  expect(getOption(host, 'mx').getAttribute('aria-selected')).toBe('true');
  expect(getOption(host, 'ca').getAttribute('aria-selected')).toBe('false');
});

test.each(['leaving', 'leaving after an outside press', 'Enter'])('clears on an empty commit by %s', async (way) => {
  const { host, input, after } = page({ selected: 'ca' });
  const changes = countChanges(host);

  await userEvent.fill(input, '');
  expect(host.value).toBe('ca');
  if (way === 'Enter') await userEvent.keyboard('{Enter}');
  else if (way === 'leaving') await userEvent.keyboard('{Tab}');
  else await userEvent.click(after);

  expect(host.value).toBeNull();
  expect(input.value).toBe('');
  expect(changes()).toBe(1);
});

test('sets the value from script without events', () => {
  const { host, input } = page();
  const changes = countChanges(host);

  host.value = 'mx';
  expect(input.value).toBe('Mexico');
  expect(getOption(host, 'mx').getAttribute('aria-selected')).toBe('true');
  host.value = 'missing';
  expect(host.value).toBeNull();
  expect(input.value).toBe('');
  expect(changes()).toBe(0);
});

test('clears with the clear button', async () => {
  const { host, input, clear } = page({ selected: 'ca' });
  const changes = countChanges(host);

  await userEvent.click(clear);

  expect(input.value).toBe('');
  expect(document.activeElement).toBe(input);
  expect(host.value).toBeNull();
  expect(changes()).toBe(1);
});

test('fires one change event for each selection change and none for text', async () => {
  const { host, input, clear, after } = page();
  const seen: Array<[EventTarget | null, unknown, string]> = [];
  after.form!.addEventListener('change', (event) => {
    seen.push([event.target, host.value, input.value]);
  });

  await userEvent.type(input, 'Mex');
  await userEvent.click(getOption(host, 'mx'));
  await userEvent.type(input, 'zz');
  await userEvent.keyboard('{Tab}');
  expect(input.value).toBe('Mexico');
  await userEvent.click(clear);

  expect(seen).toEqual([
    [host, 'mx', 'Mexico'],
    [host, null, ''],
  ]);
});

test('opens from the input and the trigger', async () => {
  const { host, input, trigger } = page();

  await userEvent.click(trigger);
  expect(host.open).toBe(true);
  expect(host.matches(':state(open)')).toBe(true);
  expect(document.activeElement).toBe(input);
  expect(input.getAttribute('aria-expanded')).toBe('true');

  await userEvent.click(trigger);
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);

  trigger.focus();
  await userEvent.keyboard('{Enter}');
  expect(host.open).toBe(true);
  expect(document.activeElement).toBe(input);

  await userEvent.keyboard('{Escape}');
  await userEvent.click(input);
  expect(host.open).toBe(true);
});

test('closes on an outside press', async () => {
  const { host, input, after } = page();
  await userEvent.click(input);

  await userEvent.click(after);

  expect(host.open).toBe(false);
  expect(document.activeElement).toBe(after);
  expect(input.getAttribute('aria-expanded')).toBe('false');
});

test.each([
  ['ngui-dialog', 'show-modal', '<dialog id="outer" aria-label="Outer">', '</dialog>', ':modal'],
  ['ngui-popover', 'toggle-popover', '<div id="outer" popover>', '</div>', ':popover-open'],
])('works inside %s', async (tag, command, open, close, state) => {
  const root = mount<HTMLElement>(`
    <${tag}>
      <button type="button" command="${command}" commandfor="outer">Show</button>
      ${open}${combobox()}${close}
    </${tag}>
  `);
  const outer = root.querySelector('#outer')!;
  const host = root.querySelector('ngui-combobox') as NguiComboboxElement;
  const { input, trigger } = parts(host);
  await userEvent.click(root.querySelector('button')!);

  await userEvent.click(trigger);
  await userEvent.click(getOption(host, 'mx'));
  expect(host.value).toBe('mx');
  expect(outer.matches(state)).toBe(true);

  await userEvent.click(input);
  await userEvent.keyboard('{Escape}');
  expect(host.open).toBe(false);
  expect(outer.matches(state)).toBe(true);

  await userEvent.keyboard('{Escape}');
  expect(outer.matches(state)).toBe(false);
});

test.each([
  ['ngui-dialog', 'show-modal', '<dialog id="outer" aria-label="Outer">', '</dialog>', ':modal'],
  ['ngui-popover', 'toggle-popover', '<div id="outer" popover>', '</div>', ':popover-open'],
])('closes only itself on Escape from its own controls inside %s', async (tag, command, open, close, state) => {
  const root = mount<HTMLElement>(`
    <${tag}>
      <button type="button" command="${command}" commandfor="outer">Show</button>
      ${open}${combobox({ selected: 'ca' })}${close}
    </${tag}>
  `);
  const outer = root.querySelector('#outer')!;
  const host = root.querySelector('ngui-combobox') as NguiComboboxElement;
  const { input, trigger, clear, surface } = parts(host);
  surface.tabIndex = -1;
  await userEvent.click(root.querySelector('button')!);

  for (const control of [trigger, clear, surface]) {
    await userEvent.fill(input, 'Ca');
    input.setSelectionRange(0, 1);
    expect(host.open).toBe(true);
    control.focus();

    await userEvent.keyboard('{Escape}');

    expect(host.open).toBe(false);
    expect(outer.matches(state)).toBe(true);
    // Focus can't stay in the closed popup.
    expect(document.activeElement).toBe(control === surface ? input : control);
    expect(input.value).toBe('Ca');
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 1]);
    expect(host.value).toBe('ca');
  }

  trigger.focus();
  await userEvent.keyboard('{Escape}');
  expect(outer.matches(state)).toBe(false);
});

test('stays open while its scrollbar is dragged', async () => {
  const many = Array.from({ length: 60 }, (_, index): [string, string] => [`v${index}`, `Item ${index}`]);
  const { host, input, surface } = page({ entries: many });
  surface.style.cssText = 'inset: 0 auto auto 0; margin: 0; width: 200px; height: 150px; overflow-y: scroll';
  await userEvent.click(input);
  const scrollbar = surface.offsetWidth - surface.clientWidth - 2 * surface.clientLeft;
  // Headless Chrome hides scrollbars, so there the drag runs along the popup's edge.
  // Run with `--browser.headless=false` to drag the real scrollbar.
  const x = surface.offsetWidth - surface.clientLeft - Math.max(scrollbar / 2, 1);

  await userEvent.dragAndDrop(surface, surface, {
    sourcePosition: { x, y: 30 },
    targetPosition: { x, y: 120 },
  });

  if (scrollbar > 0) expect(surface.scrollTop).toBeGreaterThan(0);
  expect(host.open).toBe(true);
  expect(document.activeElement).toBe(input);
});

test('releases its attributes on disconnect and keeps the selection', async () => {
  const { host, input } = page({ selected: 'ca' });
  await userEvent.click(input);
  host.value = 'mx';

  host.remove();
  for (const name of ['role', 'aria-expanded', 'aria-autocomplete']) {
    expect(input.hasAttribute(name), name).toBe(false);
  }
  expect(getOption(host, 'ca').getAttribute('aria-selected')).toBe('true');
  expect(getOption(host, 'mx').hasAttribute('aria-selected')).toBe(false);
  expect(host.value).toBe('mx');

  document.body.append(host);
  mounted.push(host);
  expect(input.getAttribute('role')).toBe('combobox');
  expect(getOption(host, 'mx').getAttribute('aria-selected')).toBe('true');
});

const submitted = (form: HTMLFormElement) => Array.from(new FormData(form));

/** A form holding a named combobox and its submit and reset buttons. */
function form(options?: Parameters<typeof combobox>[0]) {
  const root = mount<HTMLFormElement>(
    `<form><fieldset>${combobox(options)}</fieldset><button>Send</button><button type="reset">Reset</button></form>`,
  );
  const host = root.querySelector('ngui-combobox') as NguiComboboxElement;
  const [send, reset] = Array.from(root.querySelectorAll<HTMLButtonElement>(':scope > button'));
  let submissions = 0;
  root.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions += 1;
  });
  return {
    root,
    host,
    ...parts(host),
    send: send!,
    reset: reset!,
    fieldset: root.querySelector('fieldset')!,
    submissions: () => submissions,
  };
}

test('submits the selected value under the host name', async () => {
  const { root, host, input } = form({ attributes: 'name="country"', selected: 'ca' });
  expect(submitted(root)).toEqual([['country', 'ca']]);

  await userEvent.click(input);
  await userEvent.click(getOption(host, 'mx'));
  expect(submitted(root)).toEqual([['country', 'mx']]);

  host.setAttribute('name', 'place');
  expect(submitted(root)).toEqual([['place', 'mx']]);
  host.value = null;
  expect(submitted(root)).toEqual([]);
});

test('submits one entry for each of several values', () => {
  const { root, host, input } = form({ attributes: 'name="countries" multiple' });
  const changes = countChanges(host);

  host.value = ['ca', 'mx', 'ca', 'missing'];
  expect(host.value).toEqual(['ca', 'mx']);
  expect(input.value).toBe('');
  expect(submitted(root)).toEqual([
    ['countries', 'ca'],
    ['countries', 'mx'],
  ]);
  expect(changes()).toBe(0);

  host.removeAttribute('name');
  expect(submitted(root)).toEqual([]);
  host.setAttribute('name', 'countries');
  host.removeAttribute('multiple');
  expect(host.value).toBe('ca');
  expect(input.value).toBe('Canada');
  expect(submitted(root)).toEqual([['countries', 'ca']]);
});

test('requires a selection with the browser message', async () => {
  // Test-only hook: the host keeps its ElementInternals private, so capture them on creation.
  const captured = new Map<Element, ElementInternals>();
  const original = HTMLElement.prototype.attachInternals;
  HTMLElement.prototype.attachInternals = function (this: HTMLElement) {
    const internals = original.call(this);
    captured.set(this, internals);
    return internals;
  };
  let created: ReturnType<typeof form>;
  try {
    created = form({ attributes: 'name="country" required' });
  } finally {
    HTMLElement.prototype.attachInternals = original;
  }
  const { host, input, send, submissions } = created;
  const select = document.createElement('select');
  select.required = true;
  let message = '';
  host.addEventListener('invalid', () => {
    message = captured.get(host)?.validationMessage ?? '';
  });
  expect(host.matches(':invalid')).toBe(true);
  expect(host.matches(':state(user-invalid)')).toBe(false);
  expect(input.hasAttribute('aria-invalid')).toBe(false);

  await userEvent.click(send);

  expect(submissions()).toBe(0);
  expect(select.validationMessage).not.toBe('');
  expect(message).toBe(select.validationMessage);
  expect(document.activeElement).toBe(input);
  expect(host.matches(':state(user-invalid)')).toBe(true);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect((await inspectCombobox()).property('invalid')?.value).toBe('true');

  host.value = 'ca';
  expect(host.matches(':valid')).toBe(true);
  expect(host.matches(':state(user-invalid)')).toBe(false);
  expect(input.hasAttribute('aria-invalid')).toBe(false);
  await userEvent.click(send);
  expect(submissions()).toBe(1);
});

test('marks a required combobox the user has cleared', async () => {
  const { host, input, clear } = form({ attributes: 'required', selected: 'ca' });
  expect(host.matches(':valid')).toBe(true);

  await userEvent.click(clear);
  expect(host.matches(':state(user-invalid)')).toBe(true);
  expect(input.getAttribute('aria-invalid')).toBe('true');

  host.removeAttribute('required');
  expect(host.matches(':valid')).toBe(true);
  expect(input.hasAttribute('aria-invalid')).toBe(false);
});

test.each(['reset button', 'reset()'])('restores the authored selection on %s', async (way) => {
  const { root, host, input, reset, clear } = form({ attributes: 'name="country" required', selected: 'ca' });
  await userEvent.click(clear);
  await userEvent.type(input, 'Mex');
  const changes = countChanges(host);

  if (way === 'reset()') root.reset();
  else await userEvent.click(reset);
  await nextTask();

  expect(host.open).toBe(false);
  expect(host.value).toBe('ca');
  expect(input.value).toBe('Canada');
  expect(submitted(root)).toEqual([['country', 'ca']]);
  expect(getOption(host, 'ca').getAttribute('aria-selected')).toBe('true');
  expect(host.matches(':state(user-invalid)')).toBe(false);
  expect(input.hasAttribute('aria-invalid')).toBe(false);
  expect(changes()).toBe(0);
});

test.each(['fieldset', 'attribute'])('follows disabling by %s', async (way) => {
  const { root, host, input, trigger, clear, fieldset } = form({ attributes: 'name="country"', selected: 'ca' });
  await userEvent.click(input);
  const disable = (disabled: boolean) => {
    if (way === 'fieldset') fieldset.disabled = disabled;
    else host.toggleAttribute('disabled', disabled);
  };

  disable(true);
  expect(host.open).toBe(false);
  for (const control of [input, trigger, clear]) expect(control.matches(':disabled')).toBe(true);
  expect(submitted(root)).toEqual([]);

  host.insertAdjacentHTML('beforeend', '<button type="button">Chip</button>');
  await nextTask();
  const added = host.querySelector<HTMLButtonElement>(':scope > button:last-child')!;
  expect(added.disabled).toBe(true);

  disable(false);
  for (const control of [input, trigger, clear, added]) expect(control.hasAttribute('disabled')).toBe(false);
  expect(submitted(root)).toEqual([['country', 'ca']]);
});

test('keeps an author disabled button disabled after enabling', () => {
  const { trigger, fieldset } = form();
  trigger.disabled = true;
  fieldset.disabled = true;
  fieldset.disabled = false;
  expect(trigger.disabled).toBe(true);
});

test('starts disabled inside a disabled fieldset', () => {
  const root = mount<HTMLElement>(`<fieldset disabled>${combobox()}</fieldset>`);
  const { input, trigger } = parts(root);
  expect(input.disabled).toBe(true);
  expect(trigger.disabled).toBe(true);
});

test('cannot be changed while read-only', async () => {
  const { host, input, trigger, clear } = form({ attributes: 'readonly required', selected: 'ca' });
  const changes = countChanges(host);
  expect(input.readOnly).toBe(true);

  input.focus();
  await userEvent.keyboard('{ArrowDown}{Backspace}');
  await userEvent.click(trigger);
  await userEvent.click(input);
  expect(document.activeElement).toBe(input);
  await userEvent.click(clear);

  expect(host.open).toBe(false);
  expect(host.value).toBe('ca');
  expect(input.value).toBe('Canada');
  expect(changes()).toBe(0);

  host.removeAttribute('readonly');
  expect(input.hasAttribute('readonly')).toBe(false);
  await userEvent.click(input);
  expect(host.open).toBe(true);
  host.setAttribute('readonly', '');
  expect(host.open).toBe(false);
});

test.each(['readonly', 'disabled'])('stays closed on native opening while %s', async (lock) => {
  const { host, input } = form({ attributes: lock, selected: 'ca' });
  const surface = host.querySelector<HTMLElement>('[popover]')!;
  surface.id ||= 'locked-surface';
  // Outside the host, so disabling the host leaves the button usable.
  const opener = mount<HTMLButtonElement>(`<button type="button" popovertarget="${surface.id}">Open</button>`);

  await userEvent.click(opener);
  surface.showPopover();
  await nextTask();

  expect(surface.matches(':popover-open')).toBe(false);
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  expect(input.getAttribute('aria-expanded')).toBe('false');

  host.removeAttribute(lock);
  surface.showPopover();
  await expect.poll(() => host.matches(':state(open)')).toBe(true);
});

test('restores the value after history traversal', async () => {
  const page = (body: string) =>
    URL.createObjectURL(new Blob([`<!doctype html>${body}`], { type: 'text/html' }));
  const library = new URL('../../src/index.js', import.meta.url).href;
  const formPage = page(`
    <form>${combobox({ attributes: 'name="country"', selected: 'ca' })}</form>
    <script type="module">
      import { defineAll } from '${library}';
      defineAll();
    </script>
  `);
  const otherPage = page('<p>elsewhere</p>');
  const popup = window.open(formPage)!;
  const find = <T extends Element>(selector: string) =>
    popup.document.readyState === 'complete' ? popup.document.querySelector<T>(selector) : null;
  const restored = () => find<NguiComboboxElement>('ngui-combobox:defined');
  // A navigation started during load replaces the history entry.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  try {
    await expect.poll(restored).toBeTruthy();
    await settle();
    restored()!.value = 'mx';
    popup.location.assign(otherPage);
    await expect.poll(() => find('p')).toBeTruthy();
    await settle();
    popup.history.back();

    await expect.poll(() => restored()?.value).toBe('mx');
    expect(restored()!.querySelector('input')!.value).toBe('Mexico');
  } finally {
    popup.close();
    URL.revokeObjectURL(formPage);
    URL.revokeObjectURL(otherPage);
  }
});

/** A multiple combobox whose chips the author renders from `value`. */
function chips(attributes = '') {
  const result = page({ attributes: `multiple ${attributes}` });
  const { host, input } = result;
  host.insertAdjacentHTML('afterbegin', '<ul></ul>');
  const list = host.querySelector('ul')!;
  const render = () => {
    list.innerHTML = (host.value as string[])
      .map(
        (value) =>
          `<li><button type="button" command="--deselect" commandfor="${input.id}" value="${value}">Remove ${value}</button></li>`,
      )
      .join('');
  };
  host.addEventListener('change', render);
  const chip = (value: string) => list.querySelector<HTMLButtonElement>(`[value="${value}"]`)!;
  return { ...result, render, chip };
}

test('builds and trims a multiple selection', async () => {
  const { host, input } = page({ attributes: 'multiple' });
  const seen: Array<[unknown, string, boolean]> = [];
  host.addEventListener('change', () => seen.push([host.value, input.value, host.open]));

  await userEvent.type(input, 'can');
  await userEvent.click(getOption(host, 'ca'));
  expect(visible(host)).toEqual(['ca', 'cm', 'mx']);
  expect(document.activeElement).toBe(input);
  await userEvent.type(input, 'mex');
  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(highlighted(host)).toBe('mx');
  await userEvent.keyboard('{Backspace}');

  expect(seen).toEqual([
    [['ca'], '', true],
    [['ca', 'mx'], '', true],
    [['ca'], '', true],
  ]);
  expect(getOption(host, 'ca').getAttribute('aria-selected')).toBe('true');
  expect(getOption(host, 'mx').getAttribute('aria-selected')).toBe('false');
});

test('toggles options and keeps selection order', async () => {
  const { host, input } = page({ attributes: 'multiple' });
  const changes = countChanges(host);
  await userEvent.click(input);

  await userEvent.click(getOption(host, 'mx'));
  await userEvent.click(getOption(host, 'ca'));
  expect(host.value).toEqual(['mx', 'ca']);
  await userEvent.click(getOption(host, 'mx'));

  expect(host.value).toEqual(['ca']);
  expect(getOption(host, 'mx').getAttribute('aria-selected')).toBe('false');
  expect(host.open).toBe(true);
  expect(changes()).toBe(3);
});

test('removes with Backspace only from an empty input', async () => {
  const { host, input } = page({ attributes: 'multiple' });
  host.value = ['ca', 'mx'];
  const changes = countChanges(host);

  await userEvent.type(input, 'c');
  await userEvent.keyboard('{Backspace}');
  expect(host.value).toEqual(['ca', 'mx']);
  await userEvent.keyboard('{Escape}{Backspace}');
  expect(host.value).toEqual(['ca']);
  expect(host.open).toBe(false);
  await userEvent.keyboard('{Backspace}{Backspace}');

  expect(host.value).toEqual([]);
  expect(changes()).toBe(2);
});

test('discards the filter text of a multiple combobox when focus leaves', async () => {
  const { host, input } = page({ attributes: 'multiple' });
  host.value = ['ca'];
  const changes = countChanges(host);

  await userEvent.type(input, 'Mex');
  await userEvent.keyboard('{Tab}');

  expect(input.value).toBe('');
  expect(host.value).toEqual(['ca']);
  expect(changes()).toBe(0);
});

test.each(['pointer', 'keyboard'])('removes a chip by %s', async (way) => {
  const { host, input, render, chip } = chips();
  host.value = ['ca', 'mx'];
  render();
  await userEvent.type(input, 'ca');
  const changes = countChanges(host);

  if (way === 'pointer') {
    await userEvent.click(chip('ca'));
  } else {
    chip('ca').focus();
    await userEvent.keyboard('{Enter}');
  }

  expect(host.value).toEqual(['mx']);
  expect(changes()).toBe(1);
  expect(chip('ca')).toBeNull();
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('ca');
  expect(getOption(host, 'ca').getAttribute('aria-selected')).toBe('false');
});

test('keeps chips while read-only', async () => {
  const { host, input, render, chip } = chips('readonly');
  host.value = ['ca'];
  render();
  const changes = countChanges(host);

  await userEvent.click(chip('ca'));
  input.focus();
  await userEvent.keyboard('{Backspace}');

  expect(host.value).toEqual(['ca']);
  expect(changes()).toBe(0);
});

test('ignores --deselect without multiple', async () => {
  const { host, input } = page({ selected: 'ca' });
  host.insertAdjacentHTML(
    'beforeend',
    `<button type="button" command="--deselect" commandfor="${input.id}" value="ca">Remove</button>`,
  );
  const changes = countChanges(host);

  await userEvent.click(host.querySelector('[command="--deselect"]')!);

  expect(host.value).toBe('ca');
  expect(changes()).toBe(0);
});
function lifecycleInput(): HTMLInputElement {
  const input = document.createElement('input');
  input.setAttribute('aria-label', 'Lifecycle combobox');
  return input;
}

registerLifecycleTests<NguiComboboxElement, HTMLInputElement>({
  name: 'ngui-combobox',
  actionEvent: 'change',
  releasedControlAttributes: ['role', 'aria-expanded', 'aria-autocomplete'],
  createHost() {
    return document.createElement('ngui-combobox') as NguiComboboxElement;
  },
  createMarkup() {
    const control = lifecycleInput();
    const surface = document.createElement('div');
    surface.popover = 'manual';
    surface.innerHTML = `<div role="listbox">${optionMarkup([['first', 'Lifecycle option']])}</div>`;
    return { nodes: [control, surface], control };
  },
  createReplacement: lifecycleInput,
  async activate(control) {
    await userEvent.click(control);
    await userEvent.keyboard('{ArrowDown}{Enter}');
  },
  readState(host) {
    return host.value;
  },
});

test('never selects a disabled option from markup, script or a form reset', async () => {
  const root = mount<HTMLFormElement>(`<form>${combobox({ attributes: 'name="country" required' })}</form>`);
  root.innerHTML = root.innerHTML.replace(
    'data-value="cm"',
    'data-value="cm" aria-selected="true" aria-disabled="true"',
  );
  const host = root.querySelector('ngui-combobox') as NguiComboboxElement;
  const expectEmpty = () => {
    expect(host.value).toBeNull();
    expect(parts(host).input.value).toBe('');
    expect(getOption(host, 'cm').getAttribute('aria-selected')).toBe('false');
    expect(host.matches(':invalid')).toBe(true);
    expect(new FormData(root).has('country')).toBe(false);
  };
  expectEmpty();

  host.value = 'cm';
  expectEmpty();

  root.reset();
  expectEmpty();
});

test('selects and labels only the first enabled option of those sharing a value', async () => {
  const host = mount(combobox());
  host.querySelector('[role="listbox"]')!.innerHTML = `
    <div role="option" data-value="ca" aria-disabled="true">Disabled</div>
    <div role="option" data-value="ca">Canada</div>
  `;
  await new Promise<void>((resolve) => queueMicrotask(resolve));

  host.value = 'ca';
  expect(parts(host).input.value).toBe('Canada');
  expect(
    Array.from(host.querySelectorAll('[aria-selected="true"]'), (option) => option.textContent),
  ).toEqual(['Canada']);
});

test('ignores an option of a replaced surface before the parts are rebound', async () => {
  const { root, host, input, surface } = form({ attributes: 'name="country"', selected: 'ca' });
  await userEvent.click(input);
  expect(host.open).toBe(true);

  const stale = getOption(surface, 'mx');
  const replacement = surface.cloneNode(true) as HTMLElement;
  surface.replaceWith(replacement);
  // The mutation observer has not run yet.
  stale.click();

  expect(submitted(root)).toEqual([['country', 'ca']]);
  expect(host.value).toBe('ca');

  await nextTask();
  stale.click();
  expect(submitted(root)).toEqual([['country', 'ca']]);
});

test('ignores Enter on a replaced input before the parts are rebound', async () => {
  const { root, host, input } = form({ attributes: 'name="country"', selected: 'ca' });
  await userEvent.click(input);
  await userEvent.keyboard('{ArrowDown}');
  const replacement = input.cloneNode(true) as HTMLInputElement;
  input.replaceWith(replacement);
  input.value = '';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));

  expect(host.value).toBe('ca');
  expect(submitted(root)).toEqual([['country', 'ca']]);
});

test('releases the filter of an option that leaves the list', async () => {
  const { host, input, surface } = page();
  await userEvent.click(input);
  await userEvent.fill(input, 'ca');
  const mexico = getOption(surface, 'mx');
  expect(mexico.hasAttribute('hidden')).toBe(true);

  const elsewhere = document.createElement('div');
  document.body.appendChild(elsewhere);
  mounted.push(elsewhere);
  elsewhere.appendChild(mexico);
  await nextTask();

  expect(host.open).toBe(true);
  expect(mexico.hasAttribute('hidden')).toBe(false);
});
