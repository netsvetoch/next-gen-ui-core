import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import {
  defineAll,
  NguiToggleElement,
  NguiToggleGroupElement,
} from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

type AXPropertyLike = { name: string; value?: { value?: unknown } };
type AXNodeLike = {
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  properties?: AXPropertyLike[];
};
type CDPSessionLike = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

const mounted: Element[] = [];

function mount<T extends Element = HTMLElement>(html: string): T {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const root = wrapper.firstElementChild as T;
  if (!root) {
    throw new Error('Fixture HTML must produce a root element.');
  }
  document.body.appendChild(root);
  mounted.push(root);
  return root;
}

function getGroup(root: ParentNode): NguiToggleGroupElement {
  const host = root.matches?.('ngui-toggle-group')
    ? root
    : root.querySelector('ngui-toggle-group');
  if (!(host instanceof NguiToggleGroupElement)) {
    throw new Error('Expected an upgraded ngui-toggle-group element.');
  }
  return host;
}

function getItems(group: ParentNode): NguiToggleElement[] {
  return Array.from(group.children).filter(
    (child): child is NguiToggleElement =>
      child instanceof NguiToggleElement &&
      Boolean(child.getAttribute('value')),
  );
}

function getButton(item: ParentNode): HTMLButtonElement {
  const button = item.querySelector('button[type="button"]');
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error('Expected a native button[type="button"].');
  }
  return button;
}

function getButtons(group: ParentNode): HTMLButtonElement[] {
  return getItems(group).map((item) => getButton(item));
}

function nextMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

function axProperty(node: AXNodeLike, name: string): unknown {
  return node.properties?.find((property) => property.name === name)?.value?.value;
}

async function getTestFrameId(session: CDPSessionLike): Promise<string | undefined> {
  const frameTree = (await session.send('Page.getFrameTree')) as {
    frameTree?: { childFrames?: Array<{ frame?: { id?: string; name?: string } }> };
  };
  const childFrames = frameTree.frameTree?.childFrames ?? [];
  return (
    childFrames.find(({ frame }) => frame?.name === 'vitest-iframe')?.frame?.id ??
    childFrames[0]?.frame?.id
  );
}

async function getAxNodes(): Promise<AXNodeLike[]> {
  const session = cdp() as unknown as CDPSessionLike;
  await session.send('Accessibility.enable');
  const frameId = await getTestFrameId(session);
  const result = (await session.send(
    'Accessibility.getFullAXTree',
    frameId ? { frameId } : {},
  )) as { nodes?: AXNodeLike[] };
  return (result.nodes ?? []).filter((node) => !node.ignored);
}

