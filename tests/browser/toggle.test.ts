import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, NguiToggleElement } from '../../src/index.js';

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

function getToggle(root: ParentNode): NguiToggleElement {
  const host = root.matches?.('ngui-toggle') ? root : root.querySelector('ngui-toggle');
  if (!(host instanceof NguiToggleElement)) {
    throw new Error('Expected an upgraded ngui-toggle element.');
  }
  return host;
}

function getButton(host: Element): HTMLButtonElement {
  const button = host.querySelector('button[type="button"]');
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error('Expected a native button[type="button"].');
  }
  return button;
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

test('initializes pressed state, attribute reflection, :state(pressed), and aria-pressed', () => {
  const style = mount<HTMLStyleElement>(
    `<style>
      ngui-toggle { --toggle-state: off; }
      ngui-toggle:state(pressed) { --toggle-state: on; }
    </style>`,
  );
  expect(style.sheet).not.toBeNull();

  const onHost = mount<NguiToggleElement>(
    '<ngui-toggle pressed><button type="button">Mute</button></ngui-toggle>',
  );
  const onButton = getButton(onHost);
  expect(onHost.pressed).toBe(true);
  expect(onHost.hasAttribute('pressed')).toBe(true);
  expect(onHost.matches(':state(pressed)')).toBe(true);
  expect(getComputedStyle(onHost).getPropertyValue('--toggle-state').trim()).toBe('on');
  expect(onButton.getAttribute('aria-pressed')).toBe('true');

  const offHost = mount<NguiToggleElement>(
    '<ngui-toggle><button type="button">Captions</button></ngui-toggle>',
  );
  const offButton = getButton(offHost);
  expect(offHost.pressed).toBe(false);
  expect(offHost.hasAttribute('pressed')).toBe(false);
  expect(offHost.matches(':state(pressed)')).toBe(false);
  expect(getComputedStyle(offHost).getPropertyValue('--toggle-state').trim()).toBe('off');
  expect(offButton.getAttribute('aria-pressed')).toBe('false');
});

test('script property and attribute writes synchronize silently without emitting change', () => {
  const host = mount<NguiToggleElement>(
    '<ngui-toggle pressed><button type="button">Mute</button></ngui-toggle>',
  );
  const button = getButton(host);
  let changeCount = 0;
  host.addEventListener('change', () => {
    changeCount += 1;
  });

  // Property -> attribute, custom state, ARIA
  host.pressed = false;
  expect(host.pressed).toBe(false);
  expect(host.hasAttribute('pressed')).toBe(false);
  expect(host.matches(':state(pressed)')).toBe(false);
  expect(button.getAttribute('aria-pressed')).toBe('false');

  host.pressed = true;
  expect(host.pressed).toBe(true);
  expect(host.hasAttribute('pressed')).toBe(true);
  expect(host.matches(':state(pressed)')).toBe(true);
  expect(button.getAttribute('aria-pressed')).toBe('true');

  // Attribute -> property, custom state, ARIA (including arbitrary present values)
  host.removeAttribute('pressed');
  expect(host.pressed).toBe(false);
  expect(host.matches(':state(pressed)')).toBe(false);
  expect(button.getAttribute('aria-pressed')).toBe('false');

  host.setAttribute('pressed', 'pressed');
  expect(host.pressed).toBe(true);
  expect(host.matches(':state(pressed)')).toBe(true);
  expect(button.getAttribute('aria-pressed')).toBe('true');

  // Setting true while already present leaves the attribute value intact.
  host.pressed = true;
  expect(host.getAttribute('pressed')).toBe('pressed');

  expect(changeCount).toBe(0);
});

test('pointer, Enter, and Space activations toggle once and emit one bubbling composed change event after sync', async () => {
  const outer = mount<HTMLDivElement>('<div></div>');
  const shadow = outer.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<ngui-toggle><button type="button">Pin</button></ngui-toggle>';

  const host = getToggle(shadow);
  const button = getButton(host);

  const hostSnapshots: Array<{
    pressed: boolean;
    hasAttr: boolean;
    stateMatches: boolean;
    ariaPressed: string | null;
    bubbles: boolean;
    composed: boolean;
    target: EventTarget | null;
  }> = [];

  let outerCount = 0;

  host.addEventListener('change', (event) => {
    hostSnapshots.push({
      pressed: host.pressed,
      hasAttr: host.hasAttribute('pressed'),
      stateMatches: host.matches(':state(pressed)'),
      ariaPressed: button.getAttribute('aria-pressed'),
      bubbles: event.bubbles,
      composed: event.composed,
      target: event.target,
    });
  });

  outer.addEventListener('change', () => {
    outerCount += 1;
  });

  // Pointer click: false -> true
  await userEvent.click(button);
  expect(hostSnapshots).toHaveLength(1);
  expect(hostSnapshots[0]).toEqual({
    pressed: true,
    hasAttr: true,
    stateMatches: true,
    ariaPressed: 'true',
    bubbles: true,
    composed: true,
    target: host,
  });
  expect(outerCount).toBe(1);

  // Enter key: true -> false
  button.focus();
  await userEvent.keyboard('{Enter}');
  expect(hostSnapshots).toHaveLength(2);
  expect(hostSnapshots[1]).toEqual({
    pressed: false,
    hasAttr: false,
    stateMatches: false,
    ariaPressed: 'false',
    bubbles: true,
    composed: true,
    target: host,
  });
  expect(outerCount).toBe(2);

  // Space key: false -> true
  await userEvent.keyboard(' ');
  expect(hostSnapshots).toHaveLength(3);
  expect(hostSnapshots[2]).toEqual({
    pressed: true,
    hasAttr: true,
    stateMatches: true,
    ariaPressed: 'true',
    bubbles: true,
    composed: true,
    target: host,
  });
  expect(outerCount).toBe(3);
});

