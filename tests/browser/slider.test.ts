import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, type NguiSliderElement } from '../../src/index.js';
import { axProperty, getAxNodeByName } from './capability-probes.ts';
import { registerLifecycleTests } from './lifecycle.ts';

const mounted: Element[] = [];

/** Stays in place, so the mouse can be released after its last target is gone. */
const sink = document.createElement('div');
sink.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 20px; height: 20px';

function mount<T extends Element = NguiSliderElement>(html: string): T {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const root = wrapper.firstElementChild as T;
  document.body.appendChild(root);
  mounted.push(root);
  return root;
}

/** One thumb per entry, each with its default value and any extra attributes. */
function slider(values: Array<number | string>, hostAttributes = ''): string {
  const thumbs = values.map((entry, index) => {
    const [value, ...attributes] = String(entry).split(' ');
    return `<input type="range" name="t${index}" aria-label="Thumb ${index}" value="${value}"
      ${attributes.join(' ')} style="display: block; width: 200px; margin: 0">`;
  });
  return `<ngui-slider ${hostAttributes} style="display: block">${thumbs.join('')}</ngui-slider>`;
}

function thumbs(root: ParentNode): HTMLInputElement[] {
  return Array.from(root.querySelectorAll('input'));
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

async function keys(thumb: HTMLInputElement, sequence: string): Promise<void> {
  thumb.focus();
  await userEvent.keyboard(sequence);
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** The point over a 200px thumb's track for a value from 0 to 100. */
function at(value: number) {
  // Chrome's native thumb is 16px wide and its center stays that far inside.
  return { x: 8 + (value / 100) * 184, y: 8 };
}

function press(thumb: HTMLInputElement, value: number): Promise<void> {
  return userEvent.pointer({ target: thumb, coords: at(value), keys: '[MouseLeft>]' });
}

function moveTo(thumb: HTMLInputElement, value: number): Promise<void> {
  return userEvent.pointer({ target: thumb, coords: at(value) });
}

function release(): Promise<void> {
  // Without a target, the pointer is released where it is.
  return userEvent.pointer('[/MouseLeft]');
}

beforeAll(() => {
  document.body.append(sink);
  defineAll();
});

afterEach(async () => {
  // A failed pointer test must not leave the button held for the next one.
  await userEvent.pointer({ target: sink, keys: '[/MouseLeft]' });
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('reads a single thumb as a number after one native step', async () => {
  const root = mount(slider([40], 'step="5"'));
  const [thumb] = thumbs(root);
  const events = record(root);

  await keys(thumb, '{ArrowRight}');

  expect(root.value).toBe(45);
  expect(events).toEqual(['input:45', 'change:45']);
});

test('sets a range from script, sorted and clamped, without events', () => {
  const root = mount(slider([0, 100], 'min="0" max="100"'));
  const events = record(root);

  root.value = [80, 20];
  expect(root.value).toEqual([20, 80]);
  expect(thumbs(root).map((thumb) => thumb.value)).toEqual(['20', '80']);

  root.value = [500, -500];
  expect(root.value).toEqual([0, 100]);
  expect(events).toEqual([]);
});

test('shares host bounds with thumbs that lack their own, and releases them', async () => {
  const root = mount(slider(['150', '150 max=160'], 'min="100" max="200" step="10"'));
  const [first, second] = thumbs(root);
  expect([first.min, first.max, first.step]).toEqual(['100', '200', '10']);
  expect(second.max).toBe('160');
  expect(root.value).toEqual([150, 150]);

  root.setAttribute('max', '300');
  expect([first.max, second.max]).toEqual(['300', '160']);
  root.removeAttribute('step');
  expect(first.hasAttribute('step')).toBe(false);

  first.remove();
  await nextTask();
  expect(first.hasAttribute('min')).toBe(false);
  root.remove();
  expect([second.hasAttribute('min'), second.getAttribute('max')]).toEqual([false, '160']);
});

test('replays a value written before upgrade', () => {
  const host = document.createElement('div');
  const template = document.createElement('template');
  template.innerHTML = slider([0, 100], 'max="200"');
  const root = template.content.firstElementChild as NguiSliderElement;
  root.value = [150, 120];
  host.append(root);
  document.body.append(host);
  mounted.push(host);

  expect(root.value).toEqual([120, 150]);
});

test('stops a thumb at its neighbor with no events for blocked presses', async () => {
  const root = mount(slider([20, 30], 'step="5" min-steps-between="2"'));
  const [first, second] = thumbs(root);
  const events = record(root);
  const own = record(first);

  await keys(first, '{ArrowRight}{ArrowRight}{ArrowRight}');
  await keys(second, '{ArrowLeft}');

  expect(root.value).toEqual([20, 30]);
  expect([events, own]).toEqual([[], []]);
});

// Without `min`, each thumb counts its steps from its own default value.
test('keeps thumbs with different step bases from crossing', async () => {
  const root = mount(slider([25, 28], 'step="5" large-step="10"'));
  const [first, second] = thumbs(root);
  const events = record(root);

  await keys(first, '{ArrowRight}{PageUp}{End}');
  await keys(second, '{ArrowLeft}{PageDown}{Home}');

  expect(root.value).toEqual([25, 28]);
  expect(events).toEqual([]);
});

test('stops on the last step that leaves the minimum gap', async () => {
  const root = mount(slider([10, 38], 'step="5" min-steps-between="1"'));
  const [first] = thumbs(root);
  const events = record(root);

  await keys(first, '{End}');

  expect(root.value).toEqual([30, 38]);
  expect(events).toEqual(['input:30', 'change:30']);
});

test('reaches a decimal gap exactly', async () => {
  const root = mount(slider([0, 1], 'min="0" max="1" step="0.1" min-steps-between="2"'));
  const [first] = thumbs(root);
  root.value = [0.1, 0.5];

  await keys(first, '{End}');
  expect(root.value).toEqual([0.3, 0.5]);

  root.value = [0.1, 0.1];
  expect(root.value).toEqual([0.1, 0.3]);
});

test('spaces values written from script, within the bounds and without events', () => {
  const root = mount(slider([0, 50, 100], 'min="0" max="100" step="5" min-steps-between="2"'));
  const events = record(root);

  root.value = [55, 55, 55];
  expect(root.value).toEqual([55, 65, 75]);

  root.value = [100, 100, 100];
  expect(root.value).toEqual([80, 90, 100]);
  expect(events).toEqual([]);
});

test('orders script values after snapping to different step bases', () => {
  const root = mount(slider([25, 28], 'step="5"'));

  root.value = [30, 30];

  expect(root.value).toEqual([30, 33]);
});

test('lets thumbs meet without min-steps-between', async () => {
  const root = mount(slider([29, 30]));
  const [first] = thumbs(root);
  const events = record(root);

  await keys(first, '{ArrowRight}{ArrowRight}');

  expect(root.value).toEqual([30, 30]);
  expect(events).toEqual(['input:30', 'change:30']);
});

test('reports only the clamped value when a key overshoots the neighbor', async () => {
  const root = mount(slider([10, 60]));
  const [first, second] = thumbs(root);
  const events = record(root);

  await keys(first, '{End}');
  await keys(second, '{Home}');

  expect(root.value).toEqual([60, 60]);
  expect(events).toEqual(['input:60', 'change:60']);
});

test('measures against values that script wrote to a thumb', async () => {
  const root = mount(slider([10, 60]));
  const [first] = thumbs(root);
  first.focus();
  first.value = '60';
  const events = record(root);

  await userEvent.keyboard('{ArrowRight}');

  expect(events).toEqual([]);
});

test('moves thumbs that start too close only apart', async () => {
  const root = mount(slider([50, 50], 'min-steps-between="10"'));
  const [first] = thumbs(root);

  await keys(first, '{ArrowRight}');
  expect(root.value).toEqual([50, 50]);
  await keys(first, '{ArrowLeft}');
  expect(root.value).toEqual([49, 50]);
});

test('drags a thumb with input during the move and one change at release', async () => {
  const root = mount(slider([20]));
  const [thumb] = thumbs(root);
  const events = record(root);

  await press(thumb, 20);
  await moveTo(thumb, 50);
  await moveTo(thumb, 70);
  expect(events).toEqual(['input:50', 'input:70']);
  await release();

  expect(events).toEqual(['input:50', 'input:70', 'change:70']);
});

test('holds a dragged thumb at its neighbor and reports one change', async () => {
  const root = mount(slider([20, 60], 'min-steps-between="5"'));
  const [first] = thumbs(root);
  const events = record(root);

  await press(first, 20);
  await moveTo(first, 40);
  await moveTo(first, 80);
  expect(first.value).toBe('55');
  await moveTo(first, 90);
  await release();

  expect(events).toEqual(['input:40', 'input:55', 'change:55']);
});

test('reports no change for a drag that is clamped back to its start', async () => {
  const root = mount(slider([60, 60]));
  const [first] = thumbs(root);
  const events = record(root);

  await press(first, 60);
  await moveTo(first, 80);
  await moveTo(first, 90);
  await release();

  expect(first.value).toBe('60');
  expect(events).toEqual([]);
});

test('pages by large-step with Shift+Arrow and Page keys', async () => {
  const root = mount(slider([45], 'step="1" large-step="10"'));
  const [thumb] = thumbs(root);
  const events = record(root);

  await keys(thumb, '{Shift>}{ArrowRight}{/Shift}');
  await userEvent.keyboard('{PageDown}{PageDown}');
  expect(events).toEqual(['input:55', 'change:55', 'input:45', 'change:45', 'input:35', 'change:35']);

  await userEvent.keyboard('{PageUp}{Shift>}{ArrowUp}{ArrowDown}{ArrowLeft}{/Shift}');
  expect(root.value).toBe(35);
});

test('snaps large steps and stops them at bounds and neighbors', async () => {
  const root = mount(slider([0, 40], 'step="4" large-step="10"'));
  const [first, second] = thumbs(root);

  await keys(first, '{PageUp}');
  expect(first.valueAsNumber % 4).toBe(0);
  await userEvent.keyboard('{PageUp}{PageUp}{PageUp}{PageUp}');
  expect(first.value).toBe('40');
  await keys(second, '{PageUp}{PageUp}{PageUp}{PageUp}{PageUp}{PageUp}{PageUp}');
  expect(second.value).toBe('100');

  const events = record(root);
  await userEvent.keyboard('{PageUp}');
  expect(events).toEqual([]);
});

test('leaves paging native without large-step', async () => {
  const root = mount(slider([45]));
  const [thumb] = thumbs(root);
  let prevented: boolean | undefined;
  root.addEventListener('keydown', (event) => (prevented = event.defaultPrevented));

  await keys(thumb, '{PageUp}');

  expect(prevented).toBe(false);
  expect(thumb.valueAsNumber).toBeGreaterThan(45);
});

test('disables every thumb and restores their own states', async () => {
  const root = mount(slider(['20', '60 disabled'], 'disabled'));
  const [first, second] = thumbs(root);
  expect([first.disabled, second.disabled]).toEqual([true, true]);
  expect(root.matches(':state(disabled)')).toBe(true);

  root.disabled = false;
  expect([first.disabled, second.disabled]).toEqual([false, true]);
  expect(root.matches(':state(disabled)')).toBe(false);
});

test('follows a form reset', async () => {
  const form = mount<HTMLFormElement>(`<form>${slider([20, 60])}</form>`);
  const root = form.querySelector<NguiSliderElement>('ngui-slider')!;
  const [first] = thumbs(form);
  root.value = [70, 90];
  first.focus();

  form.reset();
  await nextTask();
  expect(root.value).toEqual([20, 60]);

  const events = record(root);
  await userEvent.keyboard('{End}');
  expect(events).toEqual(['input:60', 'change:60']);
});

test('binds late and replaced thumbs and ignores removed ones', async () => {
  const root = mount(slider([], 'max="10"'));
  const [first, second] = thumbs(mount<HTMLDivElement>(`<div>${slider([4, 6])}</div>`));
  root.append(first, second);
  await nextTask();
  expect(first.max).toBe('10');
  await keys(first, '{End}');
  expect(first.value).toBe('6');

  second.remove();
  await nextTask();
  expect(second.hasAttribute('max')).toBe(false);
  await keys(first, '{End}');
  expect(root.value).toBe(10);
});

test('keeps default values that need the host bounds, through moves and reset', async () => {
  const form = mount<HTMLFormElement>(`<form>${slider([150, 800], 'max="1000"')}</form>`);
  const root = form.querySelector<NguiSliderElement>('ngui-slider')!;
  expect(root.value).toEqual([150, 800]);

  root.value = [300, 900];
  root.remove();
  form.append(root);
  expect(root.value).toEqual([300, 900]);

  form.reset();
  await nextTask();
  expect(root.value).toEqual([150, 800]);
});

test('centers a thumb without a default on the host range', () => {
  const root = mount('<ngui-slider max="200"><input type="range" aria-label="Level"></ngui-slider>');
  expect(root.value).toBe(100);
});

const USD: Intl.NumberFormatOptions = { style: 'currency', currency: 'USD' };

/** A two-thumb slider whose outputs name both thumbs and each one. */
function priced(hostAttributes = 'lang="en-US"'): string {
  return `<ngui-slider ${hostAttributes} style="display: block">
    <input type="range" id="low" name="low" value="20" aria-label="Minimum price">
    <input type="range" id="high" name="high" value="80" aria-label="Maximum price">
    <output for="low high">author</output>
    <output for="low"></output>
    <output for="high"></output>
  </ngui-slider>`;
}

function outputs(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll('output'), (output) => output.value);
}

function positions(root: HTMLElement): string[] {
  return ['--ngui-slider-start', '--ngui-slider-end'].map((name) => root.style.getPropertyValue(name));
}

function valueTexts(root: ParentNode): Array<string | null> {
  return thumbs(root).map((thumb) => thumb.getAttribute('aria-valuetext'));
}

test('shows a formatted price range in outputs, value text and positions', () => {
  const root = mount(priced());
  expect(outputs(root)).toEqual(['20\u201380', '20', '80']);
  expect(valueTexts(root)).toEqual([null, null]);

  root.formatOptions = USD;

  expect(outputs(root)).toEqual(['$20.00\u2013$80.00', '$20.00', '$80.00']);
  expect(valueTexts(root)).toEqual(['$20.00', '$80.00']);
  expect(positions(root)).toEqual(['20', '80']);
});

test('releases value text when formatOptions is cleared, restoring the author value', () => {
  const root = mount(slider(['20 aria-valuetext=low', '60']));
  root.formatOptions = { style: 'percent' };
  expect(valueTexts(root)).toEqual(['2,000%', '6,000%']);

  root.formatOptions = undefined;
  expect(valueTexts(root)).toEqual(['low', null]);
});

test('rejects unusable formatOptions and keeps the previous ones', () => {
  const root = mount(priced());
  root.formatOptions = USD;

  expect(() => (root.formatOptions = { style: 'currency' })).toThrow(TypeError);
  expect(root.formatOptions).toBe(USD);
});

test('formats with the nearest lang and survives a malformed one', () => {
  const wrapper = mount<HTMLDivElement>(`<div lang="de-DE">${priced('')}</div>`);
  const root = wrapper.querySelector<NguiSliderElement>('ngui-slider')!;
  root.formatOptions = { minimumFractionDigits: 1 };
  expect(outputs(root)[1]).toBe('20,0');

  root.lang = 'en-US';
  expect(outputs(root)[1]).toBe('20.0');
  root.lang = 'en_US';
  expect(outputs(root)[1]).toMatch(/^20.0$/);
});

test('updates outputs, value text and positions before listeners read them', async () => {
  const root = mount(priced());
  root.formatOptions = USD;
  const [first] = thumbs(root);
  const seen: unknown[] = [];
  first.addEventListener('input', () => {
    seen.push([outputs(root)[0], valueTexts(root)[0], positions(root)[0]]);
  });

  await keys(first, '{ArrowRight}');

  expect(seen).toEqual([['$21.00\u2013$80.00', '$21.00', '21']]);
});

test('follows script writes, markup changes and output targets', async () => {
  const root = mount(priced());
  const [first, second] = thumbs(root);

  root.value = [30, 40];
  expect(outputs(root)).toEqual(['30\u201340', '30', '40']);
  expect(positions(root)).toEqual(['30', '40']);

  root.setAttribute('max', '200');
  await nextTask();
  expect(positions(root)).toEqual(['15', '20']);

  second.id = 'top';
  root.querySelector('output')!.htmlFor.value = 'top';
  await nextTask();
  expect(outputs(root)[0]).toBe('40');

  first.remove();
  await nextTask();
  expect(positions(root)).toEqual(['0', '20']);
});

test('leaves outputs that name anything but one or two thumbs alone', () => {
  const root = mount(`<ngui-slider>
    <input type="range" id="a" aria-label="A"><input type="range" id="b" aria-label="B">
    <input type="range" id="c" aria-label="C">
    <output>none</output><output for="elsewhere">other</output>
    <output for="a elsewhere">mixed</output><output for="a b c">three</output>
  </ngui-slider>`);

  expect(outputs(root)).toEqual(['none', 'other', 'mixed', 'three']);
});

test('covers a single-thumb fill from the start of the range', () => {
  const root = mount(slider([50], 'max="200"'));
  expect(positions(root)).toEqual(['0', '25']);
});

test('removes positions on disconnect and restores them on reconnect', () => {
  const root = mount(priced());
  root.formatOptions = USD;
  root.remove();
  expect(positions(root)).toEqual(['', '']);
  expect(valueTexts(root)).toEqual([null, null]);

  document.body.append(root);
  expect(positions(root)).toEqual(['20', '80']);
  expect(valueTexts(root)).toEqual(['$20.00', '$80.00']);
});

test('replays formatOptions written before upgrade', () => {
  const template = document.createElement('template');
  template.innerHTML = priced();
  const root = template.content.firstElementChild as NguiSliderElement;
  root.formatOptions = USD;
  document.body.append(root);
  mounted.push(root);

  expect(outputs(root)[1]).toBe('$20.00');
});

test('resyncs outputs and positions after a form reset', async () => {
  const form = mount<HTMLFormElement>(`<form>${priced()}<button type="reset">Reset</button></form>`);
  const root = form.querySelector<NguiSliderElement>('ngui-slider')!;
  root.value = [60, 90];

  await userEvent.click(form.querySelector('button')!);
  await nextTask();

  expect(outputs(root)).toEqual(['20\u201380', '20', '80']);
  expect(positions(root)).toEqual(['20', '80']);
});

test('matches :state(dragging) from a thumb press until release', async () => {
  const root = mount(slider([20]));
  const [thumb] = thumbs(root);

  await press(thumb, 20);
  expect(root.matches(':state(dragging)')).toBe(true);
  await moveTo(thumb, 70);
  expect(root.matches(':state(dragging)')).toBe(true);
  expect(positions(root)).toEqual(['0', '70']);
  await release();

  expect(root.matches(':state(dragging)')).toBe(false);
});

test('stops dragging on cancel, disable, thumb removal and disconnect', async () => {
  const root = mount(slider([20, 60]));
  const [first] = thumbs(root);
  const dragging = () => root.matches(':state(dragging)');
  const down = () =>
    first.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, bubbles: true }));

  down();
  document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8 }));
  expect(dragging()).toBe(true);
  document.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7 }));
  expect(dragging()).toBe(false);

  down();
  root.disabled = true;
  expect(dragging()).toBe(false);
  down();
  expect(dragging()).toBe(false);
  root.disabled = false;

  down();
  root.remove();
  expect(dragging()).toBe(false);
  document.body.append(root);

  down();
  first.remove();
  await nextTask();
  expect(dragging()).toBe(false);
});

