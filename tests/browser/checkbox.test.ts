import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiCheckboxElement } from '../../src/index.js';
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

function getCheckbox(root: ParentNode): NguiCheckboxElement {
  const host = root.matches?.('ngui-checkbox') ? root : root.querySelector('ngui-checkbox');
  if (!(host instanceof NguiCheckboxElement)) {
    throw new Error('Expected an upgraded ngui-checkbox element.');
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

function nextMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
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

test('initializes checked and mixed state, :state() rules, and accessible mixed state from markup', async () => {
  mount<HTMLStyleElement>(`
    <style>
      ngui-checkbox { --checked-state: off; --mixed-state: off; --readonly-state: off; }
      ngui-checkbox:state(checked) { --checked-state: on; }
      ngui-checkbox:state(indeterminate) { --mixed-state: on; }
      ngui-checkbox:state(readonly) { --readonly-state: on; }
    </style>
  `);
  const host = mount<NguiCheckboxElement>(`
    <ngui-checkbox indeterminate>
      <input type="checkbox" checked aria-label="Accept mixed terms">
    </ngui-checkbox>
  `);
  const input = getInput(host);

  expect(host.checked).toBe(true);
  expect(host.indeterminate).toBe(true);
  expect(host.readonly).toBe(false);
  expect(input.checked).toBe(true);
  expect(input.indeterminate).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(host.matches(':state(indeterminate)')).toBe(true);
  expect(host.matches(':state(readonly)')).toBe(false);
  expect(getComputedStyle(host).getPropertyValue('--checked-state').trim()).toBe('on');
  expect(getComputedStyle(host).getPropertyValue('--mixed-state').trim()).toBe('on');
  expect(getComputedStyle(host).getPropertyValue('--readonly-state').trim()).toBe('off');

  const node = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'checkbox' && candidate.name?.value === 'Accept mixed terms',
    'the checkbox named Accept mixed terms',
  );
  expect(axProperty(node, 'checked')).toBe('mixed');
});

test('script writes to checked, indeterminate, and readonly synchronize silently', async () => {
  const host = mount<NguiCheckboxElement>(`
    <ngui-checkbox indeterminate>
      <input type="checkbox" checked aria-label="Write state from script">
    </ngui-checkbox>
  `);
  const input = getInput(host);
  let inputEvents = 0;
  let changeEvents = 0;
  input.addEventListener('input', () => {
    inputEvents += 1;
  });
  input.addEventListener('change', () => {
    changeEvents += 1;
  });
  host.addEventListener('change', () => {
    changeEvents += 1;
  });

  host.checked = false;
  host.indeterminate = false;
  expect(input.checked).toBe(false);
  expect(input.indeterminate).toBe(false);
  expect(host.checked).toBe(false);
  expect(host.indeterminate).toBe(false);
  expect(host.hasAttribute('indeterminate')).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);
  expect(host.matches(':state(indeterminate)')).toBe(false);
  const unchecked = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'checkbox' &&
      candidate.name?.value === 'Write state from script' &&
      axProperty(candidate, 'checked') === 'false',
    'the silently unchecked checkbox as not checked',
  );
  expect(axProperty(unchecked, 'checked')).toBe('false');

  host.checked = true;
  host.indeterminate = true;
  expect(input.checked).toBe(true);
  expect(input.indeterminate).toBe(true);
  expect(host.hasAttribute('indeterminate')).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(host.matches(':state(indeterminate)')).toBe(true);

  host.removeAttribute('indeterminate');
  expect(input.indeterminate).toBe(false);
  expect(host.matches(':state(indeterminate)')).toBe(false);

  host.readonly = true;
  expect(host.hasAttribute('readonly')).toBe(true);
  expect(host.readonly).toBe(true);
  expect(host.matches(':state(readonly)')).toBe(true);
  expect(input.getAttribute('aria-readonly')).toBe('true');

  host.readonly = false;
  expect(host.hasAttribute('readonly')).toBe(false);
  expect(host.matches(':state(readonly)')).toBe(false);
  expect(input.hasAttribute('aria-readonly')).toBe(false);

  expect(inputEvents).toBe(0);
  expect(changeEvents).toBe(0);

  const node = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'checkbox' &&
      candidate.name?.value === 'Write state from script',
    'the checkbox named Write state from script',
  );
  expect(axProperty(node, 'checked')).toBe('true');
});