async function waitForAxNode(
  predicate: (node: AXNodeLike) => boolean,
  description: string,
): Promise<AXNodeLike> {
  const deadline = performance.now() + 3000;
  while (performance.now() < deadline) {
    const node = (await getAxNodes()).find(predicate);
    if (node) return node;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`The accessibility tree did not expose ${description}.`);
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('treats direct ngui-toggle children with a non-empty value as items in document order', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Text style">
      <ngui-toggle value="bold"><button type="button">Bold</button></ngui-toggle>
      <ngui-toggle value="italic" pressed><button type="button">Italic</button></ngui-toggle>
      <ngui-toggle><button type="button">No value</button></ngui-toggle>
      <ngui-toggle value=""><button type="button">Empty value</button></ngui-toggle>
      <div><ngui-toggle value="nested" pressed><button type="button">Nested</button></ngui-toggle></div>
      <ngui-toggle value="underline"><button type="button">Underline</button></ngui-toggle>
    </ngui-toggle-group>
  `);

  expect(getItems(group).map((item) => item.getAttribute('value'))).toEqual([
    'bold',
    'italic',
    'underline',
  ]);
  expect(group.value).toEqual(['italic']);

  const nested = group.querySelector<NguiToggleElement>('div ngui-toggle')!;
  await userEvent.click(getButton(group.querySelector('ngui-toggle:not([value])')!));
  await userEvent.click(getButton(nested));
  expect(group.value).toEqual(['italic']);
  expect(nested.pressed).toBe(false);

  await userEvent.click(getButton(group.querySelector('[value="underline"]')!));
  expect(group.value).toEqual(['underline']);

  await userEvent.click(getButton(group.querySelector('[value="bold"]')!));
  expect(group.value).toEqual(['bold']);

  const [boldButton, italicButton, underlineButton] = getButtons(group);
  const absentButton = getButton(group.querySelector('ngui-toggle:not([value])')!);
  const emptyButton = getButton(group.querySelector('ngui-toggle[value=""]')!);
  const nestedButton = getButton(nested);

  boldButton!.focus();
  for (const expected of [italicButton, underlineButton, boldButton]) {
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(expected);
  }
  await userEvent.keyboard('{ArrowLeft}');
  expect(document.activeElement).toBe(underlineButton);

  // Excluded children keep their own place in the sequential focus order.
  boldButton!.focus();
  for (const expected of [absentButton, emptyButton, nestedButton, underlineButton]) {
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(expected);
  }
  for (const expected of [nestedButton, emptyButton, absentButton]) {
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(expected);
  }
});

test('manages items that upgrade after a group inserted into a connected container', async () => {
  const markup = `
    <ngui-toggle-group disabled aria-label="Inserted group">
      <ngui-toggle value="a" pressed><button type="button">A</button></ngui-toggle>
      <ngui-toggle value="b" pressed><button type="button">B</button></ngui-toggle>
    </ngui-toggle-group>
  `;
  const template = document.createElement('template');
  template.innerHTML = markup;
  const inserts: Array<[string, (container: HTMLElement) => void]> = [
    ['innerHTML', (container) => (container.innerHTML = markup)],
    ['cloneNode', (container) => container.append(template.content.cloneNode(true))],
    ['importNode', (container) => container.append(document.importNode(template.content, true))],
  ];

  for (const [method, insert] of inserts) {
    const container = mount<HTMLDivElement>('<div></div>');
    insert(container);
    const group = getGroup(container);
    const items = getItems(group);
    const [first, second] = getButtons(group);
    let changeCount = 0;
    group.addEventListener('change', () => {
      changeCount += 1;
    });

    expect(group.value, method).toEqual(['a']);
    expect(items.map((item) => item.hasAttribute('focusgroup')), method).toEqual([false, false]);
    expect([first!.disabled, second!.disabled], method).toEqual([true, true]);
    second!.click();
    expect(changeCount, method).toBe(0);

    group.disabled = false;
    await userEvent.click(second!);
    expect(group.value, method).toEqual(['b']);
    expect(changeCount, method).toBe(1);

    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement, method).toBe(first);
    container.remove();
  }
});

test('manages items whose element is defined after the group connects', async () => {
  // A separate constructor and name keep the definition pending until the group exists.
  class LateToggle extends NguiToggleElement {}
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group disabled aria-label="Late definition">
      <late-toggle value="a" pressed><button type="button">A</button></late-toggle>
      <late-toggle value="b" pressed><button type="button">B</button></late-toggle>
    </ngui-toggle-group>
  `);

  customElements.define('late-toggle', LateToggle);
  await customElements.whenDefined('late-toggle');

  const items = getItems(group);
  expect(group.value).toEqual(['a']);
  expect(items.map((item) => item.disabled)).toEqual([true, true]);
  expect(items.map((item) => item.hasAttribute('focusgroup'))).toEqual([false, false]);
});

test('updates arrow navigation membership as children change and restores authored focusgroup', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Changing membership">
      <ngui-toggle value="one"><button type="button">One</button></ngui-toggle>
      <ngui-toggle><button type="button">Later valued</button></ngui-toggle>
      <div focusgroup="toolbar">
        <button type="button">Own first</button>
        <button type="button">Own second</button>
      </div>
      <div>
        <div focusgroup="toolbar">
          <button type="button">Deep first</button>
          <button type="button">Deep second</button>
        </div>
      </div>
      <ngui-toggle value="two"><button type="button">Two</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const [one, later, own, wrapper, two] = Array.from(group.children);
  const [ownFirst, ownSecond] = own!.querySelectorAll('button');
  const [deepFirst, deepSecond] = wrapper!.querySelectorAll('button');

  expect(later!.getAttribute('focusgroup')).toBe('none');
  expect(own!.getAttribute('focusgroup')).toBe('toolbar');

  for (const [first, second] of [
    [ownFirst!, ownSecond!],
    [deepFirst!, deepSecond!],
  ]) {
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(second);
  }

  later!.setAttribute('value', 'later');
  await nextMicrotask();
  expect(later!.hasAttribute('focusgroup')).toBe(false);
  getButton(one!).focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(getButton(later!));

  later!.setAttribute('value', '');
  await nextMicrotask();
  expect(later!.getAttribute('focusgroup')).toBe('none');
  getButton(one!).focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(getButton(two!));

  const added = document.createElement('button');
  added.type = 'button';
  group.append(added);
  await nextMicrotask();
  expect(added.getAttribute('focusgroup')).toBe('none');

  added.remove();
  await nextMicrotask();
  expect(added.hasAttribute('focusgroup')).toBe(false);

  group.remove();
  expect(later!.hasAttribute('focusgroup')).toBe(false);
  expect(wrapper!.hasAttribute('focusgroup')).toBe(false);
  expect(own!.getAttribute('focusgroup')).toBe('toolbar');
});

