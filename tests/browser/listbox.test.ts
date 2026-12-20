import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiListboxElement } from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

type AXNodeLike = {
  nodeId: string;
  parentId?: string;
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  properties?: Array<{ name: string; value?: { value?: unknown } }>;
};
type CDPSessionLike = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

const mounted: Element[] = [];

function mount<T extends Element = NguiListboxElement>(html: string): T {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const root = wrapper.firstElementChild as T;
  document.body.appendChild(root);
  mounted.push(root);
  return root;
}

const fruits = (attributes = '', selected: string[] = []) => `
  <ngui-listbox aria-label="Fruits" ${attributes}>
    ${['Apple', 'Banana', 'Blueberry', 'Cherry']
      .map((name) => {
        const value = name.toLowerCase();
        const state = selected.includes(value) ? 'aria-selected="true"' : '';
        return `<div role="option" data-value="${value}" ${state}>${name}</div>`;
      })
      .join('')}
  </ngui-listbox>
`;

function getOption(host: ParentNode, value: string): HTMLElement {
  const option = host.querySelector<HTMLElement>(`[data-value="${value}"]`);
  if (!option) throw new Error(`Expected an option with the value ${value}.`);
  return option;
}

const selectedValues = (host: ParentNode) =>
  Array.from(host.querySelectorAll('[role="option"][aria-selected="true"]'), (option) =>
    option.getAttribute('data-value'),
  );

const focused = () => document.activeElement?.getAttribute('data-value');

function countChanges(host: Element): () => number {
  let total = 0;
  host.addEventListener('change', () => {
    total += 1;
  });
  return () => total;
}

const nextMicrotask = () => new Promise<void>((resolve) => queueMicrotask(resolve));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

const axProperty = (node: AXNodeLike, name: string) =>
  node.properties?.find((property) => property.name === name)?.value?.value;