test('pointer and Space activation toggle a mixed checkbox once and clear mixed state before change listeners', async () => {
  for (const activation of ['click', 'space'] as const) {
    const host = mount<NguiCheckboxElement>(`
      <ngui-checkbox indeterminate>
        <input type="checkbox" aria-label="Activate mixed ${activation}">
      </ngui-checkbox>
    `);
    const input = getInput(host);
    const snapshots: Array<{
      checked: boolean;
      hostIndeterminate: boolean;
      hasIndeterminateAttribute: boolean;
      stateChecked: boolean;
      stateIndeterminate: boolean;
      target: EventTarget | null;
      bubbles: boolean;
    }> = [];
    let changeCount = 0;

    input.addEventListener('change', () => {
      snapshots.push({
        checked: host.checked,
        hostIndeterminate: host.indeterminate,
        hasIndeterminateAttribute: host.hasAttribute('indeterminate'),
        stateChecked: host.matches(':state(checked)'),
        stateIndeterminate: host.matches(':state(indeterminate)'),
        target: null,
        bubbles: false,
      });
    });
    host.addEventListener('change', (event) => {
      changeCount += 1;
      snapshots.push({
        checked: host.checked,
        hostIndeterminate: host.indeterminate,
        hasIndeterminateAttribute: host.hasAttribute('indeterminate'),
        stateChecked: host.matches(':state(checked)'),
        stateIndeterminate: host.matches(':state(indeterminate)'),
        target: event.target,
        bubbles: event.bubbles,
      });
    });

    if (activation === 'click') {
      await userEvent.click(input);
    } else {
      input.focus();
      await userEvent.keyboard(' ');
    }

    expect(input.checked).toBe(true);
    expect(input.indeterminate).toBe(false);
    expect(host.checked).toBe(true);
    expect(host.indeterminate).toBe(false);
    expect(host.hasAttribute('indeterminate')).toBe(false);
    expect(host.matches(':state(checked)')).toBe(true);
    expect(host.matches(':state(indeterminate)')).toBe(false);
    expect(changeCount).toBe(1);
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]).toEqual({
      checked: true,
      hostIndeterminate: false,
      hasIndeterminateAttribute: false,
      stateChecked: true,
      stateIndeterminate: false,
      target: null,
      bubbles: false,
    });
    expect(snapshots[1]).toEqual({
      checked: true,
      hostIndeterminate: false,
      hasIndeterminateAttribute: false,
      stateChecked: true,
      stateIndeterminate: false,
      target: input,
      bubbles: true,
    });
  }
});

test('resyncs host checked state when an author cancels a click', async () => {
  const host = mount<NguiCheckboxElement>(`
    <ngui-checkbox>
      <input type="checkbox" aria-label="Author-canceled checkbox">
    </ngui-checkbox>
  `);
  const input = getInput(host);
  input.addEventListener('click', (event) => {
    event.preventDefault();
  });

  await userEvent.click(input);
  await nextTask();

  expect(input.checked).toBe(false);
  expect(host.checked).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);

  host.checked = true;
  await userEvent.click(input);
  await nextTask();

  expect(input.checked).toBe(true);
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
});

test('submits only the native checked value and resyncs host states after form reset', async () => {
  const form = mount<HTMLFormElement>(`
    <form>
      <label>
        <ngui-checkbox>
          <input type="checkbox" name="agree" value="yes" checked>
        </ngui-checkbox>
        Agree
      </label>
      <button type="submit">Submit</button>
    </form>
  `);
  const host = getCheckbox(form);
  const input = getInput(host);

  expect(new FormData(form).getAll('agree')).toEqual(['yes']);
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);

  await userEvent.click(input);
  expect(input.checked).toBe(false);
  expect(host.checked).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);
  expect(new FormData(form).getAll('agree')).toEqual([]);

  await userEvent.click(input);
  expect(new FormData(form).getAll('agree')).toEqual(['yes']);

  await userEvent.click(input);
  expect(new FormData(form).getAll('agree')).toEqual([]);
  form.reset();
  await nextMicrotask();

  expect(input.checked).toBe(true);
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(new FormData(form).getAll('agree')).toEqual(['yes']);
});

