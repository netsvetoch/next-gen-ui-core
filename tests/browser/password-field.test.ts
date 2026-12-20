import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiPasswordFieldElement } from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

type AXNodeLike = {
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  properties?: Array<{ name: string; value?: { value?: unknown } }>;
};
type CDPSessionLike = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

const mounted: Element[] = [];
let nextId = 0;

function mount<T extends Element = HTMLElement>(html: string): T {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const root = wrapper.firstElementChild as T;
  document.body.appendChild(root);
  mounted.push(root);
  return root;
}

function field(attributes = ''): string {
  const id = `password-${(nextId += 1)}`;
  return `
    <ngui-password-field ${attributes}>
      <input id="${id}" type="password" name="password" aria-label="Password">
      <button type="button" commandfor="${id}" command="--toggle-reveal">Show password</button>
    </ngui-password-field>
  `;
}

function parts(root: ParentNode & Element) {
  const host = (
    root.matches('ngui-password-field') ? root : root.querySelector('ngui-password-field')
  ) as NguiPasswordFieldElement;
  return {
    host,
    input: host.querySelector('input')!,
    button: host.querySelector('button')!,
  };
}

function countReveals(target: EventTarget): () => number {
  let total = 0;
  target.addEventListener('revealchange', () => {
    total += 1;
  });
  return () => total;
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function expectHidden(
  host: NguiPasswordFieldElement,
  input: HTMLInputElement,
  button: HTMLButtonElement,
): void {
  expect(host.revealed).toBe(false);
  expect(host.matches(':state(revealed)')).toBe(false);
  expect(input.type).toBe('password');
  expect(button.getAttribute('aria-pressed')).toBe('false');
}

async function findToggleNode(name: string, pressed: string): Promise<AXNodeLike> {
  const session = cdp() as unknown as CDPSessionLike;
  await session.send('Accessibility.enable');
  const tree = (await session.send('Page.getFrameTree')) as {
    frameTree?: { childFrames?: Array<{ frame?: { id?: string; name?: string } }> };
  };
  const frames = tree.frameTree?.childFrames ?? [];
  const frameId =
    frames.find(({ frame }) => frame?.name === 'vitest-iframe')?.frame?.id ?? frames[0]?.frame?.id;
  const deadline = performance.now() + 3000;
  while (performance.now() < deadline) {
    const result = (await session.send(
      'Accessibility.getFullAXTree',
      frameId ? { frameId } : {},
    )) as { nodes?: AXNodeLike[] };
    const node = result.nodes?.find(
      (candidate) =>
        !candidate.ignored &&
        candidate.role?.value === 'button' &&
        candidate.name?.value === name &&
        String(candidate.properties?.find((property) => property.name === 'pressed')?.value?.value) ===
          pressed,
    );
    if (node) return node;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`No button named "${name}" with pressed=${pressed} in the accessibility tree.`);
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('reveals and hides with Space, keeping value, selection and focus', async () => {
  const { host, input, button } = parts(mount(field()));
  await userEvent.type(input, 'hunter2');
  input.setSelectionRange(1, 4, 'backward');
  expectHidden(host, input, button);
  expect(button.getAttribute('aria-controls')).toBe(input.id);

  button.focus();
  for (const revealed of [true, false]) {
    await userEvent.keyboard(' ');
    expect(input.type).toBe(revealed ? 'text' : 'password');
    expect(host.matches(':state(revealed)')).toBe(revealed);
    expect(button.getAttribute('aria-pressed')).toBe(String(revealed));
    expect(input.value).toBe('hunter2');
    expect([input.selectionStart, input.selectionEnd, input.selectionDirection]).toEqual([
      1,
      4,
      'backward',
    ]);
    expect(document.activeElement).toBe(button);
  }
});

test('keeps the toggle name stable while its pressed state changes', async () => {
  const { button } = parts(mount(field()));
  await findToggleNode('Show password', 'false');
  await userEvent.click(button);
  await findToggleNode('Show password', 'true');
  expect(button.textContent).toBe('Show password');
});

test('sets visibility from script without events', () => {
  const { host, input, button } = parts(mount(field()));
  const reveals = countReveals(host);

  host.revealed = true;
  expect(host.revealed).toBe(true);
  expect(input.type).toBe('text');
  expect(host.matches(':state(revealed)')).toBe(true);
  expect(button.getAttribute('aria-pressed')).toBe('true');

  host.revealed = false;
  expectHidden(host, input, button);
  expect(reveals()).toBe(0);
});

test('dispatches one synchronized revealchange per user toggle', async () => {
  const root = mount<HTMLDivElement>(`<div>${field()}</div>`);
  const { host, button } = parts(root);
  const seen: boolean[] = [];
  host.addEventListener('revealchange', (event) => {
    expect(event.target).toBe(host);
    seen.push(host.revealed);
  });
  const bubbled = countReveals(root);

  await userEvent.click(button);
  expect(seen).toEqual([true]);
  button.focus();
  await userEvent.keyboard('{Enter}');
  expect(seen).toEqual([true, false]);
  expect(bubbled()).toBe(2);
});

test('hides before a canceled or stopped submission and submits the typed value', async () => {
  const form = mount<HTMLFormElement>(`<form>${field()}<button>Sign in</button></form>`);
  const { host, input, button } = parts(form);
  const submissions: Array<[string, unknown]> = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    event.stopPropagation();
    submissions.push([input.type, new FormData(form).get('password')]);
  });
  await userEvent.type(input, 'hunter2');
  await userEvent.click(button);
  const reveals = countReveals(host);

  await userEvent.click(form.querySelector<HTMLButtonElement>(':scope > button')!);
  expect(submissions).toEqual([['password', 'hunter2']]);
  expectHidden(host, input, button);
  expect(reveals()).toBe(1);

  form.requestSubmit();
  expect(reveals()).toBe(1);
});

