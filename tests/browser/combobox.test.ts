import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiComboboxElement } from '../../src/index.js';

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
