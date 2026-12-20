import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  defineAll,
  NguiCheckboxElement,
  NguiCheckboxGroupElement,
} from '../../src/index.js';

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

function getGroup(root: ParentNode): NguiCheckboxGroupElement {
  const host = root.matches?.('ngui-checkbox-group')
    ? root
    : root.querySelector('ngui-checkbox-group');
  if (!(host instanceof NguiCheckboxGroupElement)) {
    throw new Error('Expected an upgraded ngui-checkbox-group element.');
  }
  return host;
}

function getInput(host: ParentNode): HTMLInputElement {
  const input = host.querySelector('input[type="checkbox"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('Expected a native checkbox input.');
  }
  return input;
}

function getInputs(group: ParentNode): HTMLInputElement[] {
  return Array.from(group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
}

function getCheckbox(parent: ParentNode, selector: string): NguiCheckboxElement {
  const host = parent.querySelector(selector);
  if (!(host instanceof NguiCheckboxElement)) {
    throw new Error(`Expected an upgraded ngui-checkbox for ${selector}.`);
  }
  return host;
}

function nextMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('reads the live value after user input and sees it in a group change listener exactly once', async () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox><input type="checkbox" value="alpha" aria-label="Alpha"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="beta" aria-label="Beta"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="gamma" aria-label="Gamma"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const inputs = getInputs(group);
  let changeCount = 0;
  let valueInListener: string[] | null = null;
  let targetInListener: EventTarget | null = null;

  group.addEventListener('change', (event) => {
    changeCount += 1;
    valueInListener = group.value;
    targetInListener = event.target;
  });

  expect(group.value).toEqual([]);

  await userEvent.click(inputs[1]!);
  expect(group.value).toEqual(['beta']);
  expect(changeCount).toBe(1);
  expect(valueInListener).toEqual(['beta']);
  expect(targetInListener).toBe(inputs[1]);

  await userEvent.click(inputs[0]!);
  expect(group.value).toEqual(['alpha', 'beta']);
  expect(changeCount).toBe(2);
  expect(valueInListener).toEqual(['alpha', 'beta']);

  await userEvent.click(inputs[1]!);
  expect(group.value).toEqual(['alpha']);
  expect(changeCount).toBe(3);
  expect(valueInListener).toEqual(['alpha']);
});

test('sets the value from script silently, ignores unknown values, and updates member host states', () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox><input type="checkbox" value="alpha" aria-label="Alpha"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="beta" aria-label="Beta" checked></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="gamma" aria-label="Gamma"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const inputs = getInputs(group);
  const hosts = Array.from(group.querySelectorAll<NguiCheckboxElement>('ngui-checkbox'));
  let changeCount = 0;
  let inputCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });
  for (const input of inputs) {
    input.addEventListener('change', () => {
      changeCount += 1;
    });
    input.addEventListener('input', () => {
      inputCount += 1;
    });
  }

  group.value = ['gamma', 'unknown'];
  expect(inputs.map((input) => input.checked)).toEqual([false, false, true]);
  expect(group.value).toEqual(['gamma']);
  expect(hosts[1]!.matches(':state(checked)')).toBe(false);
  expect(hosts[2]!.matches(':state(checked)')).toBe(true);
  expect(changeCount).toBe(0);
  expect(inputCount).toBe(0);

  group.value = [];
  expect(inputs.map((input) => input.checked)).toEqual([false, false, false]);
  expect(group.value).toEqual([]);
  expect(hosts.every((host) => !host.matches(':state(checked)'))).toBe(true);
  expect(changeCount).toBe(0);
  expect(inputCount).toBe(0);
});