test('leaves form.submit() to the author, who hides the password first', () => {
  // A dialog form outside a dialog submits nowhere, so the page stays put.
  const form = mount<HTMLFormElement>(`<form method="dialog">${field()}</form>`);
  const { host, input, button } = parts(form);
  const reveals = countReveals(host);
  let submits = 0;
  form.addEventListener('submit', () => {
    submits += 1;
  });

  host.revealed = true;
  form.submit();
  expect(submits).toBe(0);
  expect(host.revealed).toBe(true);
  expect(input.type).toBe('text');

  host.revealed = false;
  form.submit();
  expectHidden(host, input, button);
  expect(reveals()).toBe(0);
});

test('hides on reset of the owning form only', async () => {
  const root = mount<HTMLDivElement>(
    `<div><form id="owner"></form><form id="other"></form>${field()}</div>`,
  );
  const { host, input, button } = parts(root);
  input.setAttribute('form', 'owner');
  input.value = 'hunter2';
  host.revealed = true;
  const reveals = countReveals(host);

  root.querySelector<HTMLFormElement>('#other')!.reset();
  expect(host.revealed).toBe(true);

  root.querySelector<HTMLFormElement>('#owner')!.reset();
  await nextTask();
  expect(input.value).toBe('');
  expectHidden(host, input, button);
  expect(reveals()).toBe(1);
});

test('releases a revealed input moved out of its host', async () => {
  const root = mount<HTMLDivElement>(`<div>${field()}</div>`);
  const { host, input, button } = parts(root);
  await userEvent.click(button);
  const reveals = countReveals(host);

  root.append(input);
  expect(host.revealed).toBe(false);
  await nextTask();

  expect(input.type).toBe('password');
  expect(host.matches(':state(revealed)')).toBe(false);
  expect(button.hasAttribute('aria-pressed')).toBe(false);
  expect(button.hasAttribute('aria-controls')).toBe(false);
  expect(reveals()).toBe(0);
});

test('hides a replaced input and starts the replacement hidden', async () => {
  const { host, input, button } = parts(mount(field()));
  host.revealed = true;
  const replacement = input.cloneNode() as HTMLInputElement;
  replacement.type = 'password';

  input.replaceWith(replacement);
  await nextTask();

  expect(input.type).toBe('password');
  expectHidden(host, replacement, button);
  await userEvent.click(button);
  expect(replacement.type).toBe('text');
  expect(input.type).toBe('password');
});