test('read-only blocks pointer, Space, and label activation while staying focusable, submittable, and read-only to assistive technology', async () => {
  const form = mount<HTMLFormElement>(`
    <form>
      <label for="readonly-choice">Read-only choice</label>
      <ngui-checkbox readonly>
        <input id="readonly-choice" type="checkbox" name="choice" value="on" checked>
      </ngui-checkbox>
      <button type="submit">Submit</button>
    </form>
  `);
  const host = getCheckbox(form);
  const input = getInput(host);
  const label = form.querySelector('label')!;
  let changeCount = 0;
  host.addEventListener('change', () => {
    changeCount += 1;
  });

  expect(host.readonly).toBe(true);
  expect(host.hasAttribute('readonly')).toBe(true);
  expect(host.matches(':state(readonly)')).toBe(true);
  expect(input.getAttribute('aria-readonly')).toBe('true');
  expect(new FormData(form).getAll('choice')).toEqual(['on']);

  input.focus();
  expect(document.activeElement).toBe(input);

  await userEvent.click(input);
  expect(input.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(document.activeElement).toBe(input);
  expect(changeCount).toBe(0);

  await userEvent.keyboard(' ');
  expect(input.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(document.activeElement).toBe(input);
  expect(changeCount).toBe(0);

  await userEvent.click(label);
  expect(input.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(changeCount).toBe(0);

  host.indeterminate = true;
  await userEvent.click(input);
  expect(host.indeterminate).toBe(true);
  expect(input.indeterminate).toBe(true);
  expect(input.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(host.matches(':state(indeterminate)')).toBe(true);
  expect(changeCount).toBe(0);

  host.readonly = false;
  expect(host.hasAttribute('readonly')).toBe(false);
  expect(host.matches(':state(readonly)')).toBe(false);
  expect(input.hasAttribute('aria-readonly')).toBe(false);

  await userEvent.click(input);
  expect(input.checked).toBe(false);
  expect(input.indeterminate).toBe(false);
  expect(host.indeterminate).toBe(false);
  expect(host.hasAttribute('indeterminate')).toBe(false);
  expect(host.matches(':state(indeterminate)')).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);
  expect(changeCount).toBe(1);
});

test('restores an author-provided aria-readonly value when read-only is removed', () => {
  const host = mount<NguiCheckboxElement>(`
    <ngui-checkbox>
      <input type="checkbox" aria-readonly="false" aria-label="Author aria readonly">
    </ngui-checkbox>
  `);
  const input = getInput(host);
  expect(input.getAttribute('aria-readonly')).toBe('false');

  host.setAttribute('readonly', '');
  expect(input.getAttribute('aria-readonly')).toBe('true');

  host.removeAttribute('readonly');
  expect(input.getAttribute('aria-readonly')).toBe('false');
});

test('direct input writes stay stale until the next change event resyncs host state', () => {
  const host = mount<NguiCheckboxElement>(`
    <ngui-checkbox>
      <input type="checkbox" aria-label="Direct input write">
    </ngui-checkbox>
  `);
  const input = getInput(host);

  expect(host.checked).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);

  input.checked = true;
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(false);

  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(host.matches(':state(checked)')).toBe(true);
});

test('only enhances the first direct checkbox input and ignores nested inputs', async () => {
  const host = mount<NguiCheckboxElement>(`
    <ngui-checkbox readonly>
      <input type="text" aria-label="Text input">
      <div><input type="checkbox" data-nested aria-label="Nested checkbox"></div>
      <input type="checkbox" data-primary aria-label="Primary checkbox">
      <input type="checkbox" data-secondary aria-label="Secondary checkbox">
    </ngui-checkbox>
  `);
  const text = host.querySelector<HTMLInputElement>('input[type="text"]')!;
  const nested = host.querySelector<HTMLInputElement>('[data-nested]')!;
  const primary = host.querySelector<HTMLInputElement>('[data-primary]')!;
  const secondary = host.querySelector<HTMLInputElement>('[data-secondary]')!;

  expect(text.hasAttribute('aria-readonly')).toBe(false);
  expect(nested.hasAttribute('aria-readonly')).toBe(false);
  expect(primary.getAttribute('aria-readonly')).toBe('true');
  expect(secondary.hasAttribute('aria-readonly')).toBe(false);
  expect(host.checked).toBe(false);

  host.readonly = false;
  secondary.click();
  expect(secondary.checked).toBe(true);
  expect(host.checked).toBe(false);

  primary.click();
  expect(primary.checked).toBe(true);
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
});

test('rebinds to the next eligible direct checkbox when the first one changes type', async () => {
  const host = mount<NguiCheckboxElement>(`
    <ngui-checkbox readonly>
      <input type="checkbox" data-first aria-label="First checkbox">
      <input type="checkbox" data-second checked aria-label="Second checkbox">
    </ngui-checkbox>
  `);
  const first = host.querySelector<HTMLInputElement>('[data-first]')!;
  const second = host.querySelector<HTMLInputElement>('[data-second]')!;

  expect(host.checked).toBe(false);
  expect(first.getAttribute('aria-readonly')).toBe('true');
  expect(second.hasAttribute('aria-readonly')).toBe(false);

  first.setAttribute('type', 'text');
  await nextMicrotask();

  expect(first.hasAttribute('aria-readonly')).toBe(false);
  expect(second.getAttribute('aria-readonly')).toBe('true');
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
});

test('keeps a checked write made right after the input is replaced', async () => {
  const form = mount<HTMLFormElement>(`
    <form>
      <ngui-checkbox>
        <input type="checkbox" name="replaced" value="yes" aria-label="Replaced checkbox">
      </ngui-checkbox>
    </form>
  `);
  const host = form.querySelector<NguiCheckboxElement>('ngui-checkbox')!;
  const replacement = getInput(host).cloneNode() as HTMLInputElement;
  let events = 0;
  for (const type of ['click', 'input', 'change']) {
    form.addEventListener(type, () => {
      events += 1;
    });
  }

  getInput(host).replaceWith(replacement);
  host.checked = true;

  expect(host.checked).toBe(true);
  expect(replacement.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  await nextMicrotask();
  expect(replacement.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(new FormData(form).getAll('replaced')).toEqual(['yes']);
  expect(events).toBe(0);
});

test('keeps checked writes made on a detached host, with or without its input', async () => {
  for (const hasInput of [true, false]) {
    const form = mount<HTMLFormElement>('<form></form>');
    const host = document.createElement('ngui-checkbox') as NguiCheckboxElement;
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'detached';
    input.value = 'yes';
    let events = 0;
    for (const type of ['click', 'input', 'change']) {
      input.addEventListener(type, () => {
        events += 1;
      });
    }
    if (hasInput) host.append(input);

    host.checked = true;
    expect(host.checked).toBe(true);
    expect(input.checked).toBe(hasInput);

    form.append(host);
    if (!hasInput) host.append(input);
    await nextMicrotask();

    expect(input.checked).toBe(true);
    expect(host.checked).toBe(true);
    expect(host.matches(':state(checked)')).toBe(true);
    expect(new FormData(form).getAll('detached')).toEqual(['yes']);
    expect(events).toBe(0);
  }
});

registerLifecycleTests<NguiCheckboxElement, HTMLInputElement>({
  name: 'ngui-checkbox',
  actionEvent: 'change',
  releasedControlAttributes: ['aria-readonly'],
  createHost() {
    return document.createElement('ngui-checkbox') as NguiCheckboxElement;
  },
  createMarkup() {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.style.appearance = 'none';
    input.style.width = '16px';
    input.style.height = '16px';
    input.setAttribute('aria-label', 'Lifecycle checkbox');
    return { nodes: [input], control: input };
  },
  createReplacement() {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.style.appearance = 'none';
    input.style.width = '16px';
    input.style.height = '16px';
    input.setAttribute('aria-label', 'Lifecycle checkbox replacement');
    return input;
  },
  async activate(control) {
    await userEvent.click(control);
  },
  readState(host) {
    return {
      // A detached host reads its native input, which still toggles on click.
      checked: host.isConnected ? host.checked : undefined,
      hasCheckedState: host.matches(':state(checked)'),
      indeterminate: host.indeterminate,
      hasIndeterminateState: host.matches(':state(indeterminate)'),
      readonly: host.readonly,
      hasReadonlyState: host.matches(':state(readonly)'),
    };
  },
});

test('follows `checked` attribute changes on pristine and edited inputs', async () => {
  const host = mount<NguiCheckboxElement>(`
    <ngui-checkbox>
      <input type="checkbox" aria-label="Checked attribute">
    </ngui-checkbox>
  `);
  const input = getInput(host);

  input.setAttribute('checked', '');
  await nextMicrotask();
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);

  input.removeAttribute('checked');
  await nextMicrotask();
  expect(host.checked).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);

  // Once checkedness is dirty, the attribute no longer drives the live value.
  host.checked = false;
  input.setAttribute('checked', '');
  await nextMicrotask();
  expect(host.checked).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);

  host.checked = true;
  input.removeAttribute('checked');
  await nextMicrotask();
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
});