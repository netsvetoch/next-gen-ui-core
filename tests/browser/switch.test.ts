import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiSwitchElement } from '../../src/index.js';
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

function getSwitch(root: ParentNode): NguiSwitchElement {
  const host = root.matches?.('ngui-switch') ? root : root.querySelector('ngui-switch');
  if (!(host instanceof NguiSwitchElement)) {
    throw new Error('Expected an upgraded ngui-switch element.');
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

test('initializes as a named switch in the on state with :state(checked) and no mixed state', async () => {
  mount<HTMLStyleElement>(`
    <style>
      ngui-switch { --checked-state: off; --mixed-state: off; --readonly-state: off; }
      ngui-switch:state(checked) { --checked-state: on; }
      ngui-switch:state(indeterminate) { --mixed-state: on; }
      ngui-switch:state(readonly) { --readonly-state: on; }
    </style>
  `);
  const root = mount<HTMLDivElement>(`
    <div>
      <label for="switch-notifications">Notifications</label>
      <ngui-switch>
        <input id="switch-notifications" type="checkbox" checked>
      </ngui-switch>
    </div>
  `);
  const host = getSwitch(root);
  const input = getInput(host);

  expect(host.checked).toBe(true);
  expect(host.readonly).toBe(false);
  expect(input.checked).toBe(true);
  expect(input.indeterminate).toBe(false);
  expect(input.getAttribute('role')).toBe('switch');
  expect(host.hasAttribute('role')).toBe(false);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(host.matches(':state(indeterminate)')).toBe(false);
  expect(host.matches(':state(readonly)')).toBe(false);
  expect(getComputedStyle(host).getPropertyValue('--checked-state').trim()).toBe('on');
  expect(getComputedStyle(host).getPropertyValue('--mixed-state').trim()).toBe('off');
  expect(getComputedStyle(host).getPropertyValue('--readonly-state').trim()).toBe('off');

  const node = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'switch' && candidate.name?.value === 'Notifications',
    'the switch named Notifications',
  );
  expect(axProperty(node, 'checked')).toBe('true');
});

test('never reports a mixed state even when the host has an indeterminate attribute', async () => {
  mount<HTMLStyleElement>(`
    <style>
      ngui-switch { --mixed-state: off; }
      ngui-switch:state(indeterminate) { --mixed-state: on; }
    </style>
  `);
  const host = mount<NguiSwitchElement>(`
    <ngui-switch indeterminate>
      <input type="checkbox" aria-label="Never mixed switch">
    </ngui-switch>
  `);
  const input = getInput(host);

  expect(input.indeterminate).toBe(false);
  expect(host.matches(':state(indeterminate)')).toBe(false);
  expect(getComputedStyle(host).getPropertyValue('--mixed-state').trim()).toBe('off');

  const node = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'switch' && candidate.name?.value === 'Never mixed switch',
    'the switch named Never mixed switch',
  );
  expect(axProperty(node, 'checked')).toBe('false');

  // No event follows the write, so nothing would resynchronize it.
  input.indeterminate = true;
  expect(input.indeterminate).toBe(false);
  expect(input.matches(':indeterminate')).toBe(false);
  expect(host.matches(':state(indeterminate)')).toBe(false);
  const written = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'switch' && candidate.name?.value === 'Never mixed switch',
    'the switch named Never mixed switch after a direct write',
  );
  expect(axProperty(written, 'checked')).toBe('false');
});

test('clears a mixed state set before upgrade and releases the input when the switch lets go', async () => {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.indeterminate = true;
  const first = document.createElement('ngui-switch');
  first.append(input);
  mount('<div></div>').append(first);
  expect(input.matches(':indeterminate')).toBe(false);

  // The next switch binds before the first one has observed the move.
  const second = document.createElement('ngui-switch');
  second.append(input);
  mount('<div></div>').append(second);
  await nextMicrotask();
  input.indeterminate = true;
  expect(input.matches(':indeterminate')).toBe(false);

  // A checkbox taking the input over gets the native property back at once.
  const checkbox = document.createElement('ngui-checkbox');
  checkbox.setAttribute('indeterminate', '');
  checkbox.append(input);
  mount('<div></div>').append(checkbox);
  expect(input.matches(':indeterminate')).toBe(true);
  await nextMicrotask();
  expect(input.indeterminate).toBe(true);

  checkbox.remove();
  second.append(input);
  await nextMicrotask();
  expect(input.matches(':indeterminate')).toBe(false);
  second.remove();
  input.indeterminate = true;
  expect(input.matches(':indeterminate')).toBe(true);
});

