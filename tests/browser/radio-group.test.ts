import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiRadioGroupElement } from '../../src/index.js';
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

function getGroup(root: ParentNode): NguiRadioGroupElement {
  const host = root.matches?.('ngui-radio-group') ? root : root.querySelector('ngui-radio-group');
  if (!(host instanceof NguiRadioGroupElement)) {
    throw new Error('Expected an upgraded ngui-radio-group element.');
  }
  return host;
}

function getRadios(group: ParentNode): HTMLInputElement[] {
  return Array.from(group.querySelectorAll<HTMLInputElement>('input[type="radio"]')).filter(
    (input) => input.closest('ngui-radio-group') === group,
  );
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

test('exposes the radiogroup role with author aria-label and aria-labelledby names and no host role attribute', async () => {
  const group = mount<NguiRadioGroupElement>(`
    <ngui-radio-group aria-label="Delivery speed">
      <input type="radio" value="standard" aria-label="Standard">
      <input type="radio" value="express" aria-label="Express">
    </ngui-radio-group>
  `);

  expect(group).toBeInstanceOf(NguiRadioGroupElement);
  expect(group.hasAttribute('role')).toBe(false);
  expect(group.getAttribute('aria-label')).toBe('Delivery speed');

  const node = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'radiogroup' && candidate.name?.value === 'Delivery speed',
    'the radiogroup named Delivery speed',
  );
  expect(node.role?.value).toBe('radiogroup');
  expect(axProperty(node, 'roledescription')).toBeUndefined();

  const wrapper = mount<HTMLDivElement>(`
    <div>
      <span id="radio-size-label">Package size</span>
      <ngui-radio-group aria-labelledby="radio-size-label">
        <input type="radio" value="small" aria-label="Small">
        <input type="radio" value="medium" aria-label="Medium">
      </ngui-radio-group>
    </div>
  `);
  const labelled = wrapper.querySelector('ngui-radio-group');
  expect(labelled).toBeInstanceOf(NguiRadioGroupElement);
  expect(labelled!.hasAttribute('role')).toBe(false);
  const labelledNode = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'radiogroup' && candidate.name?.value === 'Package size',
    'the radiogroup named Package size',
  );
  expect(labelledNode.role?.value).toBe('radiogroup');
});

test('assigns one shared name to unnamed members and supports single-tab-stop arrow selection', async () => {
  const wrapper = mount<HTMLDivElement>(`
    <div>
      <button type="button" data-before>Before group</button>
      <ngui-radio-group>
        <input type="radio" value="first" aria-label="First">
        <input type="radio" value="second" aria-label="Second" checked>
        <input type="radio" value="third" aria-label="Third">
      </ngui-radio-group>
      <button type="button" data-after>After group</button>
    </div>
  `);
  const group = getGroup(wrapper);
  const [first, second, third] = getRadios(group);
  const before = wrapper.querySelector<HTMLButtonElement>('[data-before]')!;
  const after = wrapper.querySelector<HTMLButtonElement>('[data-after]')!;

  const sharedName = second!.getAttribute('name');
  expect(sharedName).toBeTruthy();
  expect(first!.getAttribute('name')).toBe(sharedName);
  expect(third!.getAttribute('name')).toBe(sharedName);
  expect(group.value).toBe('second');

  before.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(second);

  await userEvent.keyboard('{ArrowDown}');
  expect(document.activeElement).toBe(third);
  expect(third!.checked).toBe(true);
  expect(second!.checked).toBe(false);
  expect(group.value).toBe('third');

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(after);
});

test('keeps author-provided shared names and submits the checked value once', async () => {
  const form = mount<HTMLFormElement>(`
    <form>
      <ngui-radio-group aria-label="Plan">
        <input type="radio" name="plan" value="free" aria-label="Free">
        <input type="radio" name="plan" value="pro" aria-label="Pro" checked>
        <input type="radio" name="plan" value="team" aria-label="Team">
      </ngui-radio-group>
      <button type="submit">Submit</button>
    </form>
  `);
  const group = getGroup(form);
  const [free, pro, team] = getRadios(group);

  expect(free!.getAttribute('name')).toBe('plan');
  expect(pro!.getAttribute('name')).toBe('plan');
  expect(team!.getAttribute('name')).toBe('plan');
  expect(group.hasAttribute('name')).toBe(false);
  expect(new FormData(form).getAll('plan')).toEqual(['pro']);

  await userEvent.click(team!);
  expect(group.value).toBe('team');
  expect(new FormData(form).getAll('plan')).toEqual(['team']);
  expect(free!.getAttribute('name')).toBe('plan');
  expect(pro!.getAttribute('name')).toBe('plan');
});