test('initializes the parent checkbox from markup for none, mixed, all, and disabled members', () => {
  const none = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="None parent"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="None A"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="None B"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const noneParent = getInput(getCheckbox(none, '[parent]'));
  expect(noneParent.checked).toBe(false);
  expect(noneParent.indeterminate).toBe(false);

  const mixed = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="Mixed parent"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="Mixed A" checked></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="Mixed B"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const mixedHost = getCheckbox(mixed, '[parent]');
  const mixedParent = getInput(mixedHost);
  expect(mixedParent.checked).toBe(false);
  expect(mixedParent.indeterminate).toBe(true);
  expect(mixedHost.indeterminate).toBe(true);
  expect(mixedHost.hasAttribute('indeterminate')).toBe(true);
  expect(mixedHost.matches(':state(indeterminate)')).toBe(true);
  expect(mixedHost.matches(':state(checked)')).toBe(false);

  const allWithDisabledUnchecked = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="All parent"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="All A" checked></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="All B" checked></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="c" aria-label="All C" disabled></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const allParent = getInput(getCheckbox(allWithDisabledUnchecked, '[parent]'));
  expect(allParent.checked).toBe(true);
  expect(allParent.indeterminate).toBe(false);

  const onlyDisabledChecked = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="Disabled-only parent"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="Disabled-only A"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="Disabled-only B" disabled checked></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const disabledOnlyParent = getInput(getCheckbox(onlyDisabledChecked, '[parent]'));
  expect(disabledOnlyParent.checked).toBe(false);
  expect(disabledOnlyParent.indeterminate).toBe(false);
});

test('reflects partial selection on the parent and toggles all enabled members from a mixed parent', async () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="Select all"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="A"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="B"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="c" aria-label="C" disabled checked></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const parentHost = getCheckbox(group, '[parent]');
  const parentInput = getInput(parentHost);
  const inputs = getInputs(group);
  const [a, b, c] = inputs.slice(1);

  await userEvent.click(a!);
  expect(a!.checked).toBe(true);
  expect(parentInput.checked).toBe(false);
  expect(parentInput.indeterminate).toBe(true);
  expect(parentHost.checked).toBe(false);
  expect(parentHost.indeterminate).toBe(true);
  expect(parentHost.matches(':state(indeterminate)')).toBe(true);
  expect(parentHost.matches(':state(checked)')).toBe(false);

  const changes: Event[] = [];
  group.addEventListener('change', (event) => {
    changes.push(event);
  });

  await userEvent.click(parentInput);
  expect(a!.checked).toBe(true);
  expect(b!.checked).toBe(true);
  expect(c!.checked).toBe(true);
  expect(parentInput.checked).toBe(true);
  expect(parentInput.indeterminate).toBe(false);
  expect(parentHost.matches(':state(checked)')).toBe(true);
  expect(parentHost.matches(':state(indeterminate)')).toBe(false);
  expect(changes).toHaveLength(1);
  expect(changes[0]!.target).toBe(parentInput);

  changes.length = 0;
  await userEvent.click(parentInput);
  expect(a!.checked).toBe(false);
  expect(b!.checked).toBe(false);
  expect(c!.checked).toBe(true);
  expect(parentInput.checked).toBe(false);
  expect(parentInput.indeterminate).toBe(false);
  expect(parentHost.matches(':state(checked)')).toBe(false);
  expect(parentHost.matches(':state(indeterminate)')).toBe(false);
  expect(changes).toHaveLength(1);
  expect(changes[0]!.target).toBe(parentInput);
});

