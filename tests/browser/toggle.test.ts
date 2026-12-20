import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, NguiToggleElement } from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

const MODULE_URL = new URL('../../src/index.js', import.meta.url).href;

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

test('rebinds to the first eligible direct button when its type changes', async () => {
  const host = mount<NguiToggleElement>(
    '<ngui-toggle><button type="button">Fallback</button></ngui-toggle>',
  );
  const fallback = getButton(host);
  const button = document.createElement('button');
  button.setAttribute('aria-pressed', 'mixed');
  host.prepend(button);
  await nextMicrotask();
  expect(fallback.getAttribute('aria-pressed')).toBe('false');

  button.setAttribute('type', 'button');
  await nextMicrotask();
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(fallback.hasAttribute('aria-pressed')).toBe(false);
  fallback.click();
  expect(host.pressed).toBe(false);
  button.click();
  expect(host.pressed).toBe(true);

  button.removeAttribute('type');
  await nextMicrotask();
  expect(button.getAttribute('aria-pressed')).toBe('mixed');
  expect(fallback.getAttribute('aria-pressed')).toBe('true');
  button.click();
  expect(host.pressed).toBe(true);
  fallback.click();
  expect(host.pressed).toBe(false);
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

test('restores replaced button attributes without writing to the button before reconciliation', async () => {
  const host = mount<NguiToggleElement>(`
    <ngui-toggle pressed disabled><button type="button">Mute</button></ngui-toggle>
  `);
  const oldButton = getButton(host);
  const replacement = document.createElement('button');
  replacement.type = 'button';
  replacement.setAttribute('aria-pressed', 'mixed');
  replacement.setAttribute('disabled', 'disabled');

  for (let reconnects = 0; reconnects < 2; reconnects += 1) {
    host.remove();
    document.body.appendChild(host);
    await nextMicrotask();
  }

  oldButton.replaceWith(replacement);
  host.pressed = false;
  host.disabled = false;
  expect(oldButton.getAttribute('aria-pressed')).toBe('true');
  expect(oldButton.disabled).toBe(true);

  await nextMicrotask();
  expect(oldButton.hasAttribute('aria-pressed')).toBe(false);
  expect(oldButton.disabled).toBe(false);
  expect(replacement.getAttribute('aria-pressed')).toBe('false');
  expect(replacement.disabled).toBe(false);

  replacement.remove();
  await nextMicrotask();
  expect(replacement.getAttribute('aria-pressed')).toBe('mixed');
  expect(replacement.getAttribute('disabled')).toBe('disabled');
});

test.each(['disconnected', 'connected'])(
  'keeps transferred button attributes when the former toggle was %s',
  async (formerState) => {
    const former = mount<NguiToggleElement>(
      '<ngui-toggle pressed disabled><button type="button">Mute</button></ngui-toggle>',
    );
    const button = getButton(former);
    const receiver = mount<NguiToggleElement>('<ngui-toggle pressed disabled></ngui-toggle>');
    receiver.remove();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.disabled).toBe(true);

    if (formerState === 'disconnected') {
      former.remove();
      expect(button.hasAttribute('aria-pressed')).toBe(false);
      expect(button.disabled).toBe(false);
    }

    receiver.append(button);
    document.body.append(receiver);
    if (formerState === 'disconnected') document.body.append(former);
    await nextMicrotask();

    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.disabled).toBe(true);
    button.click();
    expect(receiver.pressed).toBe(true);

    receiver.remove();
    expect(button.hasAttribute('aria-pressed')).toBe(false);
    expect(button.disabled).toBe(false);
  },
);