test('reads the live value after user selection and observes exactly one native change event', async () => {
  const group = mount<NguiRadioGroupElement>(`
    <ngui-radio-group aria-label="Color">
      <input type="radio" value="red" aria-label="Red">
      <input type="radio" value="green" aria-label="Green">
      <input type="radio" value="blue" aria-label="Blue">
    </ngui-radio-group>
  `);
  const [, green, blue] = getRadios(group);
  const seen: Array<{ target: EventTarget | null; value: string | null; bubbles: boolean }> = [];
  group.addEventListener('change', (event) => {
    seen.push({ target: event.target, value: group.value, bubbles: event.bubbles });
  });

  expect(group.value).toBeNull();

  await userEvent.click(green!);
  expect(group.value).toBe('green');
  expect(seen).toEqual([{ target: green, value: 'green', bubbles: true }]);

  await userEvent.click(blue!);
  expect(group.value).toBe('blue');
  expect(seen).toEqual([
    { target: green, value: 'green', bubbles: true },
    { target: blue, value: 'blue', bubbles: true },
  ]);
});

test('sets the value from script silently and clearing makes a required group invalid', async () => {
  const wrapper = mount<HTMLDivElement>(`
    <div>
      <form>
        <ngui-radio-group aria-label="Required choice">
          <input type="radio" value="a" aria-label="A" required>
          <input type="radio" value="b" aria-label="B" required>
          <input type="radio" value="c" aria-label="C" required>
        </ngui-radio-group>
        <button type="submit">Submit</button>
      </form>
    </div>
  `);
  const form = wrapper.querySelector('form')!;
  const group = getGroup(form);
  const radios = getRadios(group);
  let submitCount = 0;
  let inputCount = 0;
  let changeCount = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitCount += 1;
  });
  group.addEventListener('change', () => {
    changeCount += 1;
  });
  for (const radio of radios) {
    radio.addEventListener('input', () => {
      inputCount += 1;
    });
  }

  group.value = 'b';
  expect(radios.map((radio) => radio.checked)).toEqual([false, true, false]);
  expect(group.value).toBe('b');
  expect(form.checkValidity()).toBe(true);

  group.value = 'unknown';
  expect(radios.every((radio) => !radio.checked)).toBe(true);
  expect(group.value).toBeNull();

  group.value = 'c';
  expect(group.value).toBe('c');
  group.value = null;
  expect(radios.every((radio) => !radio.checked)).toBe(true);
  expect(group.value).toBeNull();
  expect(changeCount).toBe(0);
  expect(inputCount).toBe(0);

  expect(form.checkValidity()).toBe(false);
  await userEvent.click(wrapper.querySelector<HTMLButtonElement>('button[type="submit"]')!);
  expect(submitCount).toBe(0);
});