test('restores non-item exclusion when an authored focusgroup is removed', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Removed override">
      <ngui-toggle value="one"><button type="button">One</button></ngui-toggle>
      <ngui-toggle focusgroup="toolbar"><button type="button">Authored first</button></ngui-toggle>
      <ngui-toggle><button type="button">Authored later</button></ngui-toggle>
      <ngui-toggle value="two"><button type="button">Two</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const [one, first, later, two] = Array.from(group.children);

  later!.setAttribute('focusgroup', 'toolbar');
  await nextMicrotask();
  expect(later!.getAttribute('focusgroup')).toBe('toolbar');

  for (const child of [first!, later!]) child.removeAttribute('focusgroup');
  await nextMicrotask();
  expect([first, later].map((child) => child!.getAttribute('focusgroup'))).toEqual(['none', 'none']);
  getButton(one!).focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(getButton(two!));

  group.remove();
  expect([first, later].map((child) => child!.hasAttribute('focusgroup'))).toEqual([false, false]);
});

test('reads the live value after activation and observers see exactly one change event', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Alignment">
      <ngui-toggle value="left"><button type="button">Left</button></ngui-toggle>
      <ngui-toggle value="center"><button type="button">Center</button></ngui-toggle>
      <ngui-toggle value="right"><button type="button">Right</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const items = getItems(group);
  const buttons = getButtons(group);
  const seen: Array<{ target: EventTarget | null; value: string[]; count: number }> = [];
  let changeCount = 0;
  group.addEventListener('change', (event) => {
    changeCount += 1;
    seen.push({ target: event.target, value: group.value, count: changeCount });
  });

  expect(group.value).toEqual([]);

  await userEvent.click(buttons[1]!);
  expect(group.value).toEqual(['center']);
  expect(items.map((item) => item.pressed)).toEqual([false, true, false]);
  expect(seen).toEqual([{ target: items[1], value: ['center'], count: 1 }]);
  expect(changeCount).toBe(1);
});

test('sets the value from script silently in multiple mode and ignores unknown values', () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group multiple aria-label="Formatting">
      <ngui-toggle value="bold"><button type="button">Bold</button></ngui-toggle>
      <ngui-toggle value="italic" pressed><button type="button">Italic</button></ngui-toggle>
      <ngui-toggle value="underline"><button type="button">Underline</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const items = getItems(group);
  const buttons = getButtons(group);
  let changeCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });
  for (const item of items) {
    item.addEventListener('change', () => {
      changeCount += 1;
    });
  }

  group.value = ['underline', 'bold', 'unknown'];
  expect(items.map((item) => item.pressed)).toEqual([true, false, true]);
  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual([
    'true',
    'false',
    'true',
  ]);
  expect(items.map((item) => item.matches(':state(pressed)'))).toEqual([true, false, true]);
  expect(group.value).toEqual(['bold', 'underline']);
  expect(changeCount).toBe(0);

  group.value = 'italic';
  expect(items.map((item) => item.pressed)).toEqual([false, true, false]);
  expect(group.value).toEqual(['italic']);

  group.value = [];
  expect(items.every((item) => !item.pressed)).toBe(true);
  expect(group.value).toEqual([]);
  expect(changeCount).toBe(0);
});

test('keeps one pressed item in single mode and observes settled state in capture-phase reconciliation', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Sort order">
      <ngui-toggle value="newest"><button type="button">Newest</button></ngui-toggle>
      <ngui-toggle value="oldest"><button type="button">Oldest</button></ngui-toggle>
      <ngui-toggle value="popular"><button type="button">Popular</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const items = getItems(group);
  const buttons = getButtons(group);
  const snapshots: Array<{ where: string; value: string[]; pressed: boolean[] }> = [];
  let changeCount = 0;
  let oldestChangeCount = 0;

  group.addEventListener('change', (event) => {
    changeCount += 1;
    snapshots.push({
      where: 'group',
      value: group.value,
      pressed: items.map((item) => item.pressed),
    });
  });
  items[0]!.addEventListener('change', () => {
    snapshots.push({
      where: 'target',
      value: group.value,
      pressed: items.map((item) => item.pressed),
    });
  });
  items[1]!.addEventListener('change', () => {
    oldestChangeCount += 1;
  });

  await userEvent.click(buttons[1]!);
  expect(group.value).toEqual(['oldest']);
  expect(changeCount).toBe(1);
  expect(oldestChangeCount).toBe(1);

  snapshots.length = 0;
  changeCount = 0;
  await userEvent.click(buttons[0]!);
  expect(group.value).toEqual(['newest']);
  expect(items.map((item) => item.pressed)).toEqual([true, false, false]);
  expect(oldestChangeCount).toBe(1);
  expect(changeCount).toBe(1);
  expect(snapshots).toEqual([
    {
      where: 'target',
      value: ['newest'],
      pressed: [true, false, false],
    },
    {
      where: 'group',
      value: ['newest'],
      pressed: [true, false, false],
    },
  ]);

  // Activating the pressed item leaves none pressed.
  changeCount = 0;
  await userEvent.click(buttons[0]!);
  expect(group.value).toEqual([]);
  expect(items.every((item) => !item.pressed)).toBe(true);
  expect(changeCount).toBe(1);
});