test('preserves button node, author styles, listener, and focus indication across upgrade', async () => {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  mounted.push(iframe);

  const ready = new Promise<{
    sameNode: boolean;
    borderBefore: string;
    borderAfter: string;
    markerAfter: string;
    focusVisible: boolean;
    outlineWidth: string;
    outlineStyle: string;
    authorClicks: number;
    changeCount: number;
    pressedAfter: boolean;
    ariaPressedAfter: string | null;
  }>((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      window.removeEventListener('message', onMessage);
      if (event.data?.ok) {
        resolve(event.data.value);
      } else {
        reject(new Error(event.data?.error ?? 'Upgrade preservation check failed.'));
      }
    };
    window.addEventListener('message', onMessage);
  });

  iframe.srcdoc = `<!doctype html>
<html>
  <head>
    <style>
      .author-btn {
        --author-marker: preserved;
        border: 2px solid rgb(15, 110, 160);
      }
      .author-btn:focus-visible {
        outline: 3px solid rgb(200, 30, 80);
      }
    </style>
  </head>
  <body>
    <button id="lead" type="button">Lead</button>
    <ngui-toggle id="host"><button id="btn" class="author-btn" type="button">Mute</button></ngui-toggle>
    <script type="module">
      const report = (payload) => parent.postMessage(payload, '*');
      try {
        const host = document.getElementById('host');
        const btnBefore = document.getElementById('btn');
        const borderBefore = getComputedStyle(btnBefore).borderTopColor;
        let authorClicks = 0;
        let changeCount = 0;
        btnBefore.addEventListener('click', () => { authorClicks += 1; });
        host.addEventListener('change', () => { changeCount += 1; });

        const mod = await import(${JSON.stringify(MODULE_URL)});
        mod.defineAll();

        const btnAfter = host.querySelector('button');
        const styleAfter = getComputedStyle(btnAfter);
        btnAfter.click();

        report({
          ok: true,
          value: {
            sameNode: btnAfter === btnBefore,
            borderBefore,
            borderAfter: styleAfter.borderTopColor,
            markerAfter: styleAfter.getPropertyValue('--author-marker').trim(),
            authorClicks,
            changeCount,
            pressedAfter: host.pressed,
            ariaPressedAfter: btnAfter.getAttribute('aria-pressed'),
            focusVisible: false,
            outlineWidth: '',
            outlineStyle: '',
          },
        });
      } catch (err) {
        report({ ok: false, error: err instanceof Error ? err.stack ?? err.message : String(err) });
      }
    </script>
  </body>
</html>`;

  document.body.appendChild(iframe);
  const result = await ready;
  expect(result.sameNode).toBe(true);
  expect(result.borderAfter).toBe(result.borderBefore);
  expect(result.markerAfter).toBe('preserved');
  expect(result.authorClicks).toBe(1);
  expect(result.changeCount).toBe(1);
  expect(result.pressedAfter).toBe(true);
  expect(result.ariaPressedAfter).toBe('true');

  // Verify keyboard focus indication inside the upgraded document with real Tab input.
  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    throw new Error('Expected accessible iframe document.');
  }
  const lead = doc.getElementById('lead') as HTMLButtonElement;
  const btn = doc.getElementById('btn') as HTMLButtonElement;
  win.focus();
  lead.focus();
  await userEvent.keyboard('{Tab}');
  expect(doc.activeElement).toBe(btn);
  expect(btn.matches(':focus-visible')).toBe(true);
  const focusStyle = win.getComputedStyle(btn);
  expect(focusStyle.outlineStyle).toBe('solid');
  expect(focusStyle.outlineWidth).toBe('3px');
  expect(focusStyle.outlineColor).toBe('rgb(200, 30, 80)');
});

registerLifecycleTests<NguiToggleElement, HTMLButtonElement>({
  name: 'ngui-toggle',
  actionEvent: 'change',
  releasedControlAttributes: ['aria-pressed', 'disabled'],
  createHost() {
    return document.createElement('ngui-toggle') as NguiToggleElement;
  },
  createMarkup() {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Mute';
    return { nodes: [button], control: button };
  },
  createReplacement() {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Mute (replacement)';
    return button;
  },
  async activate(control) {
    await userEvent.click(control);
  },
  readState(host) {
    const button = host.querySelector('button[type="button"]');
    return {
      pressed: host.pressed,
      hasPressedAttr: host.hasAttribute('pressed'),
      statePressed: host.matches(':state(pressed)'),
      ariaPressed: button?.getAttribute('aria-pressed') ?? null,
    };
  },
});