test('disables every member while disabled and restores each authored disabled state when removed', async () => {
  mount<HTMLStyleElement>(`
    <style>
      ngui-radio-group { --disabled-state: off; }
      ngui-radio-group:state(disabled) { --disabled-state: on; }
    </style>
  `);
  const wrapper = mount<HTMLDivElement>(`
    <div>
      <button type="button" data-before>Before disabled group</button>
      <ngui-radio-group aria-label="Disabled choices">
        <input type="radio" value="a" aria-label="A">
        <input type="radio" value="b" aria-label="B" disabled>
        <input type="radio" value="c" aria-label="C">
      </ngui-radio-group>
      <button type="button" data-after>After disabled group</button>
    </div>
  `);
  const group = getGroup(wrapper);
  const [a, b, c] = getRadios(group);
  const before = wrapper.querySelector<HTMLButtonElement>('[data-before]')!;
  const after = wrapper.querySelector<HTMLButtonElement>('[data-after]')!;

  expect(group.disabled).toBe(false);
  expect(group.matches(':state(disabled)')).toBe(false);
  expect(getComputedStyle(group).getPropertyValue('--disabled-state').trim()).toBe('off');
  expect(a!.disabled).toBe(false);
  expect(b!.disabled).toBe(true);
  expect(c!.disabled).toBe(false);

  group.disabled = true;
  expect(group.hasAttribute('disabled')).toBe(true);
  expect(group.disabled).toBe(true);
  expect(group.matches(':state(disabled)')).toBe(true);
  expect(getComputedStyle(group).getPropertyValue('--disabled-state').trim()).toBe('on');
  expect(a!.matches(':disabled')).toBe(true);
  expect(b!.matches(':disabled')).toBe(true);
  expect(c!.matches(':disabled')).toBe(true);

  before.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(after);

  const added = document.createElement('input');
  added.type = 'radio';
  added.value = 'added';
  added.setAttribute('aria-label', 'Added while disabled');
  group.append(added);
  await nextMicrotask();
  expect(added.disabled).toBe(true);
  expect(added.hasAttribute('disabled')).toBe(true);

  group.removeAttribute('disabled');
  expect(group.hasAttribute('disabled')).toBe(false);
  expect(group.disabled).toBe(false);
  expect(group.matches(':state(disabled)')).toBe(false);
  expect(getComputedStyle(group).getPropertyValue('--disabled-state').trim()).toBe('off');
  expect(a!.disabled).toBe(false);
  expect(b!.disabled).toBe(true);
  expect(c!.disabled).toBe(false);
  expect(added.disabled).toBe(false);
  expect(added.hasAttribute('disabled')).toBe(false);

  added.disabled = true;
  group.disabled = true;
  expect(added.disabled).toBe(true);
  group.disabled = false;
  expect(added.disabled).toBe(true);
});

test('readonly blocks pointer and keyboard selection while arrows move focus among enabled members', async () => {
  mount<HTMLStyleElement>(`
    <style>
      ngui-radio-group { --readonly-state: off; }
      ngui-radio-group:state(readonly) { --readonly-state: on; }
    </style>
  `);
  const wrapper = mount<HTMLDivElement>(`
    <div>
      <button type="button" data-before>Before read-only group</button>
      <ngui-radio-group readonly aria-label="Read-only choices">
        <input type="radio" value="a" aria-label="A">
        <input type="radio" value="b" aria-label="B" checked>
        <input type="radio" value="c" aria-label="C">
        <input type="radio" value="d" aria-label="D" disabled>
      </ngui-radio-group>
      <button type="button" data-after>After read-only group</button>
    </div>
  `);
  const group = getGroup(wrapper);
  const [a, b, c] = getRadios(group);
  const before = wrapper.querySelector<HTMLButtonElement>('[data-before]')!;

  expect(group.readonly).toBe(true);
  expect(group.hasAttribute('readonly')).toBe(true);
  expect(group.matches(':state(readonly)')).toBe(true);
  expect(getComputedStyle(group).getPropertyValue('--readonly-state').trim()).toBe('on');
  expect(group.hasAttribute('aria-readonly')).toBe(false);
  expect(group.hasAttribute('role')).toBe(false);
  expect(a!.hasAttribute('aria-readonly')).toBe(false);

  let changeCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });

  before.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(b);

  await userEvent.keyboard('{ArrowDown}');
  expect(document.activeElement).toBe(c);
  expect(b!.checked).toBe(true);
  expect(c!.checked).toBe(false);

  await userEvent.keyboard('{ArrowDown}');
  expect(document.activeElement).toBe(a);

  await userEvent.keyboard('{ArrowUp}');
  expect(document.activeElement).toBe(c);

  await userEvent.keyboard('{ArrowLeft}');
  expect(document.activeElement).toBe(b);

  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(c);
  expect(group.value).toBe('b');
  expect(changeCount).toBe(0);

  await userEvent.click(a!);
  expect(b!.checked).toBe(true);
  expect(a!.checked).toBe(false);
  expect(group.value).toBe('b');
  expect(changeCount).toBe(0);

  a!.focus();
  await userEvent.keyboard(' ');
  expect(a!.checked).toBe(false);
  expect(b!.checked).toBe(true);
  expect(changeCount).toBe(0);

  group.readonly = false;
  expect(group.hasAttribute('readonly')).toBe(false);
  expect(group.readonly).toBe(false);
  expect(group.matches(':state(readonly)')).toBe(false);
  expect(getComputedStyle(group).getPropertyValue('--readonly-state').trim()).toBe('off');

  await userEvent.click(a!);
  expect(a!.checked).toBe(true);
  expect(b!.checked).toBe(false);
  expect(group.value).toBe('a');
  expect(changeCount).toBe(1);
});