test('keeps the most recently pressed item when a script presses another item in single mode', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Recent script selection">
      <ngui-toggle value="a"><button type="button">A</button></ngui-toggle>
      <ngui-toggle value="b"><button type="button">B</button></ngui-toggle>
      <ngui-toggle value="c"><button type="button">C</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const items = getItems(group);
  const buttons = getButtons(group);
  let changeCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });

  await userEvent.click(buttons[0]!);
  expect(group.value).toEqual(['a']);
  expect(changeCount).toBe(1);

  items[2]!.pressed = true;
  await nextMicrotask();
  expect(items.map((item) => item.pressed)).toEqual([false, false, true]);
  expect(group.value).toEqual(['c']);
  expect(changeCount).toBe(1);

  items[1]!.pressed = true;
  await nextMicrotask();
  expect(items.map((item) => item.pressed)).toEqual([false, true, false]);
  expect(group.value).toEqual(['b']);
  expect(changeCount).toBe(1);

  items[0]!.pressed = true;
  items[2]!.pressed = true;
  await nextMicrotask();
  expect(items.map((item) => item.pressed)).toEqual([false, false, true]);
  expect(group.value).toEqual(['c']);
  expect(changeCount).toBe(1);
});

test('keeps a script press made in the same turn the item is inserted', async () => {
  for (const reconcileFirst of [false, true]) {
    const group = mount<NguiToggleGroupElement>(`
      <ngui-toggle-group aria-label="Inserted selection">
        <ngui-toggle value="a"><button type="button">A</button></ngui-toggle>
      </ngui-toggle-group>
    `);
    await userEvent.click(getButtons(group)[0]!);

    const inserted = document.createElement('ngui-toggle') as NguiToggleElement;
    inserted.setAttribute('value', 'b');
    inserted.innerHTML = '<button type="button">B</button>';
    group.append(inserted);
    inserted.pressed = true;
    if (reconcileFirst) group.setAttribute('orientation', 'vertical');
    await nextMicrotask();

    expect(group.value, `reconcileFirst: ${reconcileFirst}`).toEqual(['b']);
    group.remove();
  }
});