test('keeps an author-provided role and does not release it', async () => {
  const host = mount<NguiSwitchElement>(`
    <ngui-switch>
      <input type="checkbox" role="checkbox" aria-label="Author role switch">
    </ngui-switch>
  `);
  const input = getInput(host);

  expect(input.getAttribute('role')).toBe('checkbox');
  const node = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'checkbox' && candidate.name?.value === 'Author role switch',
    'the checkbox-role switch named Author role switch',
  );
  expect(axProperty(node, 'checked')).toBe('false');

  input.removeAttribute('role');
  await nextMicrotask();
  expect(input.getAttribute('role')).toBe('switch');
  await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'switch' && candidate.name?.value === 'Author role switch',
    'the restored switch role on Author role switch',
  );

  // A later override wins, and removing it restores the default again.
  input.setAttribute('role', 'checkbox');
  await nextMicrotask();
  expect(input.getAttribute('role')).toBe('checkbox');
  input.removeAttribute('role');
  await nextMicrotask();
  expect(input.getAttribute('role')).toBe('switch');

  const replacement = document.createElement('input');
  replacement.type = 'checkbox';
  replacement.setAttribute('role', 'checkbox');
  input.replaceWith(replacement);
  await nextMicrotask();
  expect(input.hasAttribute('role')).toBe(false);
  expect(replacement.getAttribute('role')).toBe('checkbox');

  // The replacement is observed too, and its authored role survives disconnect.
  replacement.removeAttribute('role');
  await nextMicrotask();
  expect(replacement.getAttribute('role')).toBe('switch');
  replacement.setAttribute('role', 'checkbox');
  await nextMicrotask();
  host.remove();
  expect(replacement.getAttribute('role')).toBe('checkbox');
});

test('releases the default switch role from a replaced input and adds it to the replacement', async () => {
  const host = mount<NguiSwitchElement>(`
    <ngui-switch>
      <input type="checkbox" aria-label="Replaceable switch">
    </ngui-switch>
  `);
  const oldInput = getInput(host);
  expect(oldInput.getAttribute('role')).toBe('switch');

  const replacement = document.createElement('input');
  replacement.type = 'checkbox';
  replacement.checked = true;
  replacement.setAttribute('aria-label', 'Replacement switch');
  oldInput.replaceWith(replacement);
  await nextMicrotask();

  expect(oldInput.hasAttribute('role')).toBe(false);
  expect(replacement.getAttribute('role')).toBe('switch');
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
});