test('ignores presses outside thumbs and with other buttons', () => {
  const root = mount(priced());
  const [first] = thumbs(root);

  root.querySelector('output')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  first.dispatchEvent(new PointerEvent('pointerdown', { button: 2, bubbles: true }));

  expect(root.matches(':state(dragging)')).toBe(false);
});

test('keeps native vertical keyboard and orientation behavior', async () => {
  const root = mount(`<ngui-slider large-step="10">
    <input type="range" value="50" aria-label="Vertical volume"
      style="writing-mode: vertical-lr; direction: rtl">
  </ngui-slider>`);
  const [thumb] = thumbs(root);

  await keys(thumb, '{ArrowUp}');
  expect(root.value).toBe(51);
  await userEvent.keyboard('{ArrowDown}{ArrowDown}');
  expect(root.value).toBe(49);
  await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
  expect(root.value).toBe(59);
  expect(positions(root)).toEqual(['0', '59']);

  const node = await getAxNodeByName('Vertical volume');
  expect(node?.role?.value).toBe('slider');
  expect(axProperty(node, 'orientation')).toBe('vertical');
});

registerLifecycleTests<NguiSliderElement, HTMLInputElement>({
  name: 'ngui-slider',
  actionEvent: 'input',
  releasedControlAttributes: ['min', 'max', 'step', 'disabled', 'aria-valuetext'],
  createHost() {
    const host = document.createElement('ngui-slider') as NguiSliderElement;
    host.setAttribute('max', '200');
    host.formatOptions = USD;
    return host;
  },
  createMarkup() {
    const input = createThumb();
    const output = document.createElement('output');
    output.htmlFor.value = input.id;
    return { nodes: [input, output], control: input };
  },
  createReplacement({ control }) {
    const input = createThumb();
    input.id = control.id;
    return input;
  },
  async activate(control) {
    // The center of the track, halfway along the host's range.
    await userEvent.click(control);
  },
  readState(host) {
    return { value: host.value, outputs: outputs(host), positions: positions(host) };
  },
});

function createThumb(): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'range';
  input.id = 'lifecycle-thumb';
  input.setAttribute('value', '20');
  input.setAttribute('aria-label', 'Lifecycle level');
  return input;
}