test('disables members and the parent while disabled, preserves authored disabled state, and disables members added while disabled', async () => {
  mount<HTMLStyleElement>(`
    <style>
      ngui-checkbox-group { --disabled-state: off; }
      ngui-checkbox-group:state(disabled) { --disabled-state: on; }
    </style>
  `);
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="Group parent"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="A"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="B" disabled></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="c" aria-label="C"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const [parentInput, a, b, c] = getInputs(group);

  expect(group.disabled).toBe(false);
  expect(group.matches(':state(disabled)')).toBe(false);
  expect(parentInput!.disabled).toBe(false);
  expect(a!.disabled).toBe(false);
  expect(b!.disabled).toBe(true);
  expect(c!.disabled).toBe(false);

  group.disabled = true;
  expect(group.hasAttribute('disabled')).toBe(true);
  expect(group.disabled).toBe(true);
  expect(group.matches(':state(disabled)')).toBe(true);
  expect(getComputedStyle(group).getPropertyValue('--disabled-state').trim()).toBe('on');
  expect(parentInput!.disabled).toBe(true);
  expect(a!.disabled).toBe(true);
  expect(b!.disabled).toBe(true);
  expect(c!.disabled).toBe(true);

  const addedHost = document.createElement('ngui-checkbox');
  const addedInput = document.createElement('input');
  addedInput.type = 'checkbox';
  addedInput.value = 'added';
  addedInput.setAttribute('aria-label', 'Added while disabled');
  addedHost.append(addedInput);
  group.append(addedHost);
  await nextMicrotask();
  expect(addedInput.disabled).toBe(true);
  expect(addedInput.hasAttribute('disabled')).toBe(true);

  group.removeAttribute('disabled');
  expect(group.disabled).toBe(false);
  expect(group.matches(':state(disabled)')).toBe(false);
  expect(getComputedStyle(group).getPropertyValue('--disabled-state').trim()).toBe('off');
  expect(parentInput!.disabled).toBe(false);
  expect(a!.disabled).toBe(false);
  expect(b!.disabled).toBe(true);
  expect(c!.disabled).toBe(false);
  expect(addedInput.disabled).toBe(false);
  expect(addedInput.hasAttribute('disabled')).toBe(false);

  addedInput.disabled = true;
  expect(addedInput.disabled).toBe(true);
  group.disabled = true;
  expect(addedInput.disabled).toBe(true);
  group.disabled = false;
  expect(addedInput.disabled).toBe(true);
});

const TWO_CHECKED_MEMBERS = `
  <ngui-checkbox-group>
    <ngui-checkbox parent><input type="checkbox" aria-label="All"></ngui-checkbox>
    <ngui-checkbox><input type="checkbox" value="a" aria-label="A" checked></ngui-checkbox>
    <ngui-checkbox><input type="checkbox" value="b" aria-label="B" checked></ngui-checkbox>
  </ngui-checkbox-group>
`;

test('recalculates the parent when an enclosing fieldset is disabled or enabled', async () => {
  const outer = mount<HTMLFieldSetElement>(`
    <fieldset disabled><fieldset>${TWO_CHECKED_MEMBERS}</fieldset></fieldset>
  `);
  const inner = outer.querySelector('fieldset')!;
  const group = getGroup(outer);
  const parent = getCheckbox(group, '[parent]');
  const parentState = () => [parent.checked, parent.indeterminate];

  expect(parentState()).toEqual([false, false]);

  // Each fieldset in turn, with the other one enabled.
  for (const fieldset of [outer, inner]) {
    fieldset.disabled = false;
    await nextMicrotask();
    expect(parentState()).toEqual([true, false]);

    fieldset.disabled = true;
    await nextMicrotask();
    expect(parentState()).toEqual([false, false]);
    expect(group.value).toEqual(['a', 'b']);

    fieldset.disabled = false;
    await nextMicrotask();
    expect(parentState()).toEqual([true, false]);
  }

  await userEvent.click(getInput(parent));
  expect(group.value).toEqual([]);
  expect(parentState()).toEqual([false, false]);
});

test('recalculates the parent when a new legend moves the group into a disabled fieldset body', async () => {
  const fieldset = mount<HTMLFieldSetElement>(`
    <fieldset disabled><legend>${TWO_CHECKED_MEMBERS}</legend></fieldset>
  `);
  const parent = getCheckbox(fieldset, '[parent]');
  expect(parent.checked).toBe(true);

  fieldset.prepend(document.createElement('legend'));
  await nextMicrotask();
  expect(parent.checked).toBe(false);
});

test('takes the bulk action from the writable selection when the parent is not yet recalculated', () => {
  const fieldset = mount<HTMLFieldSetElement>(`
    <fieldset disabled>${TWO_CHECKED_MEMBERS}</fieldset>
  `);
  const group = getGroup(fieldset);
  const parent = getCheckbox(group, '[parent]');

  // No await: the click arrives before any observer has run.
  fieldset.disabled = false;
  getInput(parent).click();

  expect(group.value).toEqual([]);
  expect([parent.checked, parent.indeterminate]).toEqual([false, false]);
});