test('operates safely inside a form while preserving the button accessible name', async () => {
  const form = mount<HTMLFormElement>(
    `<form>
      <ngui-toggle>
        <button type="button" aria-label="Mute audio">Mute</button>
      </ngui-toggle>
      <button type="submit">Save</button>
    </form>`,
  );
  const host = getToggle(form);
  const button = getButton(host);

  let submitCount = 0;
  let changeCount = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitCount += 1;
  });
  host.addEventListener('change', () => {
    changeCount += 1;
  });

  await userEvent.click(button);
  expect(host.pressed).toBe(true);
  expect(button.getAttribute('aria-label')).toBe('Mute audio');
  expect(button.textContent).toBe('Mute');
  expect(submitCount).toBe(0);
  expect(changeCount).toBe(1);

  button.focus();
  await userEvent.keyboard('{Enter}');
  expect(host.pressed).toBe(false);
  expect(button.getAttribute('aria-label')).toBe('Mute audio');
  expect(submitCount).toBe(0);
  expect(changeCount).toBe(2);

  await userEvent.keyboard(' ');
  expect(host.pressed).toBe(true);
  expect(button.getAttribute('aria-label')).toBe('Mute audio');
  expect(submitCount).toBe(0);
  expect(changeCount).toBe(3);
});

test('reflects disabled onto the button and blocks pointer, keyboard, and programmatic click activation', async () => {
  const host = mount<NguiToggleElement>(
    '<ngui-toggle disabled pressed><button type="button">Mute</button></ngui-toggle>',
  );
  const button = getButton(host);

  let changeCount = 0;
  host.addEventListener('change', () => {
    changeCount += 1;
  });

  expect(host.disabled).toBe(true);
  expect(host.hasAttribute('disabled')).toBe(true);
  expect(button.disabled).toBe(true);
  expect(button.hasAttribute('disabled')).toBe(true);
  expect(host.pressed).toBe(true);

  button.click();
  await userEvent.click(button, { force: true });
  button.focus();
  await userEvent.keyboard('{Enter}');
  await userEvent.keyboard(' ');
  expect(host.pressed).toBe(true);
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(changeCount).toBe(0);

  // Re-enable via property -> reflects to attribute and button
  host.disabled = false;
  expect(host.hasAttribute('disabled')).toBe(false);
  expect(button.disabled).toBe(false);
  expect(button.hasAttribute('disabled')).toBe(false);

  await userEvent.click(button);
  expect(host.pressed).toBe(false);
  expect(changeCount).toBe(1);

  // Disable via attribute -> reflects to property and button
  host.setAttribute('disabled', '');
  expect(host.disabled).toBe(true);
  expect(button.disabled).toBe(true);
  button.click();
  expect(host.pressed).toBe(false);
  expect(changeCount).toBe(1);
});

test('only enhances the first direct button[type="button"]', () => {
  const host = mount<NguiToggleElement>(
    `<ngui-toggle>
      <button>Implicit submit</button>
      <button type="submit">Explicit submit</button>
      <div><button type="button">Nested</button></div>
      <button type="button" data-primary>Primary</button>
      <button type="button" data-secondary>Secondary</button>
    </ngui-toggle>`,
  );

  const buttons = host.querySelectorAll('button');
  expect(buttons[0].hasAttribute('aria-pressed')).toBe(false);
  expect(buttons[1].hasAttribute('aria-pressed')).toBe(false);
  expect(buttons[2].hasAttribute('aria-pressed')).toBe(false);
  expect(buttons[3].getAttribute('aria-pressed')).toBe('false');
  expect(buttons[4].hasAttribute('aria-pressed')).toBe(false);

  let changeCount = 0;
  host.addEventListener('change', () => {
    changeCount += 1;
  });

  buttons[0].click();
  buttons[1].click();
  buttons[2].click();
  buttons[4].click();
  expect(host.pressed).toBe(false);
  expect(changeCount).toBe(0);

  buttons[3].click();
  expect(host.pressed).toBe(true);
  expect(changeCount).toBe(1);
});

test('cleans up listeners on disconnect and ignores synchronously removed buttons', async () => {
  const host = mount<NguiToggleElement>(
    '<ngui-toggle><button type="button">Mute</button></ngui-toggle>',
  );
  const button = getButton(host);

  let changeCount = 0;
  host.addEventListener('change', () => {
    changeCount += 1;
  });

  // Synchronous removal before MutationObserver microtask runs.
  button.remove();
  button.click();
  expect(host.pressed).toBe(false);
  expect(changeCount).toBe(0);
  await nextMicrotask();

  // Re-attach the button and verify single activation after reconnect.
  host.appendChild(button);
  await nextMicrotask();
  host.remove();
  button.click();
  expect(host.pressed).toBe(false);
  expect(changeCount).toBe(0);

  document.body.appendChild(host);
  button.click();
  expect(host.pressed).toBe(true);
  expect(changeCount).toBe(1);
});