test('ignores presses on toggles that are not group items when picking the latest press', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Mixed content">
      <ngui-toggle value="a" pressed><button type="button">A</button></ngui-toggle>
      <ngui-toggle value="b"><button type="button">B</button></ngui-toggle>
      <ngui-toggle><button type="button">No value</button></ngui-toggle>
      <div><ngui-toggle value="nested"><button type="button">Nested</button></ngui-toggle></div>
    </ngui-toggle-group>
  `);
  const [, second, unvalued, nested] = group.querySelectorAll<NguiToggleElement>('ngui-toggle');

  second!.pressed = true;
  unvalued!.pressed = true;
  nested!.pressed = true;
  await nextMicrotask();

  expect(group.value).toEqual(['b']);
  expect(unvalued!.pressed).toBe(true);
  expect(nested!.pressed).toBe(true);
});

test('keeps the latest script press when a synchronous group update reconciles first', async () => {
  for (const [name, value] of [
    ['orientation', 'vertical'],
    ['noloop', ''],
    ['disabled', ''],
    ['role', 'region'],
  ] as const) {
    const group = mount<NguiToggleGroupElement>(`
      <ngui-toggle-group aria-label="Synchronous update">
        <ngui-toggle value="a"><button type="button">A</button></ngui-toggle>
        <ngui-toggle value="b"><button type="button">B</button></ngui-toggle>
        <ngui-toggle value="c"><button type="button">C</button></ngui-toggle>
      </ngui-toggle-group>
    `);
    const items = getItems(group);
    await userEvent.click(getButtons(group)[0]!);

    items[2]!.pressed = true;
    group.setAttribute(name, value);
    expect(items.map((item) => item.pressed)).toEqual([false, false, true]);
    expect(group.value).toEqual(['c']);
    group.remove();
  }
});

test('keeps the latest script press when the group moves in the same turn', async () => {
  for (const move of ['append', 'detach and append'] as const) {
    const group = mount<NguiToggleGroupElement>(`
      <ngui-toggle-group aria-label="Moved group">
        <ngui-toggle value="a"><button type="button">A</button></ngui-toggle>
        <ngui-toggle value="b"><button type="button">B</button></ngui-toggle>
      </ngui-toggle-group>
    `);
    const items = getItems(group);
    let changeCount = 0;
    group.addEventListener('change', () => {
      changeCount += 1;
    });
    await userEvent.click(getButtons(group)[0]!);

    const destination = document.createElement('div');
    group.parentElement!.append(destination);
    items[1]!.pressed = true;
    if (move === 'detach and append') group.remove();
    destination.append(group);

    expect(items.map((item) => item.pressed), move).toEqual([false, true]);
    await nextMicrotask();
    expect(group.value, move).toEqual(['b']);
    expect(changeCount, move).toBe(1);
    destination.remove();
  }
});

test('keeps the first item in document order when multiple is removed before or after script presses settle', async () => {
  for (const settle of [false, true]) {
    const group = mount<NguiToggleGroupElement>(`
      <ngui-toggle-group multiple aria-label="Leave multiple mode">
        <ngui-toggle value="a"><button type="button">A</button></ngui-toggle>
        <ngui-toggle value="b"><button type="button">B</button></ngui-toggle>
        <ngui-toggle value="c"><button type="button">C</button></ngui-toggle>
      </ngui-toggle-group>
    `);
    const items = getItems(group);
    let changeCount = 0;
    group.addEventListener('change', () => {
      changeCount += 1;
    });

    group.value = ['a', 'b', 'c'];
    if (settle) await nextMicrotask();
    group.multiple = false;

    expect(items.map((item) => item.pressed), `settle: ${settle}`).toEqual([true, false, false]);
    await nextMicrotask();
    expect(group.value, `settle: ${settle}`).toEqual(['a']);
    expect(changeCount, `settle: ${settle}`).toBe(0);
    group.remove();
  }
});

test('resolves a pending script press in single mode before entering multiple mode', async () => {
  for (const settle of [false, true]) {
    const group = mount<NguiToggleGroupElement>(`
      <ngui-toggle-group aria-label="Enter multiple mode">
        <ngui-toggle value="a" pressed><button type="button">A</button></ngui-toggle>
        <ngui-toggle value="b"><button type="button">B</button></ngui-toggle>
      </ngui-toggle-group>
    `);
    const items = getItems(group);
    let changeCount = 0;
    group.addEventListener('change', () => {
      changeCount += 1;
    });

    items[1]!.pressed = true;
    if (settle) await nextMicrotask();
    group.multiple = true;

    expect(group.value, `settle: ${settle}`).toEqual(['b']);
    await nextMicrotask();
    expect(group.value, `settle: ${settle}`).toEqual(['b']);
    expect(changeCount, `settle: ${settle}`).toBe(0);
    group.remove();
  }
});

test('set value in single mode presses only one matching item silently', () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Density">
      <ngui-toggle value="compact"><button type="button">Compact</button></ngui-toggle>
      <ngui-toggle value="comfortable"><button type="button">Comfortable</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const items = getItems(group);
  let changeCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });

  group.value = ['comfortable', 'compact'];
  expect(items.map((item) => item.pressed)).toEqual([true, false]);
  expect(group.value).toEqual(['compact']);

  group.value = ['missing'];
  expect(items.every((item) => !item.pressed)).toBe(true);
  expect(group.value).toEqual([]);
  expect(changeCount).toBe(0);
});

test('toggles independently with multiple and keeps the first pressed item when multiple is removed or during upgrade', async () => {
  const multipleGroup = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group multiple aria-label="Extra options">
      <ngui-toggle value="a"><button type="button">A</button></ngui-toggle>
      <ngui-toggle value="b"><button type="button">B</button></ngui-toggle>
      <ngui-toggle value="c"><button type="button">C</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const multipleButtons = getButtons(multipleGroup);
  await userEvent.click(multipleButtons[0]!);
  await userEvent.click(multipleButtons[2]!);
  expect(multipleGroup.value).toEqual(['a', 'c']);

  multipleGroup.removeAttribute('multiple');
  const multipleItems = getItems(multipleGroup);
  expect(multipleGroup.multiple).toBe(false);
  expect(multipleItems.map((item) => item.pressed)).toEqual([true, false, false]);
  expect(multipleGroup.value).toEqual(['a']);

  const upgradeGroup = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Upgrade selection">
      <ngui-toggle value="first" pressed><button type="button">First</button></ngui-toggle>
      <ngui-toggle value="second" pressed><button type="button">Second</button></ngui-toggle>
      <ngui-toggle value="third" pressed><button type="button">Third</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const upgradeItems = getItems(upgradeGroup);
  expect(upgradeItems.map((item) => item.pressed)).toEqual([true, false, false]);
  expect(upgradeGroup.value).toEqual(['first']);
});

test('removing multiple while three items are pressed is silent and keeps only the first in document order', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group multiple aria-label="Wrapped options">
      <ngui-toggle value="one" pressed><button type="button">One</button></ngui-toggle>
      <ngui-toggle value="two" pressed><button type="button">Two</button></ngui-toggle>
      <ngui-toggle value="three" pressed><button type="button">Three</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const items = getItems(group);
  expect(group.value).toEqual(['one', 'two', 'three']);

  let changeCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });

  // Let the initial reconciliation settle before removing the mode.
  await nextMicrotask();
  group.removeAttribute('multiple');

  expect(items.map((item) => item.pressed)).toEqual([true, false, false]);
  expect(group.value).toEqual(['one']);
  expect(changeCount).toBe(0);
});

test('computes the managed focusgroup attribute from orientation and noloop', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Managed navigation">
      <ngui-toggle value="one"><button type="button">One</button></ngui-toggle>
      <ngui-toggle value="two"><button type="button">Two</button></ngui-toggle>
    </ngui-toggle-group>
  `);

  expect(group.orientation).toBe('horizontal');
  expect(group.getAttribute('focusgroup')).toBe('toolbar inline wrap');

  group.setAttribute('orientation', 'vertical');
  expect(group.orientation).toBe('vertical');
  expect(group.getAttribute('focusgroup')).toBe('toolbar block wrap');

  group.setAttribute('noloop', '');
  expect(group.noloop).toBe(true);
  expect(group.getAttribute('focusgroup')).toBe('toolbar block');

  group.orientation = 'horizontal';
  expect(group.getAttribute('orientation')).toBe('horizontal');
  expect(group.getAttribute('focusgroup')).toBe('toolbar inline');

  group.noloop = false;
  expect(group.hasAttribute('noloop')).toBe(false);
  expect(group.getAttribute('focusgroup')).toBe('toolbar inline wrap');

  const authored = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group focusgroup="author inline" aria-label="Authored focusgroup">
      <ngui-toggle value="one"><button type="button">One</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  expect(authored.getAttribute('focusgroup')).toBe('toolbar inline wrap');
  authored.remove();
  expect(authored.getAttribute('focusgroup')).toBe('author inline');
});