test('clears the parent while the group is disabled and restores it for the first click', async () => {
  const group = mount<NguiCheckboxGroupElement>(TWO_CHECKED_MEMBERS);
  const parent = getCheckbox(group, '[parent]');
  const parentState = () => [parent.checked, parent.indeterminate];

  group.disabled = true;
  expect(parentState()).toEqual([false, false]);
  expect(group.value).toEqual(['a', 'b']);

  group.disabled = false;
  expect(parentState()).toEqual([true, false]);

  await userEvent.click(getInput(parent));
  expect(group.value).toEqual([]);
  expect(parentState()).toEqual([false, false]);
});

test('isolates nested groups for values, parents, and disabling', async () => {
  const outer = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent data-outer-parent><input type="checkbox" aria-label="Outer parent"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="outer-a" aria-label="Outer A"></ngui-checkbox>
      <ngui-checkbox-group>
        <ngui-checkbox parent><input type="checkbox" aria-label="Inner parent"></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="inner-a" aria-label="Inner A"></ngui-checkbox>
      </ngui-checkbox-group>
      <ngui-checkbox><input type="checkbox" value="outer-b" aria-label="Outer B"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const inner = outer.querySelector('ngui-checkbox-group');
  if (!(inner instanceof NguiCheckboxGroupElement)) {
    throw new Error('Expected a nested ngui-checkbox-group element.');
  }
  const outerParentHost = getCheckbox(outer, 'ngui-checkbox[data-outer-parent]');
  const innerParentHost = getCheckbox(inner, 'ngui-checkbox[parent]');
  const outerParentInput = getInput(outerParentHost);
  const innerParentInput = getInput(innerParentHost);
  const innerInput = getInput(getCheckbox(inner, 'ngui-checkbox:not([parent])'));
  const outerA = outer.querySelector<HTMLInputElement>('input[value="outer-a"]')!;
  const outerB = outer.querySelector<HTMLInputElement>('input[value="outer-b"]')!;

  expect(outer.value).toEqual([]);
  expect(inner.value).toEqual([]);

  await userEvent.click(innerInput);
  expect(inner.value).toEqual(['inner-a']);
  expect(outer.value).toEqual([]);
  expect(innerParentInput.checked).toBe(true);
  expect(innerParentInput.indeterminate).toBe(false);
  expect(outerParentInput.checked).toBe(false);
  expect(outerParentInput.indeterminate).toBe(false);

  await userEvent.click(outerB);
  expect(outer.value).toEqual(['outer-b']);
  expect(inner.value).toEqual(['inner-a']);
  expect(outerParentInput.checked).toBe(false);
  expect(outerParentInput.indeterminate).toBe(true);
  expect(innerParentInput.checked).toBe(true);

  outer.value = ['outer-a'];
  expect(outer.value).toEqual(['outer-a']);
  expect(inner.value).toEqual(['inner-a']);
  expect(outerA.checked).toBe(true);
  expect(outerB.checked).toBe(false);
  expect(innerInput.checked).toBe(true);

  outer.disabled = true;
  expect(outerA.disabled).toBe(true);
  expect(outerB.disabled).toBe(true);
  expect(outerParentInput.disabled).toBe(true);
  expect(innerInput.disabled).toBe(false);
  expect(innerParentInput.disabled).toBe(false);
  outer.disabled = false;
  expect(outerA.disabled).toBe(false);
  expect(innerInput.disabled).toBe(false);
});

test('returns duplicate member values in document order and checks every matching member from script', async () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox><input type="checkbox" value="dup" aria-label="First dup" checked></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="other" aria-label="Other"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="dup" aria-label="Second dup" checked></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const inputs = getInputs(group);

  expect(group.value).toEqual(['dup', 'dup']);

  group.value = ['dup'];
  expect(inputs.map((input) => input.checked)).toEqual([true, false, true]);
  expect(group.value).toEqual(['dup', 'dup']);

  group.value = ['other'];
  expect(inputs.map((input) => input.checked)).toEqual([false, true, false]);
  expect(group.value).toEqual(['other']);

  group.value = ['dup', 'other'];
  expect(inputs.map((input) => input.checked)).toEqual([true, true, true]);
  expect(group.value).toEqual(['dup', 'other', 'dup']);
});