/** The named listbox node and the option and group nodes below it. */
async function inspectListbox(name: string) {
  const nodes = await getAxNodes();
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const listbox = nodes.find(
    (node) => !node.ignored && node.role?.value === 'listbox' && node.name?.value === name,
  );
  if (!listbox) throw new Error(`The accessibility tree has no listbox named ${name}.`);
  const ancestors = (node: AXNodeLike) => {
    const chain: AXNodeLike[] = [];
    for (let parent = byId.get(node.parentId ?? ''); parent; parent = byId.get(parent.parentId ?? '')) {
      chain.push(parent);
    }
    return chain;
  };
  const options = nodes
    .filter((node) => !node.ignored && node.role?.value === 'option' && ancestors(node).includes(listbox))
    .map((node) => ({
      name: node.name?.value,
      selected: axProperty(node, 'selected'),
      group: ancestors(node).find((parent) => !parent.ignored && parent.role?.value === 'group')?.name
        ?.value,
    }));
  return { listbox, options };
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('exposes a named listbox with its grouped options', async () => {
  const host = mount(`
    <ngui-listbox aria-label="Fruits">
      <div role="option" data-value="apple">Apple</div>
      <div role="group" aria-label="Citrus">
        <div role="option" data-value="lemon">Lemon</div>
        <div role="option" data-value="lime">Lime</div>
      </div>
    </ngui-listbox>
  `);

  const { listbox, options } = await inspectListbox('Fruits');
  expect(options.map(({ name, group }) => [name, group])).toEqual([
    ['Apple', undefined],
    ['Lemon', 'Citrus'],
    ['Lime', 'Citrus'],
  ]);
  expect(axProperty(listbox, 'multiselectable') ?? false).toBe(false);
  expect(axProperty(listbox, 'orientation')).toBe('vertical');
  expect(host.hasAttribute('role')).toBe(false);
  expect(Array.from(host.attributes, ({ name }) => name).filter((name) => name.startsWith('aria-'))).toEqual(
    ['aria-label'],
  );

  host.setAttribute('multiple', '');
  host.setAttribute('orientation', 'horizontal');
  const updated = (await inspectListbox('Fruits')).listbox;
  expect(axProperty(updated, 'multiselectable')).toBe(true);
  expect(axProperty(updated, 'orientation')).toBe('horizontal');
});

test('takes the initial selection from the markup', async () => {
  const host = mount(fruits('', ['banana']));

  expect(host.value).toBe('banana');
  expect(selectedValues(host)).toEqual(['banana']);
  const { options } = await inspectListbox('Fruits');
  expect(options.map(({ selected }) => selected)).toEqual([false, true, false, false]);

  const single = mount(fruits('', ['banana', 'cherry']));
  expect(single.value).toBe('banana');
  expect(selectedValues(single)).toEqual(['banana']);

  const multiple = mount(fruits('multiple', ['cherry', 'apple']));
  expect(multiple.value).toEqual(['apple', 'cherry']);
  multiple.removeAttribute('multiple');
  expect(multiple.value).toBe('apple');
  expect(selectedValues(multiple)).toEqual(['apple']);
});

test('sets the value from script without events', () => {
  const host = mount(fruits('multiple'));
  const changes = countChanges(host);

  host.value = ['cherry', 'banana', 'missing'];
  expect(selectedValues(host)).toEqual(['banana', 'cherry']);
  expect(host.value).toEqual(['banana', 'cherry']);

  host.removeAttribute('multiple');
  host.value = ['cherry', 'apple'];
  expect(host.value).toBe('apple');
  expect(selectedValues(host)).toEqual(['apple']);

  host.value = null;
  expect(host.value).toBeNull();
  expect(selectedValues(host)).toEqual([]);
  expect(changes()).toBe(0);
});

test('replays a value assigned before upgrade', () => {
  const template = document.createElement('template');
  template.innerHTML = fruits('', ['apple']);
  const host = template.content.querySelector('ngui-listbox') as NguiListboxElement;
  host.value = 'cherry';
  document.body.append(host);
  mounted.push(host);

  expect(host.value).toBe('cherry');
  expect(selectedValues(host)).toEqual(['cherry']);
});

test('is one tab stop that arrows, Home and End move through', async () => {
  const wrapper = mount<HTMLDivElement>(`
    <div><button type="button">Before</button>${fruits()}<button type="button">After</button></div>
  `);
  const host = wrapper.querySelector('ngui-listbox') as NguiListboxElement;
  const [before, after] = wrapper.querySelectorAll('button');
  const changes = countChanges(host);

  before!.focus();
  await userEvent.keyboard('{Tab}');
  expect(focused()).toBe('apple');
  await userEvent.keyboard('{ArrowDown}{ArrowDown}');
  expect(focused()).toBe('blueberry');
  await userEvent.keyboard('{End}');
  expect(focused()).toBe('cherry');
  await userEvent.keyboard('{ArrowDown}');
  expect(focused()).toBe('cherry');
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(after);
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(focused()).toBe('cherry');
  await userEvent.keyboard('{Home}');
  expect(focused()).toBe('apple');
  expect(selectedValues(host)).toEqual([]);
  expect(changes()).toBe(0);
});

test('loops and follows the horizontal axis', async () => {
  const host = mount(fruits('loop'));
  getOption(host, 'cherry').focus();
  await userEvent.keyboard('{ArrowDown}');
  expect(focused()).toBe('apple');

  host.setAttribute('orientation', 'horizontal');
  expect(host.getAttribute('focusgroup')).toBe('listbox inline wrap');
  await userEvent.keyboard('{ArrowDown}');
  expect(focused()).toBe('apple');
  await userEvent.keyboard('{ArrowLeft}');
  expect(focused()).toBe('cherry');
  await userEvent.keyboard('{ArrowRight}');
  expect(focused()).toBe('apple');
});

test('keeps options that are disabled focusable but never selects them', async () => {
  const host = mount(fruits());
  const banana = getOption(host, 'banana');
  banana.setAttribute('aria-disabled', 'true');
  const changes = countChanges(host);

  getOption(host, 'apple').focus();
  await userEvent.keyboard('{ArrowDown}');
  expect(focused()).toBe('banana');
  await userEvent.keyboard(' {Enter}');
  await userEvent.click(banana, { force: true });
  expect(host.value).toBeNull();
  expect(changes()).toBe(0);
});

test('moves focus by typeahead without changing the selection', async () => {
  const host = mount(fruits());
  getOption(host, 'apple').focus();

  await userEvent.keyboard('bl');
  expect(focused()).toBe('blueberry');
  expect(host.value).toBeNull();

  await pause(600);
  await userEvent.keyboard('b');
  expect(focused()).toBe('banana');
  await userEvent.keyboard('b');
  expect(focused()).toBe('blueberry');
  await pause(600);
  await userEvent.keyboard('C');
  expect(focused()).toBe('cherry');
  expect(host.value).toBeNull();
});

test('extends a typeahead with Space', async () => {
  const host = mount(`
    <ngui-listbox aria-label="Cities">
      <div role="option" data-value="newark">Newark</div>
      <div role="option" data-value="delhi">New Delhi</div>
      <div role="option" data-value="york">New York</div>
    </ngui-listbox>
  `);
  getOption(host, 'newark').focus();

  await userEvent.keyboard('new y');
  expect(focused()).toBe('york');
  expect(host.value).toBeNull();

  await pause(600);
  await userEvent.keyboard(' ');
  expect(host.value).toBe('york');
});

test('selects one option by click, Space or Enter', async () => {
  const host = mount(fruits('', ['apple']));
  const changes = countChanges(host);
  let settled: unknown;
  host.addEventListener('change', () => {
    settled = [host.value, selectedValues(host)];
  });

  getOption(host, 'apple').focus();
  await userEvent.keyboard('{ArrowDown} ');
  expect(selectedValues(host)).toEqual(['banana']);
  expect(settled).toEqual(['banana', ['banana']]);

  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(host.value).toBe('blueberry');
  await userEvent.click(getOption(host, 'cherry'));
  expect(host.value).toBe('cherry');
  await userEvent.click(getOption(host, 'cherry'));
  await userEvent.keyboard(' ');
  expect(changes()).toBe(3);
});

test('toggles options with multiple', async () => {
  const host = mount(fruits('multiple', ['apple']));
  const changes = countChanges(host);

  await userEvent.click(getOption(host, 'cherry'));
  expect(host.value).toEqual(['apple', 'cherry']);
  await userEvent.keyboard(' ');
  expect(host.value).toEqual(['apple']);
  await userEvent.keyboard('{Enter}');
  expect(host.value).toEqual(['apple', 'cherry']);
  expect(changes()).toBe(3);
});

test('replaces the selection with opt-in unless a modifier is held', async () => {
  const host = mount(fruits('multiple="opt-in"', ['apple']));
  const changes = countChanges(host);

  await userEvent.click(getOption(host, 'cherry'), { modifiers: ['Control'] });
  expect(host.value).toEqual(['apple', 'cherry']);
  await userEvent.click(getOption(host, 'banana'));
  expect(host.value).toEqual(['banana']);

  await userEvent.click(getOption(host, 'cherry'), { modifiers: ['Meta'] });
  expect(host.value).toEqual(['banana', 'cherry']);
  await userEvent.keyboard('{Control>} {/Control}');
  expect(host.value).toEqual(['banana']);
  await userEvent.keyboard('{Enter}');
  expect(host.value).toEqual(['cherry']);
  expect(changes()).toBe(5);
});

test.each(['multiple', 'multiple="opt-in"'])('selects a range with %s', async (attribute) => {
  const host = mount(fruits(attribute));
  const changes = countChanges(host);

  await userEvent.click(getOption(host, 'banana'));
  await userEvent.keyboard('{Shift>}{ArrowDown}{ArrowDown}{ArrowUp}{/Shift}');
  expect(focused()).toBe('blueberry');
  expect(host.value).toEqual(['banana', 'blueberry']);
  expect(changes()).toBe(4);

  // The anchor stays where the last selection without Shift was made.
  await userEvent.click(getOption(host, 'apple'), { modifiers: ['Shift'] });
  expect(host.value).toEqual(['apple', 'banana']);
  await userEvent.click(getOption(host, 'cherry'), { modifiers: ['Shift'] });
  expect(host.value).toEqual(['banana', 'blueberry', 'cherry']);
  expect(changes()).toBe(6);
});

test.each(['multiple', 'multiple="opt-in"'])(
  'selects a range up to a disabled option with %s',
  async (attribute) => {
    const host = mount(fruits(attribute));
    const cherry = getOption(host, 'cherry');
    cherry.setAttribute('aria-disabled', 'true');
    const changes = countChanges(host);

    // Without an anchor there is no range, and a disabled option doesn't become one.
    await userEvent.click(cherry, { force: true, modifiers: ['Shift'] });
    expect(host.value).toEqual([]);
    expect(changes()).toBe(0);

    await userEvent.click(getOption(host, 'banana'));
    await userEvent.click(cherry, { force: true, modifiers: ['Shift'] });
    expect(host.value).toEqual(['banana', 'blueberry']);
    expect(changes()).toBe(2);
  },
);

test('fires one change event for each action that changes the selection', async () => {
  const host = mount(fruits('multiple'));
  getOption(host, 'cherry').setAttribute('aria-disabled', 'true');
  const changes = countChanges(host);
  host.value = 'apple';
  getOption(host, 'apple').focus();

  await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
  expect(changes()).toBe(1);
  await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
  expect(changes()).toBe(2);
  await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
  expect(focused()).toBe('cherry');
  expect(changes()).toBe(2);
  expect(host.value).toEqual(['apple', 'banana', 'blueberry']);

  const single = mount(fruits('', ['apple']));
  const singleChanges = countChanges(single);
  getOption(single, 'apple').focus();
  await userEvent.keyboard(' ');
  expect(singleChanges()).toBe(0);
});

test('selects by moving focus with activate-on-focus', async () => {
  const wrapper = mount<HTMLDivElement>(`
    <div><button type="button">Before</button>${fruits('activate-on-focus')}</div>
  `);
  const host = wrapper.querySelector('ngui-listbox') as NguiListboxElement;
  const changes = countChanges(host);

  wrapper.querySelector('button')!.focus();
  await userEvent.keyboard('{Tab}');
  expect(host.value).toBeNull();
  await userEvent.keyboard('{ArrowDown}');
  expect(host.value).toBe('banana');
  await userEvent.keyboard('{End}');
  expect(host.value).toBe('cherry');
  await userEvent.keyboard('{Home}');
  expect(host.value).toBe('apple');
  await userEvent.keyboard('bl');
  expect(host.value).toBe('blueberry');
  expect(changes()).toBe(5);

  getOption(host, 'cherry').setAttribute('aria-disabled', 'true');
  await userEvent.keyboard('{ArrowDown}');
  expect(focused()).toBe('cherry');
  expect(host.value).toBe('blueberry');

  // Script focus is not a navigation key.
  getOption(host, 'apple').focus();
  expect(host.value).toBe('blueberry');
  expect(changes()).toBe(5);
});

test('leaves focus order and ignores input while disabled', async () => {
  const wrapper = mount<HTMLDivElement>(`
    <div><button type="button">Before</button>${fruits('', ['apple'])}<button type="button">After</button></div>
  `);
  const host = wrapper.querySelector('ngui-listbox') as NguiListboxElement;
  const [before, after] = wrapper.querySelectorAll('button');
  const changes = countChanges(host);

  host.setAttribute('disabled', '');
  before!.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(after);
  await userEvent.click(getOption(host, 'cherry'), { force: true });
  await userEvent.keyboard(' ');
  expect(host.value).toBe('apple');
  expect(changes()).toBe(0);
  expect(host.matches(':state(disabled)')).toBe(true);
  expect(axProperty((await inspectListbox('Fruits')).listbox, 'disabled')).toBe(true);

  host.removeAttribute('disabled');
  expect(host.matches(':state(disabled)')).toBe(false);
  before!.focus();
  await userEvent.keyboard('{Tab}');
  expect(host.contains(document.activeElement)).toBe(true);
  await userEvent.click(getOption(host, 'cherry'));
  expect(host.value).toBe('cherry');
  expect(changes()).toBe(1);
});

test('follows options added, changed and removed after upgrade', async () => {
  const host = mount(fruits('', ['banana']));
  const changes = countChanges(host);

  getOption(host, 'banana').remove();
  expect(host.value).toBeNull();
  await nextMicrotask();
  getOption(host, 'apple').focus();
  await userEvent.keyboard('{ArrowDown}');
  expect(focused()).toBe('blueberry');
  expect(changes()).toBe(0);

  host.insertAdjacentHTML('beforeend', '<div role="option" data-value="date">Date</div>');
  await nextMicrotask();
  const date = getOption(host, 'date');
  expect(date.getAttribute('aria-selected')).toBe('false');
  await userEvent.keyboard('{End}');
  expect(focused()).toBe('date');
  await userEvent.keyboard(' ');
  expect(host.value).toBe('date');

  date.removeAttribute('data-value');
  await nextMicrotask();
  expect(host.value).toBeNull();
  expect(date.hasAttribute('tabindex')).toBe(false);
  expect(date.hasAttribute('aria-selected')).toBe(false);
  expect(changes()).toBe(1);
});

test('skips options of a nested host', () => {
  const host = mount(`
    <ngui-listbox aria-label="Outer">
      <div role="option" data-value="outer">Outer</div>
      <ngui-listbox aria-label="Inner">
        <div role="option" data-value="inner" aria-selected="true">Inner</div>
      </ngui-listbox>
    </ngui-listbox>
  `);
  expect(host.value).toBeNull();
});

test('restores authored attributes on disconnect and keeps the selection', async () => {
  const host = mount(fruits('focusgroup="toolbar"', ['apple']));
  expect(host.getAttribute('focusgroup')).toBe('toolbar');
  host.removeAttribute('focusgroup');
  host.value = 'cherry';

  host.remove();
  expect(host.hasAttribute('focusgroup')).toBe(false);
  expect(getOption(host, 'apple').getAttribute('aria-selected')).toBe('true');
  expect(getOption(host, 'cherry').hasAttribute('aria-selected')).toBe(false);
  expect(getOption(host, 'cherry').hasAttribute('tabindex')).toBe(false);
  expect(host.value).toBe('cherry');

  document.body.append(host);
  expect(selectedValues(host)).toEqual(['cherry']);
  expect(host.getAttribute('focusgroup')).toBe('listbox');
});

registerLifecycleTests<NguiListboxElement, HTMLElement>({
  name: 'ngui-listbox',
  actionEvent: 'change',
  releasedControlAttributes: ['tabindex', 'aria-selected'],
  createHost() {
    const host = document.createElement('ngui-listbox') as NguiListboxElement;
    host.setAttribute('aria-label', 'Lifecycle listbox');
    return host;
  },
  createMarkup() {
    const option = document.createElement('div');
    option.setAttribute('role', 'option');
    option.setAttribute('data-value', 'first');
    option.textContent = 'Lifecycle option';
    return { nodes: [option], control: option };
  },
  createReplacement() {
    const option = document.createElement('div');
    option.setAttribute('role', 'option');
    option.setAttribute('data-value', 'second');
    option.textContent = 'Lifecycle option replacement';
    return option;
  },
  async activate(control) {
    await userEvent.click(control);
  },
  readState(host) {
    return host.value;
  },
});

test('never selects a disabled option from markup or script', async () => {
  const host = mount(`
    <ngui-listbox aria-label="Fruits">
      <div role="option" data-value="apple" aria-selected="true" aria-disabled="true">Apple</div>
      <div role="option" data-value="banana">Banana</div>
    </ngui-listbox>
  `);
  expect(host.value).toBeNull();
  expect(selectedValues(host)).toEqual([]);

  host.value = 'apple';
  expect(host.value).toBeNull();
  expect(selectedValues(host)).toEqual([]);
});

test('keeps a selection whose option is disabled afterwards, also when set again', async () => {
  const host = mount(fruits('multiple', ['banana']));
  getOption(host, 'banana').setAttribute('aria-disabled', 'true');
  await nextMicrotask();

  host.value = ['banana', 'cherry'];
  expect(host.value).toEqual(['banana', 'cherry']);
});

test('selects only the first enabled option of those sharing a value', async () => {
  const host = mount(`
    <ngui-listbox aria-label="Fruits" multiple>
      <div role="option" data-value="apple" aria-disabled="true">Disabled</div>
      <div role="option" data-value="apple">First</div>
      <div role="option" data-value="apple">Second</div>
    </ngui-listbox>
  `);
  const [, first, second] = host.querySelectorAll<HTMLElement>('[role="option"]');

  await userEvent.click(second!);
  expect(host.value).toEqual(['apple']);
  expect(Array.from(host.querySelectorAll('[aria-selected="true"]'))).toEqual([first]);
});