test('readonly arrows move past members that cannot take focus in both directions', async () => {
  const group = mount<NguiRadioGroupElement>(`
    <ngui-radio-group readonly aria-label="Partly unavailable choices">
      <input type="radio" value="a" aria-label="A" checked>
      <input type="radio" value="hidden" aria-label="Hidden" hidden>
      <input type="radio" value="b" aria-label="B">
      <input type="radio" value="inert" aria-label="Inert" inert>
      <span inert><input type="radio" value="inert-ancestor" aria-label="Inert ancestor"></span>
      <input type="radio" value="invisible" aria-label="Invisible" style="visibility: hidden">
      <input type="radio" value="c" aria-label="C">
      <span style="display: none"><input type="radio" value="undisplayed" aria-label="Undisplayed"></span>
    </ngui-radio-group>
  `);
  const radios = getRadios(group);
  const byValue = (value: string) => radios.find((radio) => radio.value === value)!;
  let changeCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });

  byValue('a').focus();
  for (const [key, expected] of [
    ['ArrowDown', 'b'],
    ['ArrowDown', 'c'],
    ['ArrowDown', 'a'],
    ['ArrowUp', 'c'],
    ['ArrowUp', 'b'],
    ['ArrowUp', 'a'],
    ['ArrowRight', 'b'],
    ['ArrowLeft', 'a'],
  ] as const) {
    await userEvent.keyboard(`{${key}}`);
    expect(document.activeElement).toBe(byValue(expected));
    expect(group.value).toBe('a');
  }
  expect(radios.filter((radio) => radio.checked)).toEqual([byValue('a')]);
  expect(changeCount).toBe(0);
});

test('leaves mixed author names untouched and lets native grouping win', async () => {
  const group = mount<NguiRadioGroupElement>(`
    <ngui-radio-group aria-label="Mixed author names">
      <input type="radio" name="first" value="a" aria-label="A">
      <input type="radio" name="second" value="b" aria-label="B">
      <input type="radio" value="c" aria-label="C">
    </ngui-radio-group>
  `);
  const [a, b, c] = getRadios(group);

  expect(a!.getAttribute('name')).toBe('first');
  expect(b!.getAttribute('name')).toBe('second');
  expect(c!.hasAttribute('name')).toBe(false);
  expect(group.value).toBeNull();

  await userEvent.click(a!);
  await userEvent.click(b!);
  expect(a!.checked).toBe(true);
  expect(b!.checked).toBe(true);
  expect(group.value).toBe('a');

  group.value = 'b';
  expect(a!.checked).toBe(false);
  expect(b!.checked).toBe(true);
  expect(c!.checked).toBe(false);
  expect(group.value).toBe('b');
  expect(a!.getAttribute('name')).toBe('first');
  expect(b!.getAttribute('name')).toBe('second');
  expect(c!.hasAttribute('name')).toBe(false);

  group.value = 'unknown';
  expect(a!.checked).toBe(false);
  expect(b!.checked).toBe(false);
  expect(c!.checked).toBe(false);
  expect(group.value).toBeNull();
});

test('releases owned names when members leave, on disconnect, and when author names appear', async () => {
  const group = mount<NguiRadioGroupElement>(`
    <ngui-radio-group aria-label="Owned names">
      <input type="radio" value="a" aria-label="A">
      <input type="radio" value="b" aria-label="B">
      <input type="radio" value="c" aria-label="C">
    </ngui-radio-group>
  `);
  const [a, b, c] = getRadios(group);
  const assignedName = a!.getAttribute('name');
  expect(assignedName).toBeTruthy();
  expect(b!.getAttribute('name')).toBe(assignedName);
  expect(c!.getAttribute('name')).toBe(assignedName);

  c!.remove();
  await nextMicrotask();
  expect(c!.hasAttribute('name')).toBe(false);
  expect(a!.getAttribute('name')).toBe(assignedName);
  expect(b!.getAttribute('name')).toBe(assignedName);

  group.append(c!);
  await nextMicrotask();
  expect(c!.getAttribute('name')).toBe(assignedName);

  a!.setAttribute('name', 'author-name');
  await nextMicrotask();
  expect(a!.getAttribute('name')).toBe('author-name');
  expect(b!.hasAttribute('name')).toBe(false);
  expect(c!.hasAttribute('name')).toBe(false);

  a!.removeAttribute('name');
  await nextMicrotask();
  const reassignedName = a!.getAttribute('name');
  expect(reassignedName).toBeTruthy();
  expect(b!.getAttribute('name')).toBe(reassignedName);
  expect(c!.getAttribute('name')).toBe(reassignedName);

  group.remove();
  expect(a!.hasAttribute('name')).toBe(false);
  expect(b!.hasAttribute('name')).toBe(false);
  expect(c!.hasAttribute('name')).toBe(false);

  document.body.appendChild(group);
  await nextMicrotask();
  expect(a!.getAttribute('name')).toBeTruthy();
  expect(a!.getAttribute('name')).toBe(b!.getAttribute('name'));
  expect(a!.getAttribute('name')).toBe(c!.getAttribute('name'));
});