test('leaves the input hidden after disconnect and reconnect', () => {
  const root = mount<HTMLDivElement>(`<div>${field()}</div>`);
  const { host, input, button } = parts(root);
  host.revealed = true;

  host.remove();
  expect(input.type).toBe('password');
  expect(host.revealed).toBe(false);
  expect(button.hasAttribute('aria-pressed')).toBe(false);

  root.append(host);
  expectHidden(host, input, button);
});

test('follows an author hiding the input', async () => {
  const { host, input, button } = parts(mount(field()));
  host.revealed = true;

  input.type = 'password';
  await nextTask();

  expectHidden(host, input, button);
});

test('propagates disabled and restores authored states', async () => {
  const { host, input, button } = parts(mount(field('disabled')));
  expect(input.disabled).toBe(true);
  expect(button.disabled).toBe(true);
  button.click();
  expect(host.revealed).toBe(false);

  host.disabled = false;
  expect(input.disabled).toBe(false);
  expect(button.disabled).toBe(false);

  input.disabled = true;
  await nextTask();
  host.disabled = true;
  expect(button.disabled).toBe(true);
  host.disabled = false;
  expect(input.disabled).toBe(true);
  expect(button.disabled).toBe(false);
});

test('ignores buttons that are not direct children and other commands', async () => {
  const root = mount<HTMLDivElement>(`<div>${field()}</div>`);
  const { host, input, button } = parts(root);
  const reveals = countReveals(host);
  const outside = createToggle(input.id);
  root.append(outside);
  const nested = createToggle(input.id);
  const wrapper = document.createElement('span');
  wrapper.append(nested);
  host.append(wrapper);
  const other = createToggle(input.id);
  other.setAttribute('command', '--other');
  host.append(other);
  await nextTask();

  for (const ignored of [outside, nested, other]) {
    await userEvent.click(ignored);
    expectHidden(host, input, button);
    expect(ignored.hasAttribute('aria-pressed')).toBe(false);
    expect(ignored.hasAttribute('aria-controls')).toBe(false);
  }
  expect(reveals()).toBe(0);
});

test('releases a toggle that stops targeting the input', async () => {
  const { button } = parts(mount(field()));

  button.setAttribute('command', '--other');
  await nextTask();

  expect(button.hasAttribute('aria-pressed')).toBe(false);
  expect(button.hasAttribute('aria-controls')).toBe(false);
});

test('replays a revealed write made before upgrade', () => {
  const template = document.createElement('template');
  template.innerHTML = field();
  const host = template.content.querySelector('ngui-password-field') as NguiPasswordFieldElement;
  host.revealed = true;

  document.body.append(host);
  mounted.push(host);

  expect(host.revealed).toBe(true);
  expect(parts(host).input.type).toBe('text');
});

function createToggle(inputId: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('commandfor', inputId);
  button.setAttribute('command', '--toggle-reveal');
  button.textContent = 'Show password';
  return button;
}

registerLifecycleTests<NguiPasswordFieldElement, HTMLButtonElement>({
  name: 'ngui-password-field',
  actionEvent: 'revealchange',
  releasedControlAttributes: ['aria-pressed', 'aria-controls'],
  createHost() {
    return document.createElement('ngui-password-field') as NguiPasswordFieldElement;
  },
  createMarkup() {
    const input = document.createElement('input');
    input.type = 'password';
    input.id = `password-${(nextId += 1)}`;
    input.setAttribute('aria-label', 'Lifecycle password');
    const button = createToggle(input.id);
    return { nodes: [button, input], control: button };
  },
  createReplacement({ host }) {
    return createToggle(host.querySelector('input')!.id);
  },
  async activate(control) {
    await userEvent.click(control);
  },
  readState(host) {
    return { revealed: host.revealed, state: host.matches(':state(revealed)') };
  },
});