test('exposes the group role through ElementInternals unless the author provides a role', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Toggle group role">
      <ngui-toggle value="one"><button type="button">One</button></ngui-toggle>
      <ngui-toggle value="two"><button type="button">Two</button></ngui-toggle>
    </ngui-toggle-group>
  `);

  expect(group.hasAttribute('role')).toBe(false);
  expect(group.getAttribute('focusgroup')).toBe('toolbar inline wrap');
  const node = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'group' && candidate.name?.value === 'Toggle group role',
    'the group named Toggle group role',
  );
  expect(node.role?.value).toBe('group');
  expect(axProperty(node, 'roledescription')).toBeUndefined();

  const authored = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group role="region" aria-label="Authored toggle role">
      <ngui-toggle value="one"><button type="button">One</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  expect(authored.getAttribute('role')).toBe('region');
  const authoredNode = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'region' && candidate.name?.value === 'Authored toggle role',
    'the region named Authored toggle role',
  );
  expect(authoredNode.role?.value).toBe('region');

  authored.removeAttribute('role');
  const restoredNode = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'group' && candidate.name?.value === 'Authored toggle role',
    'the group named Authored toggle role after the author role is removed',
  );
  expect(restoredNode.role?.value).toBe('group');
});

test('navigates a horizontal group with one tab stop, wrapping, and no pressed-state changes', async () => {
  const wrapper = mount<HTMLDivElement>(`
    <div>
      <button type="button" data-before>Before group</button>
      <ngui-toggle-group aria-label="Horizontal navigation">
        <ngui-toggle value="bold"><button type="button">Bold</button></ngui-toggle>
        <ngui-toggle value="italic" disabled><button type="button">Italic</button></ngui-toggle>
        <ngui-toggle value="underline"><button type="button">Underline</button></ngui-toggle>
      </ngui-toggle-group>
      <button type="button" data-after>After group</button>
    </div>
  `);
  const group = getGroup(wrapper);
  const [boldButton, , underlineButton] = getButtons(group);
  const before = wrapper.querySelector<HTMLButtonElement>('[data-before]')!;
  const after = wrapper.querySelector<HTMLButtonElement>('[data-after]')!;

  before.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(boldButton);

  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(underlineButton);

  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(boldButton);

  await userEvent.keyboard('{ArrowLeft}');
  expect(document.activeElement).toBe(underlineButton);

  expect(group.value).toEqual([]);

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(after);
});

test('navigates a vertical group, stops at the end with noloop, and ignores the other axis', async () => {
  const wrapper = mount<HTMLDivElement>(`
    <div>
      <button type="button" data-before>Before vertical group</button>
      <ngui-toggle-group orientation="vertical" noloop aria-label="Vertical navigation">
        <ngui-toggle value="top"><button type="button">Top</button></ngui-toggle>
        <ngui-toggle value="middle" disabled><button type="button">Middle</button></ngui-toggle>
        <ngui-toggle value="bottom"><button type="button">Bottom</button></ngui-toggle>
      </ngui-toggle-group>
      <button type="button" data-after>After vertical group</button>
    </div>
  `);
  const group = getGroup(wrapper);
  const [topButton, , bottomButton] = getButtons(group);
  const before = wrapper.querySelector<HTMLButtonElement>('[data-before]')!;
  const after = wrapper.querySelector<HTMLButtonElement>('[data-after]')!;

  expect(group.getAttribute('focusgroup')).toBe('toolbar block');

  before.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(topButton);

  await userEvent.keyboard('{ArrowDown}');
  expect(document.activeElement).toBe(bottomButton);

  await userEvent.keyboard('{ArrowDown}');
  expect(document.activeElement).toBe(bottomButton);

  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(bottomButton);

  await userEvent.keyboard('{ArrowUp}');
  expect(document.activeElement).toBe(topButton);

  await userEvent.keyboard('{ArrowUp}');
  expect(document.activeElement).toBe(topButton);
  expect(group.value).toEqual([]);

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(after);
});

test('disables direct items while disabled, restores authored state, and disables items added while disabled', async () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Disabled toggle group">
      <ngui-toggle value="a"><button type="button">A</button></ngui-toggle>
      <ngui-toggle value="b" disabled="disabled"><button type="button">B</button></ngui-toggle>
      <ngui-toggle value="c"><button type="button">C</button></ngui-toggle>
    </ngui-toggle-group>
  `);
  const items = getItems(group);
  const buttons = getButtons(group);

  expect(group.disabled).toBe(false);
  expect(items.map((item) => item.disabled)).toEqual([false, true, false]);
  expect(buttons.map((button) => button.disabled)).toEqual([false, true, false]);

  let changeCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });

  group.disabled = true;
  expect(group.hasAttribute('disabled')).toBe(true);
  expect(group.disabled).toBe(true);
  expect(items.every((item) => item.disabled)).toBe(true);
  expect(buttons.every((button) => button.disabled)).toBe(true);
  expect(items[1]!.getAttribute('disabled')).toBe('disabled');

  buttons[0]!.click();
  await userEvent.click(buttons[2]!, { force: true });
  expect(group.value).toEqual([]);
  expect(changeCount).toBe(0);

  const addedItem = document.createElement('ngui-toggle') as NguiToggleElement;
  addedItem.setAttribute('value', 'added');
  const addedButton = document.createElement('button');
  addedButton.type = 'button';
  addedButton.textContent = 'Added';
  addedItem.append(addedButton);
  group.append(addedItem);
  await nextMicrotask();
  expect(addedItem.disabled).toBe(true);
  expect(addedItem.hasAttribute('disabled')).toBe(true);
  expect(addedButton.disabled).toBe(true);

  group.removeAttribute('disabled');
  expect(group.disabled).toBe(false);
  expect(items.map((item) => item.disabled)).toEqual([false, true, false]);
  expect(buttons.map((button) => button.disabled)).toEqual([false, true, false]);
  expect(addedItem.disabled).toBe(false);
  expect(addedButton.disabled).toBe(false);

  addedItem.disabled = true;
  group.disabled = true;
  expect(addedItem.disabled).toBe(true);
  group.disabled = false;
  expect(addedItem.disabled).toBe(true);

  // Re-enabling an item cannot override a disabled group, but is restored afterwards.
  // Item `a` is authored enabled; item `b` is authored disabled.
  group.disabled = true;
  await nextMicrotask();
  items[0]!.disabled = false;
  items[1]!.disabled = false;
  await nextMicrotask();
  expect(items.every((item) => item.disabled)).toBe(true);
  expect(buttons.every((button) => button.disabled)).toBe(true);

  buttons[0]!.click();
  await userEvent.click(buttons[1]!, { force: true });
  expect(group.value).toEqual([]);
  expect(changeCount).toBe(0);

  group.disabled = false;
  expect(items.map((item) => item.disabled)).toEqual([false, false, false]);
  expect(buttons.map((button) => button.disabled)).toEqual([false, false, false]);
});