test('isolates nested groups for values, names and disabling', async () => {
  const outer = mount<NguiRadioGroupElement>(`
    <ngui-radio-group aria-label="Outer group">
      <input type="radio" value="outer-a" aria-label="Outer A">
      <input type="radio" value="outer-b" aria-label="Outer B">
      <ngui-radio-group aria-label="Inner group">
        <input type="radio" value="inner-a" aria-label="Inner A">
        <input type="radio" value="inner-b" aria-label="Inner B">
      </ngui-radio-group>
      <input type="radio" value="outer-c" aria-label="Outer C">
    </ngui-radio-group>
  `);
  const inner = outer.querySelector('ngui-radio-group');
  if (!(inner instanceof NguiRadioGroupElement)) {
    throw new Error('Expected a nested ngui-radio-group element.');
  }
  const outerInputs = getRadios(outer);
  const innerInputs = getRadios(inner);
  const [outerA, outerB] = outerInputs;
  const [innerA] = innerInputs;

  const outerName = outerA!.getAttribute('name');
  const innerName = innerA!.getAttribute('name');
  expect(outerName).toBeTruthy();
  expect(innerName).toBeTruthy();
  expect(outerName).not.toBe(innerName);
  expect(outerInputs.every((input) => input.getAttribute('name') === outerName)).toBe(true);
  expect(innerInputs.every((input) => input.getAttribute('name') === innerName)).toBe(true);

  expect(outer.value).toBeNull();
  expect(inner.value).toBeNull();

  await userEvent.click(innerA!);
  expect(inner.value).toBe('inner-a');
  expect(outer.value).toBeNull();

  await userEvent.click(outerB!);
  expect(outer.value).toBe('outer-b');
  expect(inner.value).toBe('inner-a');

  outer.value = 'outer-a';
  expect(outer.value).toBe('outer-a');
  expect(outerA!.checked).toBe(true);
  expect(outerB!.checked).toBe(false);
  expect(inner.value).toBe('inner-a');
  expect(innerA!.checked).toBe(true);

  outer.disabled = true;
  expect(outerInputs.every((input) => input.disabled)).toBe(true);
  expect(innerInputs.every((input) => input.disabled)).toBe(false);
  expect(inner.disabled).toBe(false);

  outer.disabled = false;
  expect(outerInputs.every((input) => !input.disabled)).toBe(true);
  expect(inner.disabled).toBe(false);
});

registerLifecycleTests<NguiRadioGroupElement, HTMLInputElement>({
  name: 'ngui-radio-group',
  releasedControlAttributes: ['name'],
  createHost() {
    return document.createElement('ngui-radio-group') as NguiRadioGroupElement;
  },
  createMarkup() {
    const input = document.createElement('input');
    input.type = 'radio';
    input.value = 'lifecycle';
    input.style.appearance = 'none';
    input.style.width = '16px';
    input.style.height = '16px';
    input.setAttribute('aria-label', 'Lifecycle radio');
    return { nodes: [input], control: input };
  },
  createReplacement() {
    const input = document.createElement('input');
    input.type = 'radio';
    input.value = 'lifecycle-replacement';
    input.style.appearance = 'none';
    input.style.width = '16px';
    input.style.height = '16px';
    input.setAttribute('aria-label', 'Lifecycle radio replacement');
    return input;
  },
  async activate(control) {
    await userEvent.click(control);
  },
  readState(host) {
    return {
      value: host.isConnected ? host.value : null,
      disabled: host.disabled,
      hasDisabledState: host.matches(':state(disabled)'),
      readonly: host.readonly,
      hasReadonlyState: host.matches(':state(readonly)'),
    };
  },
});