test('settled parent state is visible to bubble listeners on the member and the group', async () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="Bubble parent"></ngui-checkbox>
      <ngui-checkbox data-member><input type="checkbox" value="a" aria-label="Bubble A"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="Bubble B"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const parentHost = getCheckbox(group, '[parent]');
  const memberHost = getCheckbox(group, '[data-member]');
  const memberInput = getInput(memberHost);
  const snapshots: Array<{
    where: string;
    parentChecked: boolean;
    parentIndeterminate: boolean;
    parentState: boolean;
    value: string[];
  }> = [];

  const record = (where: string) => () => {
    snapshots.push({
      where,
      parentChecked: parentHost.checked,
      parentIndeterminate: parentHost.indeterminate,
      parentState: parentHost.matches(':state(indeterminate)'),
      value: group.value,
    });
  };
  memberHost.addEventListener('change', record('member'));
  group.addEventListener('change', record('group'));

  await userEvent.click(memberInput);
  expect(snapshots).toEqual([
    {
      where: 'member',
      parentChecked: false,
      parentIndeterminate: true,
      parentState: true,
      value: ['a'],
    },
    {
      where: 'group',
      parentChecked: false,
      parentIndeterminate: true,
      parentState: true,
      value: ['a'],
    },
  ]);
});

test('resyncs the parent after a native form reset', async () => {
  const form = mount<HTMLFormElement>(`
    <form>
      <ngui-checkbox-group>
        <ngui-checkbox parent><input type="checkbox" aria-label="Reset parent"></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="a" aria-label="Reset A" checked></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="b" aria-label="Reset B"></ngui-checkbox>
      </ngui-checkbox-group>
      <button type="submit">Submit</button>
    </form>
  `);
  const group = getGroup(form);
  const parentHost = getCheckbox(group, '[parent]');
  const parentInput = getInput(parentHost);
  const inputs = getInputs(group).slice(1);

  expect(parentInput.checked).toBe(false);
  expect(parentInput.indeterminate).toBe(true);
  expect(group.value).toEqual(['a']);

  await userEvent.click(inputs[1]!);
  expect(group.value).toEqual(['a', 'b']);
  expect(parentInput.checked).toBe(true);
  expect(parentInput.indeterminate).toBe(false);

  form.reset();
  await nextMicrotask();

  expect(group.value).toEqual(['a']);
  expect(parentInput.checked).toBe(false);
  expect(parentInput.indeterminate).toBe(true);
  expect(parentHost.matches(':state(indeterminate)')).toBe(true);
});

test('resyncs the parent after a form reset when member inputs are linked through the form attribute', async () => {
  const container = mount<HTMLDivElement>(`
    <div>
      <form id="external-checkbox-group-form">
        <button type="submit">Submit</button>
      </form>
      <ngui-checkbox-group>
        <ngui-checkbox parent><input type="checkbox" aria-label="External reset parent" form="external-checkbox-group-form"></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="a" aria-label="External reset A" form="external-checkbox-group-form" checked></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="b" aria-label="External reset B" form="external-checkbox-group-form"></ngui-checkbox>
      </ngui-checkbox-group>
    </div>
  `);
  const form = container.querySelector('form')!;
  const group = getGroup(container);
  const parentHost = getCheckbox(group, '[parent]');
  const parentInput = getInput(parentHost);
  const inputs = getInputs(group).slice(1);

  await userEvent.click(inputs[1]!);
  expect(group.value).toEqual(['a', 'b']);
  expect(parentInput.checked).toBe(true);
  expect(parentInput.indeterminate).toBe(false);

  form.reset();
  await nextMicrotask();

  expect(group.value).toEqual(['a']);
  expect(parentInput.checked).toBe(false);
  expect(parentInput.indeterminate).toBe(true);
  expect(parentHost.matches(':state(indeterminate)')).toBe(true);
});