test('script writes to checked and readonly synchronize silently', async () => {
  const host = mount<NguiSwitchElement>(`
    <ngui-switch>
      <input type="checkbox" checked aria-label="Write switch state from script">
    </ngui-switch>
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
  expect(input.checked).toBe(false);
  expect(host.checked).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);

  host.checked = true;
  expect(input.checked).toBe(true);
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);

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
      candidate.role?.value === 'switch' &&
      candidate.name?.value === 'Write switch state from script',
    'the switch named Write switch state from script',
  );
  expect(axProperty(node, 'checked')).toBe('true');
});

test('resyncs host checked state when an author cancels a click', async () => {
  const host = mount<NguiSwitchElement>(`
    <ngui-switch>
      <input type="checkbox" aria-label="Author-canceled switch">
    </ngui-switch>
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

test('Space and pointer activation toggle the switch once with the native input change event', async () => {
  for (const activation of ['click', 'space'] as const) {
    const host = mount<NguiSwitchElement>(`
      <ngui-switch>
        <input type="checkbox" aria-label="Activate switch ${activation}">
      </ngui-switch>
    `);
    const input = getInput(host);
    let inputChanges = 0;
    let hostChanges = 0;
    let hostChangeTarget: EventTarget | null = null;
    let hostChangeBubbles = false;

    input.addEventListener('change', () => {
      inputChanges += 1;
    });
    host.addEventListener('change', (event) => {
      hostChanges += 1;
      hostChangeTarget = event.target;
      hostChangeBubbles = event.bubbles;
      expect(host.checked).toBe(true);
      expect(host.matches(':state(checked)')).toBe(true);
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
    expect(host.matches(':state(checked)')).toBe(true);
    expect(inputChanges).toBe(1);
    expect(hostChanges).toBe(1);
    expect(hostChangeTarget).toBe(input);
    expect(hostChangeBubbles).toBe(true);

    const node = await waitForAxNode(
      (candidate) =>
        candidate.role?.value === 'switch' &&
        candidate.name?.value === `Activate switch ${activation}`,
      `the switch named Activate switch ${activation}`,
    );
    expect(axProperty(node, 'checked')).toBe('true');
  }
});

test('read-only blocks pointer, Space, and label activation while staying focusable, submittable, and reported as read-only', async () => {
  const form = mount<HTMLFormElement>(`
    <form>
      <label for="readonly-switch">Read-only setting</label>
      <ngui-switch readonly>
        <input id="readonly-switch" type="checkbox" name="setting" value="on" checked>
      </ngui-switch>
      <button type="submit">Submit</button>
    </form>
  `);
  const host = getSwitch(form);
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
  expect(new FormData(form).getAll('setting')).toEqual(['on']);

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

  const node = await waitForAxNode(
    (candidate) =>
      candidate.role?.value === 'switch' && candidate.name?.value === 'Read-only setting',
    'the read-only switch named Read-only setting',
  );
  expect(axProperty(node, 'checked')).toBe('true');

  host.readonly = false;
  expect(host.hasAttribute('readonly')).toBe(false);
  expect(host.matches(':state(readonly)')).toBe(false);
  expect(input.hasAttribute('aria-readonly')).toBe(false);

  await userEvent.click(input);
  expect(input.checked).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);
  expect(changeCount).toBe(1);
});

test('restores an author-provided aria-readonly value when read-only is removed', () => {
  const host = mount<NguiSwitchElement>(`
    <ngui-switch>
      <input type="checkbox" aria-readonly="false" aria-label="Author aria readonly switch">
    </ngui-switch>
  `);
  const input = getInput(host);
  expect(input.getAttribute('aria-readonly')).toBe('false');

  host.setAttribute('readonly', '');
  expect(input.getAttribute('aria-readonly')).toBe('true');

  host.removeAttribute('readonly');
  expect(input.getAttribute('aria-readonly')).toBe('false');
});

test('submits only the native checked value and resyncs host states after form reset', async () => {
  const form = mount<HTMLFormElement>(`
    <form>
      <label>
        <ngui-switch>
          <input type="checkbox" name="updates" value="yes" checked>
        </ngui-switch>
        Updates
      </label>
      <button type="submit">Submit</button>
    </form>
  `);
  const host = getSwitch(form);
  const input = getInput(host);

  expect(new FormData(form).getAll('updates')).toEqual(['yes']);
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);

  await userEvent.click(input);
  expect(input.checked).toBe(false);
  expect(host.checked).toBe(false);
  expect(host.matches(':state(checked)')).toBe(false);
  expect(new FormData(form).getAll('updates')).toEqual([]);

  await userEvent.click(input);
  expect(new FormData(form).getAll('updates')).toEqual(['yes']);

  await userEvent.click(input);
  expect(new FormData(form).getAll('updates')).toEqual([]);
  form.reset();
  await nextMicrotask();

  expect(input.checked).toBe(true);
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
  expect(new FormData(form).getAll('updates')).toEqual(['yes']);
});

test('direct input writes stay stale until the next change event resyncs host state', () => {
  const host = mount<NguiSwitchElement>(`
    <ngui-switch>
      <input type="checkbox" aria-label="Direct switch write">
    </ngui-switch>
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
  const host = mount<NguiSwitchElement>(`
    <ngui-switch readonly>
      <input type="text" aria-label="Text input">
      <div><input type="checkbox" data-nested aria-label="Nested checkbox"></div>
      <input type="checkbox" data-primary aria-label="Primary switch">
      <input type="checkbox" data-secondary aria-label="Secondary checkbox">
    </ngui-switch>
  `);
  const text = host.querySelector<HTMLInputElement>('input[type="text"]')!;
  const nested = host.querySelector<HTMLInputElement>('[data-nested]')!;
  const primary = host.querySelector<HTMLInputElement>('[data-primary]')!;
  const secondary = host.querySelector<HTMLInputElement>('[data-secondary]')!;

  expect(text.hasAttribute('role')).toBe(false);
  expect(text.hasAttribute('aria-readonly')).toBe(false);
  expect(nested.hasAttribute('role')).toBe(false);
  expect(nested.hasAttribute('aria-readonly')).toBe(false);
  expect(primary.getAttribute('role')).toBe('switch');
  expect(primary.getAttribute('aria-readonly')).toBe('true');
  expect(secondary.hasAttribute('role')).toBe(false);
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
  const host = mount<NguiSwitchElement>(`
    <ngui-switch readonly>
      <input type="checkbox" data-first aria-label="First switch">
      <input type="checkbox" data-second checked aria-label="Second switch">
    </ngui-switch>
  `);
  const first = host.querySelector<HTMLInputElement>('[data-first]')!;
  const second = host.querySelector<HTMLInputElement>('[data-second]')!;

  expect(host.checked).toBe(false);
  expect(first.getAttribute('role')).toBe('switch');
  expect(first.getAttribute('aria-readonly')).toBe('true');
  expect(second.hasAttribute('role')).toBe(false);
  expect(second.hasAttribute('aria-readonly')).toBe(false);

  first.setAttribute('type', 'text');
  await nextMicrotask();

  expect(first.hasAttribute('role')).toBe(false);
  expect(first.hasAttribute('aria-readonly')).toBe(false);
  expect(second.getAttribute('role')).toBe('switch');
  expect(second.getAttribute('aria-readonly')).toBe('true');
  expect(host.checked).toBe(true);
  expect(host.matches(':state(checked)')).toBe(true);
});

test('keeps a checked write made right after the input is replaced', async () => {
  const form = mount<HTMLFormElement>(`
    <form>
      <ngui-switch>
        <input type="checkbox" name="replaced" value="yes" aria-label="Replaced switch">
      </ngui-switch>
    </form>
  `);
  const host = form.querySelector<NguiSwitchElement>('ngui-switch')!;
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
    const host = document.createElement('ngui-switch') as NguiSwitchElement;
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

registerLifecycleTests<NguiSwitchElement, HTMLInputElement>({
  name: 'ngui-switch',
  actionEvent: 'change',
  releasedControlAttributes: ['role'],
  createHost() {
    return document.createElement('ngui-switch') as NguiSwitchElement;
  },
  createMarkup() {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.style.appearance = 'none';
    input.style.width = '16px';
    input.style.height = '16px';
    input.setAttribute('aria-label', 'Lifecycle switch');
    return { nodes: [input], control: input };
  },
  createReplacement() {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.style.appearance = 'none';
    input.style.width = '16px';
    input.style.height = '16px';
    input.setAttribute('aria-label', 'Lifecycle switch replacement');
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
      hasIndeterminateState: host.matches(':state(indeterminate)'),
      readonly: host.readonly,
      hasReadonlyState: host.matches(':state(readonly)'),
    };
  },
});

test('follows `checked` attribute changes on pristine and edited inputs', async () => {
  const host = mount<NguiSwitchElement>(`
    <ngui-switch>
      <input type="checkbox" aria-label="Checked attribute">
    </ngui-switch>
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