test('isolates nested toggle groups for values, single selection, and disabling', async () => {
  const outer = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group aria-label="Outer toggle group">
      <ngui-toggle value="outer-a"><button type="button">Outer A</button></ngui-toggle>
      <ngui-toggle value="outer-b"><button type="button">Outer B</button></ngui-toggle>
      <ngui-toggle-group multiple aria-label="Inner toggle group">
        <ngui-toggle value="inner-a"><button type="button">Inner A</button></ngui-toggle>
        <ngui-toggle value="inner-b"><button type="button">Inner B</button></ngui-toggle>
      </ngui-toggle-group>
    </ngui-toggle-group>
  `);
  const inner = outer.querySelector('ngui-toggle-group');
  if (!(inner instanceof NguiToggleGroupElement)) {
    throw new Error('Expected a nested ngui-toggle-group element.');
  }
  const outerItems = getItems(outer);
  const innerItems = getItems(inner);

  await userEvent.click(getButton(innerItems[0]!));
  await userEvent.click(getButton(innerItems[1]!));
  expect(inner.value).toEqual(['inner-a', 'inner-b']);
  expect(outer.value).toEqual([]);

  await userEvent.click(getButton(outerItems[1]!));
  expect(outer.value).toEqual(['outer-b']);
  expect(inner.value).toEqual(['inner-a', 'inner-b']);

  await userEvent.click(getButton(outerItems[0]!));
  expect(outer.value).toEqual(['outer-a']);
  expect(inner.value).toEqual(['inner-a', 'inner-b']);

  outer.disabled = true;
  expect(outerItems.every((item) => item.disabled)).toBe(true);
  expect(innerItems.every((item) => !item.disabled)).toBe(true);
  expect(inner.disabled).toBe(false);

  outer.disabled = false;
  expect(outerItems.every((item) => !item.disabled)).toBe(true);
  expect(inner.disabled).toBe(false);

  // A direct nested group keeps its own arrow navigation.
  outer.noloop = true;
  expect(inner.getAttribute('focusgroup')).toBe('toolbar inline wrap');
  getButton(innerItems[0]!).focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(getButton(innerItems[1]!));
});

registerLifecycleTests<NguiToggleGroupElement, HTMLButtonElement>({
  name: 'ngui-toggle-group',
  actionEvent: 'change',
  releasedControlAttributes: ['aria-pressed', 'disabled'],
  createHost() {
    return document.createElement('ngui-toggle-group') as NguiToggleGroupElement;
  },
  createMarkup() {
    const toggle = document.createElement('ngui-toggle') as NguiToggleElement;
    toggle.setAttribute('value', 'lifecycle');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Lifecycle toggle';
    toggle.append(button);
    return { nodes: [toggle], control: button };
  },
  createReplacement() {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Lifecycle toggle replacement';
    return button;
  },
  async activate(control) {
    await userEvent.click(control);
  },
  readState(host) {
    return {
      value: host.value,
      multiple: host.multiple,
      disabled: host.disabled,
      noloop: host.noloop,
      orientation: host.orientation,
      focusgroup: host.getAttribute('focusgroup'),
    };
  },
});

test('selects from a one-shot iterator assigned from script', () => {
  const group = mount<NguiToggleGroupElement>(`
    <ngui-toggle-group multiple aria-label="Iterator">
      <ngui-toggle value="a"><button type="button">A</button></ngui-toggle>
      <ngui-toggle value="b"><button type="button">B</button></ngui-toggle>
      <ngui-toggle value="c"><button type="button">C</button></ngui-toggle>
    </ngui-toggle-group>
  `);

  group.value = ['a', 'b'].values();
  expect(group.value).toEqual(['a', 'b']);

  group.multiple = false;
  group.value = ['c'].values();
  expect(group.value).toEqual(['c']);
});
