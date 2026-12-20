import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll } from '../../src/index.js';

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

function field(inputAttributes = '', hostAttributes = ''): string {
  const id = `quantity-${(nextId += 1)}`;
  return `
    <ngui-number-field ${hostAttributes}>
      <button type="button" commandfor="${id}" command="--step-down">Decrease</button>
      <input id="${id}" type="number" name="quantity" aria-label="Quantity" ${inputAttributes}>
      <button type="button" commandfor="${id}" command="--step-up">Increase</button>
    </ngui-number-field>
  `;
}

function parts(root: ParentNode) {
  const input = root.querySelector('input')!;
  const down = root.querySelector<HTMLButtonElement>('[command="--step-down"]')!;
  const up = root.querySelector<HTMLButtonElement>('[command="--step-up"]')!;
  return { input, down, up };
}

/** Records `input` and `change` events with the value each listener reads. */
function record(target: EventTarget): string[] {
  const events: string[] = [];
  for (const type of ['input', 'change']) {
    target.addEventListener(type, (event) => {
      events.push(`${type}:${(event.target as HTMLInputElement).value}`);
    });
  }
  return events;
}

/** Activates a focused button from the keyboard, which also works when it is `aria-disabled`. */
async function press(button: HTMLButtonElement, key = '{Enter}'): Promise<void> {
  button.focus();
  await userEvent.keyboard(key);
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function unavailable(button: HTMLButtonElement): boolean {
  return button.getAttribute('aria-disabled') === 'true';
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('steps with buttons up to the maximum, one input and change per change', async () => {
  const root = mount(field('min="0" max="10" step="2" value="8"'));
  const { input, up } = parts(root);
  const events = record(root);

  await press(up);
  await press(up);

  expect(input.value).toBe('10');
  expect(events).toEqual(['input:10', 'change:10']);
});

test('steps by click and Space in both directions', async () => {
  const { input, up, down } = parts(mount(field('value="5"')));
  const events = record(input);

  await userEvent.click(up);
  await press(down, ' ');
  await userEvent.click(down);

  expect(input.value).toBe('4');
  expect(events).toEqual(['input:6', 'change:6', 'input:5', 'change:5', 'input:4', 'change:4']);
});

test('starts from empty as native stepUp does and keeps focus on the button', async () => {
  const attributes = 'min="3" max="9" step="2"';
  const { input, up } = parts(mount(field(attributes)));
  const native = input.cloneNode() as HTMLInputElement;
  native.stepUp();

  await press(up);

  expect(input.value).toBe(native.value);
  expect(document.activeElement).toBe(up);
});

test('adds or subtracts one within the bounds for step="any"', async () => {
  const { input, up, down } = parts(mount(field('min="0" max="3" step="any" value="1.5"')));
  const events = record(input);

  await press(up);
  await press(up);
  expect(input.value).toBe('3');
  expect(unavailable(up)).toBe(true);
  await press(up);
  await press(down);

  expect(input.value).toBe('2');
  expect(events).toEqual(['input:2.5', 'change:2.5', 'input:3', 'change:3', 'input:2', 'change:2']);
});

test('keeps focus on a button that reaches its bound and reports it unavailable', async () => {
  const { input, up, down } = parts(mount(field('min="0" max="2" value="1"')));
  expect(unavailable(up)).toBe(false);

  await press(up);
  expect(document.activeElement).toBe(up);
  expect(unavailable(up)).toBe(true);
  expect(up.disabled).toBe(false);
  expect(unavailable(down)).toBe(false);

  const events = record(input);
  await userEvent.keyboard('{Enter}');
  await userEvent.keyboard(' ');
  expect(input.value).toBe('2');
  expect(events).toEqual([]);

  await press(down);
  expect(unavailable(up)).toBe(false);
});

test('treats the last aligned step below an unaligned maximum as the bound', () => {
  const { up } = parts(mount(field('min="0" max="10" step="3" value="9"')));
  expect(unavailable(up)).toBe(true);
});

test('follows typing, attribute changes and form reset', async () => {
  const form = mount<HTMLFormElement>(`<form>${field('max="10" value="5"')}</form>`);
  const { input, up } = parts(form);

  await userEvent.fill(input, '10');
  expect(unavailable(up)).toBe(true);

  input.max = '20';
  await nextTask();
  expect(unavailable(up)).toBe(false);

  input.max = '10';
  await nextTask();
  expect(unavailable(up)).toBe(true);

  form.reset();
  await nextTask();
  expect(input.value).toBe('5');
  expect(unavailable(up)).toBe(false);
});

test('ignores buttons and arrow keys while read-only', async () => {
  const { input, up, down } = parts(mount(field('readonly value="5"', 'large-step="10"')));
  const events = record(input);
  expect([unavailable(up), unavailable(down)]).toEqual([true, true]);
  expect([up.disabled, down.disabled]).toEqual([false, false]);

  await press(up);
  await press(down);
  input.focus();
  await userEvent.keyboard('{ArrowUp}{Shift>}{ArrowUp}{/Shift}');

  expect(input.value).toBe('5');
  expect(events).toEqual([]);

  input.readOnly = false;
  await nextTask();
  expect([unavailable(up), unavailable(down)]).toEqual([false, false]);
});

test('disables the buttons with the input and restores their own states', async () => {
  const { input, up, down } = parts(mount(field('disabled value="5"')));
  expect([up.disabled, down.disabled]).toEqual([true, true]);

  input.disabled = false;
  await nextTask();
  expect([up.disabled, down.disabled]).toEqual([false, false]);

  down.disabled = true;
  input.disabled = true;
  await nextTask();
  input.disabled = false;
  await nextTask();
  expect([up.disabled, down.disabled]).toEqual([false, true]);
});

test('follows a disabled fieldset that is later enabled', () => {
  const fieldset = mount<HTMLFieldSetElement>(`<fieldset disabled>${field('value="5"')}</fieldset>`);
  const { up, down } = parts(fieldset);
  expect([up.matches(':disabled'), down.matches(':disabled')]).toEqual([true, true]);

  fieldset.disabled = false;
  expect([up.matches(':disabled'), down.matches(':disabled')]).toEqual([false, false]);
});

test('releases a button that stops targeting the input', async () => {
  const { up } = parts(mount(field('max="5" value="5"')));
  expect(unavailable(up)).toBe(true);

  up.setAttribute('command', '--other');
  await nextTask();

  expect(up.hasAttribute('aria-disabled')).toBe(false);
});

test('shift-steps by large-step with one input and change', async () => {
  const { input } = parts(mount(field('step="1" value="5"', 'large-step="10"')));
  const events = record(input);
  input.focus();

  await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
  expect(input.value).toBe('15');
  expect(events).toEqual(['input:15', 'change:15']);

  await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
  input.blur();
  expect(input.value).toBe('5');
  expect(events).toEqual(['input:15', 'change:15', 'input:5', 'change:5']);
});

test('converts large-step to whole steps and clamps it', async () => {
  const { input } = parts(mount(field('min="0" max="20" step="4" value="0"', 'large-step="10"')));
  input.focus();

  await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
  expect(input.value).toBe('12');
  await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
  expect(input.value).toBe('20');
});

test('leaves Shift+Arrow native without large-step', async () => {
  const { input } = parts(mount(field('value="5"')));
  let prevented: boolean | undefined;
  input.parentElement!.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowUp') prevented = event.defaultPrevented;
  });
  input.focus();

  await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');

  expect(prevented).toBe(false);
});