test('resyncs the parent after resetting any of the forms that own a member', async () => {
  const container = mount<HTMLDivElement>(`
    <div>
      <form id="first-owner-form"></form>
      <form id="second-owner-form"></form>
      <ngui-checkbox-group>
        <ngui-checkbox parent><input type="checkbox" aria-label="Multi-owner parent"></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="a" aria-label="First owner" form="first-owner-form"></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="b" aria-label="Second owner" form="second-owner-form"></ngui-checkbox>
      </ngui-checkbox-group>
    </div>
  `);
  const [first, second] = Array.from(container.querySelectorAll('form'));
  const group = getGroup(container);
  const parent = getCheckbox(group, '[parent]');
  const parentState = () => [parent.checked, parent.indeterminate];

  for (const form of [second!, first!]) {
    group.value = ['a', 'b'];
    expect(parentState()).toEqual([true, false]);

    form.reset();
    await nextMicrotask();

    expect(group.value).toEqual([form === first ? 'b' : 'a']);
    expect(parentState()).toEqual([false, true]);
  }
});

test('resyncs after resetting a form that is inserted or replaced after connection', async () => {
  const container = mount<HTMLDivElement>(`
    <div>
      <ngui-checkbox-group>
        <ngui-checkbox parent><input type="checkbox" aria-label="Late parent"></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="a" aria-label="Late A" form="late-owner-form"></ngui-checkbox>
        <ngui-checkbox><input type="checkbox" value="b" aria-label="Late B" form="late-owner-form"></ngui-checkbox>
      </ngui-checkbox-group>
    </div>
  `);
  const group = getGroup(container);
  const parent = getCheckbox(group, '[parent]');
  const members = Array.from(
    group.querySelectorAll<NguiCheckboxElement>('ngui-checkbox:not([parent])'),
  );

  for (const attempt of ['inserted', 'replaced']) {
    container.querySelector('form')?.remove();
    const form = document.createElement('form');
    form.id = 'late-owner-form';
    container.prepend(form);
    group.value = ['a', 'b'];
    expect(parent.checked, attempt).toBe(true);

    form.reset();
    await nextMicrotask();

    expect(group.value, attempt).toEqual([]);
    expect([parent.checked, parent.indeterminate], attempt).toEqual([false, false]);
    for (const host of [parent, ...members]) {
      expect(host.matches(':state(checked)'), attempt).toBe(false);
    }
  }
});

