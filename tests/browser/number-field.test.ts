import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, NguiNumberFieldElement } from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

const mounted: Element[] = [];
let nextId = 0;

/** Stays in place, so the mouse can be released after its last target is gone. */
const sink = document.createElement('div');
sink.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 20px; height: 20px';

function releaseElsewhere(): Promise<void> {
  return userEvent.pointer({ target: sink, keys: '[/MouseLeft]' });
}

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
  document.body.append(sink);
  defineAll();
});

afterEach(async () => {
  vi.useRealTimers();
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
  // A failed pointer test must not leave the button held for the next one.
  await releaseElsewhere();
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

/** Presses and keeps holding, with the repeat timers under test control. */
async function hold(target: Element): Promise<void> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await userEvent.pointer({ target, keys: '[MouseLeft>]' });
}

function release(): Promise<void> {
  return userEvent.pointer('[/MouseLeft]');
}

test('repeats while a stepper is held, with one change at release', async () => {
  const { input, up } = parts(mount(field('value="0"')));
  const events = record(input);

  await hold(up);
  expect(events).toEqual(['input:1']);
  vi.advanceTimersByTime(399);
  expect(input.value).toBe('1');
  vi.advanceTimersByTime(1);
  vi.advanceTimersByTime(60);
  vi.advanceTimersByTime(60);
  await release();
  vi.advanceTimersByTime(1000);

  expect(input.value).toBe('4');
  expect(events).toEqual(['input:1', 'input:2', 'input:3', 'input:4', 'change:4']);
});

test('steps once for a short press and keeps later keyboard activation', async () => {
  const { input, up } = parts(mount(field('value="0"')));
  const events = record(input);

  await userEvent.click(up);
  expect(events).toEqual(['input:1', 'change:1']);

  await press(up);
  expect(input.value).toBe('2');
});

test('stops repeating at a bound and reports change on release', async () => {
  const { input, up } = parts(mount(field('max="2" value="0"')));
  const events = record(input);

  await hold(up);
  vi.advanceTimersByTime(1000);
  expect(events).toEqual(['input:1', 'input:2']);
  expect(document.activeElement).toBe(up);
  await release();

  expect(events).toEqual(['input:1', 'input:2', 'change:2']);
});

test('does not repeat on an unavailable or secondary-button press', async () => {
  const { input, up, down } = parts(mount(field('min="0" value="0"')));
  const events = record(input);

  await hold(down);
  vi.advanceTimersByTime(1000);
  await release();
  await userEvent.pointer({ target: up, keys: '[MouseRight>]' });
  vi.advanceTimersByTime(1000);
  await userEvent.pointer('[/MouseRight]');

  expect(events).toEqual([]);
});

test.each(['pointerleave', 'pointercancel', 'blur'])('stops repeating on %s', async (type) => {
  const root = mount(`<div>${field('value="0"')}<button type="button">Elsewhere</button></div>`);
  const { input, up } = parts(root);
  const elsewhere = root.lastElementChild as HTMLButtonElement;
  const events = record(input);
  let pointerId = 0;
  up.addEventListener('pointerdown', (event) => (pointerId = event.pointerId));

  await hold(up);
  if (type === 'pointerleave') await userEvent.pointer({ target: elsewhere });
  else if (type === 'blur') elsewhere.focus();
  else up.dispatchEvent(new PointerEvent(type, { pointerId, bubbles: true }));
  vi.advanceTimersByTime(1000);

  expect(events).toEqual(['input:1', 'change:1']);
  // Releasing back over the button clicks it, which must not step. A canceled
  // pointer produces no click.
  if (type !== 'pointercancel') {
    await userEvent.pointer({ target: up });
    await release();
  }
  expect(input.value).toBe('1');
});

test('stops a held stepper on disconnect and works again after reconnecting', async () => {
  const root = mount(field('value="0"'));
  const { input, up } = parts(root);
  const events = record(input);

  await hold(up);
  // Removal blurs the focused button while the field is still connected, so
  // the hold ends with its `change`.
  root.remove();
  vi.advanceTimersByTime(1000);
  await releaseElsewhere();
  expect(events).toEqual(['input:1', 'change:1']);

  vi.useRealTimers();
  document.body.append(root);
  await userEvent.click(up);
  expect(events).toEqual(['input:1', 'change:1', 'input:2', 'change:2']);
});

test('stops repeating when the input is replaced', async () => {
  const { input, up } = parts(mount(field('value="0"')));
  const next = input.cloneNode() as HTMLInputElement;

  await hold(up);
  input.replaceWith(next);
  await Promise.resolve();
  vi.advanceTimersByTime(1000);

  expect([input.value, next.value]).toEqual(['1', '0']);
});

/** A field on a scrollable page, so that an unhandled wheel would scroll it. */
function scrollable(html: string): HTMLElement {
  const root = mount(`<div style="height: 4000px">${html}</div>`);
  window.scrollTo(0, 0);
  document.scrollingElement!.scrollTop = 100;
  return root;
}

/** Lets the compositor deliver a wheel event and any scroll it causes. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 200));
}

test('steps the focused input once per wheel notch without scrolling', async () => {
  const { input } = parts(scrollable(`<div style="height: 200px"></div>${field('value="5"', 'wheel-scrub')}`));
  const events = record(input);
  input.focus({ preventScroll: true });
  await userEvent.hover(input);
  const scrolled = document.scrollingElement!.scrollTop;

  await userEvent.wheel(input, { direction: 'up', times: 2 });
  await vi.waitFor(() => expect(input.value).toBe('7'));
  await userEvent.wheel(input, { direction: 'down' });
  await vi.waitFor(() => expect(input.value).toBe('6'));
  await settle();

  expect(events).toEqual(['input:6', 'change:6', 'input:7', 'change:7', 'input:6', 'change:6']);
  expect(document.scrollingElement!.scrollTop).toBe(scrolled);
});

test('leaves the wheel alone when the input is not focused', async () => {
  const { input } = parts(mount(field('value="5"', 'wheel-scrub')));
  const events = record(input);

  await userEvent.wheel(input, { direction: 'up' });
  await settle();

  expect(events).toEqual([]);
});

test('listens for the wheel only while wheel-scrub is present and connected', async () => {
  const root = mount(field('value="5"'));
  const { input } = parts(root);
  const notch = () => {
    const event = new WheelEvent('wheel', { deltaY: -100, cancelable: true });
    input.dispatchEvent(event);
    return event.defaultPrevented;
  };
  input.focus();
  expect(notch()).toBe(false);

  root.setAttribute('wheel-scrub', '');
  expect(notch()).toBe(true);
  expect(input.value).toBe('6');

  root.remove();
  document.body.append(root);
  input.focus();
  expect(notch()).toBe(true);
  expect(input.value).toBe('7');

  root.removeAttribute('wheel-scrub');
  expect(notch()).toBe(false);
});

// A record of the build's own behavior, which the library does not rely on:
// Canary steps a focused number input on the wheel by itself.
test('records native wheel stepping without wheel-scrub', async () => {
  const { input } = parts(mount(field('value="5"')));
  input.focus();

  await userEvent.wheel(input, { direction: 'up' });
  await settle();

  expect(input.value).toBe('6');
});

function scrubField(inputAttributes = 'value="0"', hostAttributes = '') {
  const root = mount(field(inputAttributes, hostAttributes));
  const area = document.createElement('span');
  area.setAttribute('data-scrub-area', '');
  area.style.cssText = 'display: inline-block; width: 200px; height: 20px';
  area.innerHTML = '<b>Drag</b>';
  root.prepend(area);
  return { root, area, ...parts(root) };
}

function moveTo(target: Element, x: number): Promise<void> {
  return userEvent.pointer({ target, coords: { x, y: 10 } });
}

function drag(target: Element, x: number): Promise<void> {
  return userEvent.pointer({ target, coords: { x, y: 10 }, keys: '[MouseLeft>]' });
}

test('scrubs one step per two pixels, with one change at release', async () => {
  const { root, area, input } = scrubField();
  const events = record(input);

  await drag(area, 20);
  expect(root.matches(':state(scrubbing)')).toBe(true);
  await moveTo(area, 30);
  expect(input.value).toBe('5');
  expect(events).toEqual(['input:5']);
  await release();

  await vi.waitFor(() => expect(root.matches(':state(scrubbing)')).toBe(false));
  expect(events).toEqual(['input:5', 'change:5']);
});

test('uses scrub-distance, carries the remainder and scrubs both ways', async () => {
  const { area, input } = scrubField('value="0"', 'scrub-distance="10"');

  await drag(area, 20);
  await moveTo(area, 35);
  expect(input.value).toBe('1');
  await moveTo(area, 40);
  expect(input.value).toBe('2');
  await moveTo(area, 10);
  expect(input.value).toBe('-1');
  await release();
});

test.each(['readonly', 'disabled'])('does not scrub a %s input', async (attribute) => {
  const { root, area, input } = scrubField(`value="0" ${attribute}`);

  await drag(area, 20);
  await moveTo(area, 40);

  expect(root.matches(':state(scrubbing)')).toBe(false);
  expect(input.value).toBe('0');
});

test('stops scrubbing on pointercancel', async () => {
  const { root, area, input } = scrubField();
  const events = record(input);
  let pointerId = 0;
  area.addEventListener('pointerdown', (event) => (pointerId = event.pointerId));

  await drag(area, 20);
  await moveTo(area, 24);
  area.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
  await moveTo(area, 40);

  expect(root.matches(':state(scrubbing)')).toBe(false);
  expect(events).toEqual(['input:2', 'change:2']);
});

test.each(['host', 'area'])('stops scrubbing when the %s is removed', async (removed) => {
  const { root, area, input } = scrubField();
  const events = record(input);

  await drag(area, 20);
  await moveTo(area, 24);
  (removed === 'host' ? root : area).remove();

  await vi.waitFor(() => expect(root.matches(':state(scrubbing)')).toBe(false));
  expect(events).toEqual(removed === 'host' ? ['input:2'] : ['input:2', 'change:2']);
});

/** Types a real edit, which the browser still has to report with `change`. */
async function type(input: HTMLInputElement, text: string): Promise<void> {
  input.focus();
  await userEvent.keyboard(text);
}

test('reports one change when a stepper is clicked right after typing', async () => {
  const { input, up } = parts(mount(field()));
  await type(input, '5');
  const events = record(input);

  await userEvent.click(up);
  input.focus();
  input.blur();

  expect(events).toEqual(['input:6', 'change:6']);
});

test('reports one change when a stepper is held right after typing', async () => {
  const { input, up } = parts(mount(field()));
  await type(input, '5');
  const events = record(input);

  await hold(up);
  vi.advanceTimersByTime(400);
  await release();
  input.focus();
  input.blur();

  expect(events).toEqual(['input:6', 'input:7', 'change:7']);
});

test('keeps the native change for typing that a held stepper cannot step', async () => {
  const { input, up } = parts(mount(field('max="5"')));
  await type(input, '5');
  const events = record(input);

  // Forced, because actionability waits on an `aria-disabled` button.
  await userEvent.click(up, { force: true });

  expect(events).toEqual(['change:5']);
});

test('does not repeat a Shift-step change on blur after typing', async () => {
  const { input } = parts(mount(field('', 'large-step="10"')));
  await type(input, '5');
  const events = record(input);

  await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
  expect(document.activeElement).toBe(input);
  input.blur();

  expect(events).toEqual(['input:15', 'change:15']);
});

test('does not repeat a wheel change on blur, and reports later typing', async () => {
  const { input } = parts(mount(field('', 'wheel-scrub')));
  await type(input, '5');
  const events = record(input);

  input.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
  input.blur();
  expect(events).toEqual(['input:6', 'change:6']);
  input.focus();
  await userEvent.keyboard('0');
  const typed = input.value;
  input.blur();

  expect(events).toEqual(['input:6', 'change:6', `input:${typed}`, `change:${typed}`]);
});

test('does not repeat a scrub change on blur after typing', async () => {
  const { area, input } = scrubField('');
  await type(input, '5');
  const events = record(input);

  await drag(area, 20);
  await moveTo(area, 24);
  await release();
  input.blur();

  expect(events).toEqual(['input:7', 'change:7']);
});

function createStepUp(inputId: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('commandfor', inputId);
  button.setAttribute('command', '--step-up');
  button.textContent = 'Increase';
  return button;
}

registerLifecycleTests<NguiNumberFieldElement, HTMLButtonElement>({
  name: 'ngui-number-field',
  actionEvent: 'input',
  createHost() {
    return document.createElement('ngui-number-field') as NguiNumberFieldElement;
  },
  createMarkup() {
    const input = document.createElement('input');
    input.type = 'number';
    input.id = `quantity-${(nextId += 1)}`;
    input.setAttribute('value', '5');
    input.setAttribute('aria-label', 'Lifecycle quantity');
    const button = createStepUp(input.id);
    return { nodes: [button, input], control: button };
  },
  createReplacement({ host }) {
    return createStepUp(host.querySelector('input')!.id);
  },
  async activate(control) {
    await userEvent.click(control);
  },
  readState(host) {
    return host.querySelector('input')?.value;
  },
});