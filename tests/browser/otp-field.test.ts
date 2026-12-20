import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { defineAll, NguiOtpFieldElement } from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

type CDPSessionLike = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

const mounted: Element[] = [];

function mount(attributes = 'length="6"', input = '', after = ''): {
  form: HTMLFormElement;
  host: NguiOtpFieldElement;
  input: HTMLInputElement;
} {
  const form = document.createElement('form');
  form.innerHTML = `
    <ngui-otp-field ${attributes}>
      <input name="code" aria-label="Code" ${input}>${after}
    </ngui-otp-field>
    <button type="button">Next</button>
  `;
  form.addEventListener('submit', (event) => event.preventDefault());
  document.body.append(form);
  mounted.push(form);
  return {
    form,
    host: form.querySelector('ngui-otp-field') as NguiOtpFieldElement,
    input: form.querySelector('input')!,
  };
}

/** Records the events reaching listeners, with the value and caret they see. */
function record(target: EventTarget, types = ['input', 'change', 'complete', 'submit']): string[] {
  const events: string[] = [];
  for (const type of types) {
    target.addEventListener(type, (event) => {
      const input = (event.target as Element).closest('form')!.querySelector('input')!;
      events.push(`${event.type}:${input.value}@${input.selectionStart}`);
    });
  }
  return events;
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function paste(text: string, into: HTMLInputElement): Promise<void> {
  const source = document.createElement('input');
  source.value = text;
  document.body.append(source);
  mounted.push(source);
  source.select();
  await userEvent.copy();
  into.focus();
  await userEvent.paste();
}

/** Writes a value and reports it as autofill does, without `beforeinput`. */
function autofill(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('applies the length and native hints', async () => {
  const { input } = mount('length="6"', 'required');
  expect(input.maxLength).toBe(6);
  expect(input.minLength).toBe(6);
  expect(input.autocomplete).toBe('one-time-code');
  expect(input.inputMode).toBe('numeric');
  expect(input.pattern).toBe('[0-9]{6}');

  await userEvent.type(input, '123');
  expect(input.validity.valid).toBe(false);
  await userEvent.type(input, '456');
  expect(input.validity.valid).toBe(true);
});

test('follows length and validation changes and keeps author hints', async () => {
  const { host, input } = mount('length="4"', 'autocomplete="off" inputmode="tel" pattern=".*"');
  const plain = mount('length="4"');
  for (const target of [host, plain.host]) {
    target.setAttribute('length', '8');
    target.setAttribute('validation', 'alphanumeric');
  }

  expect(input.maxLength).toBe(8);
  expect([input.autocomplete, input.inputMode, input.pattern]).toEqual(['off', 'tel', '.*']);
  expect(plain.input.inputMode).toBe('text');
  expect(plain.input.pattern).toBe('[A-Za-z0-9]{8}');

  plain.host.setAttribute('validation', 'none');
  expect(plain.input.hasAttribute('inputmode')).toBe(false);
  expect(plain.input.hasAttribute('pattern')).toBe(false);

  plain.input.remove();
  await nextTask();
  expect(plain.input.hasAttribute('maxlength')).toBe(false);
  expect(plain.input.hasAttribute('autocomplete')).toBe(false);
});

test.each([
  ['numeric', 'a1-b 2', '12'],
  ['alpha', 'a1-é B2', 'aB'],
  ['alphanumeric', 'a1-_ B2', 'a1B2'],
  ['none', 'a1-_ B2', 'a1_B2'],
])('filters typed text for %s', async (validation, typed, value) => {
  const { input } = mount(`length="6" validation="${validation}"`);
  await userEvent.type(input, typed);
  expect(input.value).toBe(value);
});

test('pastes a formatted code with one input event', async () => {
  const { form, input } = mount();
  const events = record(form, ['input']);
  await paste('123-456 7', input);
  expect(events).toEqual(['input:123456@6']);
});

test('replaces only the selection and truncates to the space left', async () => {
  const { input } = mount('length="6"', 'value="129"');
  input.focus();
  input.setSelectionRange(1, 2);
  await paste('3 4 5 6 7', input);
  expect(input.value).toBe('134569');
  expect(input.selectionStart).toBe(5);
});

test('leaves the value and caret alone for rejected input', async () => {
  const { form, input } = mount('length="6"', 'value="12"');
  input.focus();
  input.setSelectionRange(1, 1);
  const events = record(form, ['input']);
  await userEvent.keyboard('a');
  await paste(' - ', input);
  expect(input.value).toBe('12');
  expect(input.selectionStart).toBe(1);
  expect(events).toEqual([]);
});

test('keeps the native change event and undo for filtered text', async () => {
  const { form, input } = mount();
  const events = record(form, ['change']);
  await userEvent.type(input, '12');
  await userEvent.tab();
  expect(events).toEqual(['change:12@2']);

  input.focus();
  document.execCommand('undo');
  expect(input.value).not.toBe('12');
});

test('respects a canceled beforeinput', async () => {
  const { input } = mount();
  input.addEventListener('beforeinput', (event) => event.preventDefault());
  await userEvent.type(input, '1');
  expect(input.value).toBe('');
});

test('completes and then submits once', async () => {
  const { form, host, input } = mount('length="3" auto-submit');
  const events = record(form, ['input', 'complete', 'submit']);
  await userEvent.type(input, '12');
  expect(host.matches(':state(complete)')).toBe(false);
  await userEvent.type(input, '3');

  expect(host.matches(':state(complete)')).toBe(true);
  expect(events.slice(2)).toEqual(['input:123@3', 'complete:123@3', 'submit:123@3']);
});

test('completes again after an edit, without submitting unasked', async () => {
  const { form, host, input } = mount('length="3"');
  const events = record(form, ['complete', 'submit']);
  await userEvent.type(input, '123');
  await userEvent.keyboard('{Backspace}');
  expect(host.matches(':state(complete)')).toBe(false);
  await userEvent.keyboard('4');
  expect(host.matches(':state(complete)')).toBe(true);
  expect(events).toEqual(['complete:123@3', 'complete:124@3']);

  input.setSelectionRange(0, 1);
  await userEvent.keyboard('5');
  expect(events).toHaveLength(2);
});

test('runs validation before auto-submitting', async () => {
  const { form, input } = mount('length="3" auto-submit');
  const other = document.createElement('input');
  other.required = true;
  form.append(other);
  const events = record(form, ['submit']);
  await userEvent.type(input, '123');
  expect(events).toEqual([]);
});

test('follows a script write and form reset without events', async () => {
  const { form, host, input } = mount('length="3"', 'value="123"');
  const events = record(form, ['complete']);
  expect(host.matches(':state(complete)')).toBe(true);
  input.value = '1';
  input.focus();
  expect(host.matches(':state(complete)')).toBe(false);
  form.reset();
  await nextTask();
  expect(host.matches(':state(complete)')).toBe(true);
  expect(events).toEqual([]);
});

test('filters dropped text', async () => {
  const { form, host, input } = mount();
  const events = record(form, ['input']);
  const box = input.getBoundingClientRect();
  const frame = window.frameElement!.getBoundingClientRect();
  const scale = frame.width / window.innerWidth;
  const session = cdp() as unknown as CDPSessionLike;
  for (const type of ['dragEnter', 'dragOver', 'drop']) {
    await session.send('Input.dispatchDragEvent', {
      type,
      x: frame.left + (box.left + box.width / 2) * scale,
      y: frame.top + (box.top + box.height / 2) * scale,
      data: { items: [{ mimeType: 'text/plain', data: '123-456' }], dragOperationsMask: 1 },
    });
  }
  await expect.poll(() => input.value).toBe('123456');
  expect(events).toEqual(['input:123456@6']);
  expect(host.matches(':state(complete)')).toBe(true);
});

test('hides disallowed composition text and filters it when composing ends', async () => {
  const { form, input } = mount('length="3"');
  const events = record(form, ['input', 'complete']);
  const session = cdp() as unknown as CDPSessionLike;
  const compose = (text: string) =>
    session.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  input.focus();

  await compose('1');
  await compose('1a');
  expect(input.value).toBe('1a');
  expect(events).toEqual(['input:1@1']);
  await session.send('Input.insertText', { text: '1a2' });
  await expect.poll(() => input.value).toBe('12');
  expect(events).toEqual(['input:1@1', 'input:12@2']);

  events.length = 0;
  await compose('b');
  await session.send('Input.insertText', { text: 'b' });
  await nextTask();
  expect(input.value).toBe('12');
  expect(events).toEqual([]);

  await compose('3');
  await session.send('Input.insertText', { text: '3' });
  await expect.poll(() => events.filter((event) => event.startsWith('complete'))).toEqual([
    'complete:123@3',
  ]);
});

/** A three-digit auto-submit field holding "12", ready to compose the last digit. */
async function mountComposing() {
  const { form, host, input } = mount('length="3" auto-submit');
  await userEvent.type(input, '12');
  const events = record(form);
  const session = cdp() as unknown as CDPSessionLike;
  const compose = (text: string) =>
    session.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  const commit = (text: string) => session.send('Input.insertText', { text });
  const announced = () => events.filter((event) => /^(complete|submit):/.test(event));
  return { host, input, events, compose, commit, announced };
}

test.each([
  ['the composed digit', '3', '123'],
  ['a changed digit', '4', '124'],
  ['a digit with a disallowed character', '3a', '123'],
])('completes only when composing ends with %s', async (_, committed, value) => {
  const { input, compose, commit, announced } = await mountComposing();
  await compose('3');
  await nextTask();
  expect(input.value).toBe('123');
  expect(announced()).toEqual([]);

  await commit(committed);
  await nextTask();
  expect(input.value).toBe(value);
  expect(announced()).toEqual([`complete:${value}@3`, `submit:${value}@3`]);
});

test.each([
  ['is canceled', (ime: Awaited<ReturnType<typeof mountComposing>>) => ime.compose('')],
  ['ends rejected', (ime: Awaited<ReturnType<typeof mountComposing>>) => ime.commit('a')],
])('does not complete when composing %s', async (_, end) => {
  const ime = await mountComposing();
  await ime.compose('3');
  await end(ime);
  await nextTask();

  expect(ime.input.value).toBe('12');
  expect(ime.host.matches(':state(complete)')).toBe(false);
  expect(ime.announced()).toEqual([]);
  // Listeners that heard the composed digit also hear that it is gone.
  expect(ime.events.at(-1)).toBe('input:12@2');
});

test.each([
  ['one character', '123', 1, 2],
  ['the whole value', '123', 0, 3],
  ['part of an incomplete value', '12', 0, 1],
])('keeps %s selected when composition over it is rejected', async (_, value, start, end) => {
  const { input, events, compose, commit, announced } = await mountComposing();
  input.value = value;
  input.blur();
  input.focus();
  input.setSelectionRange(start, end);
  await compose('a');
  await commit('a');
  await nextTask();

  expect(input.value).toBe(value);
  expect([input.selectionStart, input.selectionEnd]).toEqual([start, end]);
  expect(events.filter((event) => event.startsWith('input:'))).toEqual([]);
  expect(announced()).toEqual([]);
});

test('restores the selected character when an accepted composition ends rejected', async () => {
  const { input, events, compose, commit } = await mountComposing();
  input.setSelectionRange(1, 2);
  await compose('3');
  await commit('a');
  await nextTask();

  expect(input.value).toBe('12');
  expect([input.selectionStart, input.selectionEnd]).toEqual([1, 2]);
  expect(events.at(-1)).toMatch(/^input:12@/);
});

test('filters an autofill-style value write and completes once', async () => {
  const { form, host, input } = mount('length="6" auto-submit');
  const events = record(form);
  autofill(input, '123-456 7');
  expect(input.value).toBe('123456');
  expect(host.matches(':state(complete)')).toBe(true);
  await nextTask();
  expect(events).toEqual(['input:123456@6', 'complete:123456@6', 'submit:123456@6']);

  events.length = 0;
  autofill(input, 'abc');
  await nextTask();
  expect(input.value).toBe('123456');
  expect(events).toEqual([]);
});

test('releases a replaced input and enhances the replacement', async () => {
  const { host, input } = mount('length="3"', 'value="123"');
  const replacement = document.createElement('input');
  input.replaceWith(replacement);
  await nextTask();

  expect(input.hasAttribute('maxlength')).toBe(false);
  expect(input.hasAttribute('pattern')).toBe(false);
  expect(host.matches(':state(complete)')).toBe(false);
  expect(replacement.maxLength).toBe(3);
  await userEvent.type(replacement, 'a123');
  expect(replacement.value).toBe('123');

  host.remove();
  expect(replacement.hasAttribute('maxlength')).toBe(false);
});

const SLOTS = `<div data-otp-slots aria-hidden="true">${'<span></span>'.repeat(6)}</div>`;

function mountSlots(input = '') {
  const mounted = mount('length="6"', input, SLOTS);
  const container = mounted.host.querySelector('[data-otp-slots]') as HTMLElement;
  return { ...mounted, container, slots: Array.from(container.children) };
}

/** Each slot's text, followed by `f` when filled and `a` when active. */
function mirrored(slots: Element[]): string[] {
  return slots.map(
    (slot) =>
      slot.textContent +
      (slot.hasAttribute('data-filled') ? 'f' : '') +
      (slot.hasAttribute('data-active') ? 'a' : ''),
  );
}

test('mirrors typing into slots and exposes only the input', async () => {
  const { input, slots } = mountSlots();
  await userEvent.type(input, '12');
  expect(mirrored(slots)).toEqual(['1f', '2f', 'a', '', '', '']);

  const session = cdp() as unknown as CDPSessionLike;
  await session.send('Accessibility.enable');
  const { frameTree } = (await session.send('Page.getFrameTree')) as {
    frameTree: { childFrames: Array<{ frame: { id: string; name?: string } }> };
  };
  const { frame } =
    frameTree.childFrames.find((child) => child.frame.name === 'vitest-iframe') ??
    frameTree.childFrames[0];
  const { nodes } = (await session.send('Accessibility.getFullAXTree', { frameId: frame.id })) as {
    nodes: Array<{
      ignored?: boolean;
      role?: { value?: string };
      name?: { value?: string };
      value?: { value?: unknown };
    }>;
  };
  const exposed = nodes.filter((node) => !node.ignored);
  const textbox = exposed.find((node) => node.role?.value === 'textbox');
  expect([textbox?.name?.value, textbox?.value?.value]).toEqual(['Code', '12']);
  // A slot would show up as a text node of its own, outside the input's "12".
  expect(exposed.filter((node) => ['1', '2'].includes(node.name?.value ?? ''))).toEqual([]);
});

const FOCUSABLE_SLOTS = `<div data-otp-slots aria-hidden="true">
  <span tabindex="0"></span><button type="button"></button><span><a href="#nested"></a></span>
</div>`;

test('keeps focusable slots and their descendants out of the focus order', async () => {
  const { host, input } = mount('length="3"', '', `${FOCUSABLE_SLOTS}<button>After</button>`);
  const container = host.querySelector('[data-otp-slots]') as HTMLElement;
  const after = host.querySelector(':scope > button') as HTMLButtonElement;

  input.focus();
  await userEvent.tab();
  expect(document.activeElement).toBe(after);

  for (const element of container.querySelectorAll<HTMLElement>('span, button, a')) {
    element.focus();
    expect(document.activeElement).toBe(after);
  }

  container.removeAttribute('inert');
  await nextTask();
  expect(container.inert).toBe(true);
});

test('restores the authored inert state when the slot container is released', async () => {
  const { form, host, input, container } = mountSlots();
  expect(container.getAttribute('inert')).toBe('');

  container.removeAttribute('aria-hidden');
  await nextTask();
  expect(container.hasAttribute('inert')).toBe(false);
  container.setAttribute('aria-hidden', 'true');
  await nextTask();
  expect(container.inert).toBe(true);

  input.remove();
  await nextTask();
  expect(container.hasAttribute('inert')).toBe(false);
  host.prepend(input);
  await nextTask();
  expect(container.inert).toBe(true);

  container.remove();
  await nextTask();
  expect(container.hasAttribute('inert')).toBe(false);
  host.append(container);
  await nextTask();

  host.remove();
  expect(container.hasAttribute('inert')).toBe(false);

  container.setAttribute('inert', 'author');
  form.append(host);
  host.remove();
  expect(container.getAttribute('inert')).toBe('author');
});

test('follows the caret while the input is focused', async () => {
  const { input, slots } = mountSlots('value="123"');
  expect(mirrored(slots)).toEqual(['1f', '2f', '3f', '', '', '']);

  input.focus();
  input.setSelectionRange(3, 3);
  await expect.poll(() => mirrored(slots)[3]).toBe('a');
  await userEvent.keyboard('{ArrowLeft}');
  await expect.poll(() => mirrored(slots)).toEqual(['1f', '2f', '3fa', '', '', '']);
  input.setSelectionRange(0, 2);
  await expect.poll(() => mirrored(slots)).toEqual(['1fa', '2f', '3f', '', '', '']);

  input.blur();
  expect(mirrored(slots)).toEqual(['1f', '2f', '3f', '', '', '']);
});

test('has no active slot with the caret past a complete code', async () => {
  const { input, slots } = mountSlots();
  await userEvent.type(input, '123456');
  expect(mirrored(slots)).toEqual(['1f', '2f', '3f', '4f', '5f', '6f']);
});

test('masks a password input and follows its type', async () => {
  const { input, slots } = mountSlots('type="password" value="12"');
  expect(mirrored(slots)).toEqual(['•f', '•f', '', '', '', '']);
  input.type = 'text';
  await nextTask();
  expect(mirrored(slots)).toEqual(['1f', '2f', '', '', '', '']);
});

test('mirrors pastes, autofill, script writes at focus and form reset', async () => {
  const { form, input, slots } = mountSlots('value="9"');
  input.focus();
  input.setSelectionRange(1, 1);
  await paste('12-3', input);
  expect(slots.map((slot) => slot.textContent).join('')).toBe('9123');
  autofill(input, '456');
  expect(slots.map((slot) => slot.textContent).join('')).toBe('456');

  input.blur();
  input.value = '78';
  input.focus();
  expect(slots.map((slot) => slot.textContent).join('')).toBe('78');

  input.blur();
  form.reset();
  await nextTask();
  expect(mirrored(slots)).toEqual(['9f', '', '', '', '', '']);
});

test('releases a removed slot container and keeps the input working', async () => {
  const { input, container, slots } = mountSlots();
  await userEvent.type(input, '12');
  container.remove();
  await nextTask();
  expect(mirrored(slots)).toEqual(['', '', '', '', '', '']);
  await userEvent.type(input, '3');
  expect(input.value).toBe('123');
  expect(mirrored(slots)).toEqual(['', '', '', '', '', '']);
});

test('releases removed slots, a hidden container and a replaced input', async () => {
  const { host, input, container, slots } = mountSlots('value="12"');

  slots[0].remove();
  await nextTask();
  expect(mirrored([slots[0]])).toEqual(['']);
  expect(mirrored(slots.slice(1, 3))).toEqual(['1f', '2f']);

  container.removeAttribute('aria-hidden');
  await nextTask();
  expect(mirrored(slots)).toEqual(['', '', '', '', '', '']);
  container.setAttribute('aria-hidden', 'true');
  await nextTask();
  expect(mirrored(slots.slice(1, 3))).toEqual(['1f', '2f']);

  input.remove();
  await nextTask();
  expect(mirrored(slots)).toEqual(['', '', '', '', '', '']);
  host.prepend(input);
  await nextTask();
  expect(mirrored(slots.slice(1, 3))).toEqual(['1f', '2f']);
});

test('releases only its own text on disconnect and resumes on reconnect', async () => {
  const { form, host, slots } = mountSlots('value="12"');
  slots[1].textContent = 'author';
  slots[2].setAttribute('data-filled', 'author');

  host.remove();
  expect(slots.map((slot) => slot.textContent)).toEqual(['', 'author', '', '', '', '']);
  expect(slots.map((slot) => slot.getAttribute('data-filled'))).toEqual([
    null, null, 'author', null, null, null,
  ]);

  form.append(host);
  expect(mirrored(slots.slice(0, 2))).toEqual(['1f', '2f']);
});

function createCodeInput(): HTMLInputElement {
  const input = document.createElement('input');
  input.setAttribute('aria-label', 'Lifecycle code');
  return input;
}

// One character completes the code, so a single activation is announced once.
registerLifecycleTests<NguiOtpFieldElement, HTMLInputElement>({
  name: 'ngui-otp-field',
  actionEvent: 'complete',
  releasedControlAttributes: ['maxlength', 'minlength', 'autocomplete', 'inputmode', 'pattern'],
  createHost() {
    const host = document.createElement('ngui-otp-field') as NguiOtpFieldElement;
    host.setAttribute('length', '1');
    return host;
  },
  createMarkup() {
    const input = createCodeInput();
    const slots = document.createElement('div');
    slots.setAttribute('data-otp-slots', '');
    slots.setAttribute('aria-hidden', 'true');
    slots.append(document.createElement('span'));
    return { nodes: [input, slots], control: input };
  },
  createReplacement() {
    return createCodeInput();
  },
  async activate(control) {
    // `type` alone does not click an input that already has focus.
    await userEvent.click(control);
    await userEvent.keyboard('1');
    // `complete` is dispatched in a later task.
    await nextTask();
  },
  readState(host) {
    // Only the host writes the slot, so it shows which input the host follows.
    return {
      slot: host.querySelector('span')?.textContent,
      complete: host.matches(':state(complete)'),
    };
  },
});