test('resyncs after a reset inside a shadow root', async () => {
  const container = mount<HTMLDivElement>('<div></div>');
  const root = container.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="Shadow parent" form="shadow-owner-form"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="Shadow A" form="shadow-owner-form"></ngui-checkbox>
    </ngui-checkbox-group>
    <form id="shadow-owner-form"></form>
  `;
  const group = getGroup(root);
  const parent = getCheckbox(group, '[parent]');
  group.value = ['a'];
  expect(parent.checked).toBe(true);

  root.querySelector('form')!.reset();
  await nextMicrotask();

  expect(parent.checked).toBe(false);
  expect(parent.matches(':state(checked)')).toBe(false);
});

test('keeps the parent in step with member host checked writes, without events', async () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="All"></ngui-checkbox>
      <ngui-checkbox class="alpha"><input type="checkbox" value="alpha" aria-label="Alpha"></ngui-checkbox>
      <ngui-checkbox class="beta"><input type="checkbox" value="beta" aria-label="Beta"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const parent = getCheckbox(group, '[parent]');
  const alpha = getCheckbox(group, '.alpha');
  const beta = getCheckbox(group, '.beta');
  let changeCount = 0;
  group.addEventListener('change', () => {
    changeCount += 1;
  });
  const parentState = () => [parent.checked, parent.indeterminate];

  expect(parentState()).toEqual([false, false]);

  alpha.checked = true;
  expect(parentState()).toEqual([false, true]);
  expect(parent.matches(':state(indeterminate)')).toBe(true);

  beta.checked = true;
  expect(parentState()).toEqual([true, false]);
  expect(parent.matches(':state(checked)')).toBe(true);
  expect(changeCount).toBe(0);

  await userEvent.click(getInput(parent));
  expect(group.value).toEqual([]);
  expect(parentState()).toEqual([false, false]);
  expect(changeCount).toBe(1);
});

test('leaves read-only members alone and derives the parent from writable members', async () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="Mixed all"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="Writable A"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="Writable B"></ngui-checkbox>
      <ngui-checkbox readonly><input type="checkbox" value="locked-off" aria-label="Locked off"></ngui-checkbox>
      <ngui-checkbox readonly><input type="checkbox" value="locked-on" aria-label="Locked on" checked></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="off" aria-label="Disabled off" disabled></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="on" aria-label="Disabled on" checked disabled></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const parent = getCheckbox(group, '[parent]');
  const parentState = () => [parent.checked, parent.indeterminate];
  const lockedMixed = getCheckbox(group, '[readonly]');
  const lockedMixedState = () => [
    getInput(lockedMixed).indeterminate,
    lockedMixed.matches(':state(indeterminate)'),
  ];
  lockedMixed.indeterminate = true;

  expect(parentState()).toEqual([false, false]);
  expect(lockedMixedState()).toEqual([true, true]);

  await userEvent.click(getInput(parent));
  expect(group.value).toEqual(['a', 'b', 'locked-on', 'on']);
  expect(parentState()).toEqual([true, false]);
  expect(lockedMixedState()).toEqual([true, true]);

  await userEvent.click(getInput(parent));
  expect(group.value).toEqual(['locked-on', 'on']);
  expect(parentState()).toEqual([false, false]);
  expect(lockedMixedState()).toEqual([true, true]);

  // Script writes are not user changes, so they still reach read-only members.
  group.value = ['a', 'locked-off'];
  expect(group.value).toEqual(['a', 'locked-off']);
  expect(parentState()).toEqual([false, true]);
});

test('recalculates the parent when a member gains or loses read-only', async () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="Toggle all"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="Checked A" checked></ngui-checkbox>
      <ngui-checkbox class="beta"><input type="checkbox" value="b" aria-label="Unchecked B"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const parent = getCheckbox(group, '[parent]');
  const beta = getCheckbox(group, '.beta');

  expect(parent.indeterminate).toBe(true);

  beta.readonly = true;
  await nextMicrotask();
  expect([parent.checked, parent.indeterminate]).toEqual([true, false]);

  beta.readonly = false;
  await nextMicrotask();
  expect([parent.checked, parent.indeterminate]).toEqual([false, true]);
});

test('recalculates the parent after `checked` attribute changes on pristine and edited members', async () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox parent><input type="checkbox" aria-label="All"></ngui-checkbox>
      <ngui-checkbox data-a><input type="checkbox" value="a" aria-label="A"></ngui-checkbox>
      <ngui-checkbox data-b><input type="checkbox" value="b" aria-label="B"></ngui-checkbox>
    </ngui-checkbox-group>
  `);
  const parent = getCheckbox(group, '[parent]');
  const a = getCheckbox(group, '[data-a]');
  const b = getCheckbox(group, '[data-b]');

  getInput(a).setAttribute('checked', '');
  await nextMicrotask();
  expect(a.matches(':state(checked)')).toBe(true);
  expect(parent.indeterminate).toBe(true);

  getInput(b).setAttribute('checked', '');
  await nextMicrotask();
  expect(parent.matches(':state(checked)')).toBe(true);
  expect(parent.indeterminate).toBe(false);

  b.checked = false;
  getInput(b).removeAttribute('checked');
  getInput(b).setAttribute('checked', '');
  await nextMicrotask();
  expect(b.matches(':state(checked)')).toBe(false);
  expect(parent.indeterminate).toBe(true);
});

test('selects every value from a one-shot iterator assigned from script', () => {
  const group = mount<NguiCheckboxGroupElement>(`
    <ngui-checkbox-group>
      <ngui-checkbox><input type="checkbox" value="a" aria-label="A"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="b" aria-label="B"></ngui-checkbox>
      <ngui-checkbox><input type="checkbox" value="c" aria-label="C"></ngui-checkbox>
    </ngui-checkbox-group>
  `);

  group.value = ['a', 'b'].values();
  expect(group.value).toEqual(['a', 'b']);
});
