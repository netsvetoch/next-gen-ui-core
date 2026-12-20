import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, NguiPopoverElement } from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

const MODULE_URL = new URL('../../src/index.js', import.meta.url).href;

const mounted: Element[] = [];
let fixtureCounter = 0;

function nextId(prefix: string): string {
  fixtureCounter += 1;
  return `${prefix}-${fixtureCounter}`;
}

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

function mountStateStyles(): HTMLStyleElement {
  return mount<HTMLStyleElement>(
    `<style>
      ngui-popover { --popover-state: closed; }
      ngui-popover:state(open) { --popover-state: open; }
    </style>`,
  );
}

function createPopoverFixture(options?: {
  includeBackground?: boolean;
  includeOutsideInput?: boolean;
  popoverAttr?: string;
  triggerAriaExpanded?: string;
}) {
  const popoverId = nextId('popover');
  const popoverAttr = options?.popoverAttr ?? 'popover="auto"';
  const ariaAttr =
    options?.triggerAriaExpanded !== undefined
      ? ` aria-expanded="${options.triggerAriaExpanded}"`
      : '';

  const background = options?.includeBackground
    ? mount<HTMLButtonElement>('<button type="button" data-background>Background action</button>')
    : null;

  const outsideInput = options?.includeOutsideInput
    ? mount<HTMLInputElement>('<input type="text" aria-label="Outside field" data-outside-input />')
    : null;

  const host = mount<NguiPopoverElement>(
    `<ngui-popover>
      <button type="button" commandfor="${popoverId}" command="toggle-popover"${ariaAttr} data-trigger>Actions</button>
      <div id="${popoverId}" ${popoverAttr} data-surface>
        <p>Popover details</p>
        <input type="text" aria-label="Filter actions" data-inside-input />
        <button type="button" data-inside-button>Apply</button>
      </div>
    </ngui-popover>`,
  );

  const trigger = host.querySelector<HTMLButtonElement>('[data-trigger]')!;
  const surface = host.querySelector<HTMLElement>('[data-surface]')!;
  const insideInput = host.querySelector<HTMLInputElement>('[data-inside-input]')!;
  const insideButton = host.querySelector<HTMLButtonElement>('[data-inside-button]')!;

  return { host, trigger, surface, insideInput, insideButton, background, outsideInput };
}

async function waitForCondition(
  predicate: () => boolean,
  message: string,
  timeoutMs = 1000,
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for condition: ${message}`);
}

function nextMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    const node = mounted.pop();
    if (node instanceof HTMLElement && node.hasAttribute('popover') && node.matches(':popover-open')) {
      node.hidePopover();
    }
    for (const popover of node?.querySelectorAll('[popover]') ?? []) {
      if (popover instanceof HTMLElement && popover.matches(':popover-open')) {
        popover.hidePopover();
      }
    }
    node?.remove();
  }
});

test('initializes closed state with read-only open, :state(open), and aria-expanded', () => {
  mountStateStyles();
  const { host, trigger, surface } = createPopoverFixture();

  expect(surface.matches(':popover-open')).toBe(false);
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(getComputedStyle(host).getPropertyValue('--popover-state').trim()).toBe('closed');

  const descriptor = Object.getOwnPropertyDescriptor(NguiPopoverElement.prototype, 'open');
  expect(typeof descriptor?.get).toBe('function');
  expect(descriptor?.set).toBeUndefined();
  expect(() => {
    (host as unknown as { open: boolean }).open = true;
  }).toThrow(TypeError);
  expect(host.open).toBe(false);
});

test('toggles once by pointer, Enter, and Space while keeping background controls operable', async () => {
  mountStateStyles();
  const { host, trigger, surface, background } = createPopoverFixture({
    includeBackground: true,
  });

  let backgroundClicks = 0;
  let toggleEvents = 0;
  background!.addEventListener('click', () => {
    backgroundClicks += 1;
  });
  surface.addEventListener('toggle', () => {
    toggleEvents += 1;
  });

  // Pointer open
  await userEvent.click(trigger);
  await waitForCondition(
    () => host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'true',
    'popover should open and sync state on pointer click',
  );
  expect(surface.matches(':popover-open')).toBe(true);
  expect(host.open).toBe(true);
  expect(getComputedStyle(host).getPropertyValue('--popover-state').trim()).toBe('open');
  expect(toggleEvents).toBe(1);

  // Pointer close
  await userEvent.click(trigger);
  await waitForCondition(
    () => !host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'false',
    'popover should close and sync state on second pointer click',
  );
  expect(surface.matches(':popover-open')).toBe(false);
  expect(host.open).toBe(false);
  expect(getComputedStyle(host).getPropertyValue('--popover-state').trim()).toBe('closed');
  expect(toggleEvents).toBe(2);

  // Keyboard Enter open
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(
    () => host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'true',
    'popover should open on Enter',
  );
  expect(toggleEvents).toBe(3);

  // Background control stays operable while popover is open (auto popover light-dismisses on click).
  await userEvent.click(background!);
  await waitForCondition(
    () => !surface.matches(':popover-open') && !host.matches(':state(open)'),
    'background click should close popover',
  );
  expect(backgroundClicks).toBe(1);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  // Keyboard Space open and close
  trigger.focus();
  await userEvent.keyboard(' ');
  await waitForCondition(
    () => host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'true',
    'popover should open on Space',
  );
  await userEvent.keyboard(' ');
  await waitForCondition(
    () => !host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'false',
    'popover should close on Space',
  );
});

test('synchronizes host and trigger when opened and hidden via the native Popover API', async () => {
  mountStateStyles();
  const { host, trigger, surface } = createPopoverFixture();

  surface.showPopover();
  expect(host.open).toBe(true);
  await waitForCondition(
    () => host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'true',
    'showPopover() should sync :state(open) and aria-expanded',
  );
  expect(getComputedStyle(host).getPropertyValue('--popover-state').trim()).toBe('open');

  surface.hidePopover();
  expect(host.open).toBe(false);
  await waitForCondition(
    () => !host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'false',
    'hidePopover() should sync :state(open) and aria-expanded',
  );
  expect(getComputedStyle(host).getPropertyValue('--popover-state').trim()).toBe('closed');

  // Coalesced show -> hide should settle on the actual closed visibility.
  surface.showPopover();
  surface.hidePopover();
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(surface.matches(':popover-open')).toBe(false);
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});

test('closes on Escape and returns focus to the invoker when focus was inside', async () => {
  mountStateStyles();
  const { host, trigger, surface, insideInput } = createPopoverFixture();

  trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => host.matches(':state(open)'), 'popover should open');

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(insideInput);

  let expandedOnFocusReturn: string | null = null;
  let stateOpenOnFocusReturn: boolean | null = null;
  trigger.addEventListener(
    'focus',
    () => {
      expandedOnFocusReturn = trigger.getAttribute('aria-expanded');
      stateOpenOnFocusReturn = host.matches(':state(open)');
    },
    { once: true },
  );

  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !surface.matches(':popover-open') && !host.matches(':state(open)'),
    'Escape should close the popover',
  );
  expect(expandedOnFocusReturn).toBe('false');
  expect(stateOpenOnFocusReturn).toBe(false);
  expect(host.open).toBe(false);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger);
});

test('closes on Escape without stealing focus if the trigger is removed or disabled', async () => {
  mountStateStyles();
  const first = createPopoverFixture();

  first.trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => first.host.matches(':state(open)'), 'first popover should open');
  first.insideInput.focus();
  first.trigger.disabled = true;

  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !first.surface.matches(':popover-open') && !first.host.matches(':state(open)'),
    'Escape should close popover when trigger is disabled',
  );
  expect(document.activeElement).not.toBe(first.trigger);

  const second = createPopoverFixture();
  second.trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => second.host.matches(':state(open)'), 'second popover should open');
  second.insideInput.focus();
  second.trigger.remove();

  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !second.surface.matches(':popover-open') && !second.host.matches(':state(open)'),
    'Escape should close popover cleanly when trigger is removed',
  );
  expect(second.host.open).toBe(false);
});

test('closes on outside activation and preserves focus on the clicked input', async () => {
  mountStateStyles();
  const { host, trigger, surface, insideInput, outsideInput } = createPopoverFixture({
    includeOutsideInput: true,
  });

  trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => host.matches(':state(open)'), 'popover should open');
  insideInput.focus();
  expect(document.activeElement).toBe(insideInput);

  await userEvent.click(outsideInput!);
  await waitForCondition(
    () => !surface.matches(':popover-open') && !host.matches(':state(open)'),
    'outside click should close the popover',
  );
  expect(host.open).toBe(false);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(outsideInput);
});

test('does not let a prevented Escape inside the popover steal focus on a later outside click', async () => {
  mountStateStyles();
  const { host, trigger, surface, insideInput, outsideInput } = createPopoverFixture({
    includeOutsideInput: true,
  });

  insideInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
    }
  });

  trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => host.matches(':state(open)'), 'popover should open');
  insideInput.focus();

  await userEvent.keyboard('{Escape}');
  await new Promise((resolve) => setTimeout(resolve, 30));

  await userEvent.click(outsideInput!);
  await waitForCondition(
    () => !surface.matches(':popover-open') && !host.matches(':state(open)'),
    'outside click should close the popover',
  );
  expect(document.activeElement).toBe(outsideInput);
});

test('handles Escape followed by an unrelated dismissal without stealing focus from a chosen destination', async () => {
  mountStateStyles();
  const { host, trigger, surface, insideInput, outsideInput } = createPopoverFixture({
    includeOutsideInput: true,
  });

  trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => host.matches(':state(open)'), 'popover should open');
  insideInput.focus();

  // Close the popover via script while simultaneously focusing outsideInput.
  surface.addEventListener(
    'toggle',
    () => {
      if (!surface.matches(':popover-open')) {
        // Native close completed; verify we don't override a focus move before toggle settles.
      }
    },
    { once: true },
  );

  // Stop the Escape event inside a nested control so the popover stays open, then close on outside input click.
  insideInput.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
      }
    },
    { once: true },
  );

  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !surface.matches(':popover-open'),
    'browser Escape still closes the popover even if keydown propagation stops inside',
  );
  expect(document.activeElement).toBe(trigger);

  // Now open again, move focus to outsideInput from script, and verify hidePopover keeps it there.
  trigger.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => host.matches(':state(open)'), 'popover should reopen');
  insideInput.focus();
  outsideInput!.focus();
  surface.hidePopover();
  await waitForCondition(() => !host.matches(':state(open)'), 'hidePopover should close popover');
  expect(document.activeElement).toBe(outsideInput);
});

test('only tracks direct auto popovers and matching type="button" toggle-popover triggers', async () => {
  mountStateStyles();

  // Bare `popover` attribute defaults to auto and should be tracked.
  const bare = createPopoverFixture({ popoverAttr: 'popover' });
  bare.surface.showPopover();
  await waitForCondition(() => bare.host.matches(':state(open)'), 'bare popover should be tracked');
  expect(bare.trigger.getAttribute('aria-expanded')).toBe('true');
  bare.surface.hidePopover();

  // External target, manual/hint popovers, nested popover, and implicit submit button are ignored.
  const externalId = nextId('external-popover');
  const nestedId = nextId('nested-popover');
  const manualId = nextId('manual-popover');
  const hintId = nextId('hint-popover');
  const primaryId = nextId('primary-popover');

  const externalSurface = mount<HTMLElement>(`<div id="${externalId}" popover="auto">External</div>`);
  const host = mount<NguiPopoverElement>(
    `<ngui-popover>
      <button type="button" commandfor="${externalId}" command="toggle-popover" data-external-trigger>External trigger</button>
      <button commandfor="${primaryId}" command="toggle-popover" data-implicit-submit>Implicit submit</button>
      <button type="button" commandfor="${primaryId}" command="toggle-popover" data-primary-trigger>Primary trigger</button>
      <div><div id="${nestedId}" popover="auto">Nested</div></div>
      <div id="${manualId}" popover="manual">Manual</div>
      <div id="${hintId}" popover="hint">Hint</div>
      <div id="${primaryId}" popover="auto" data-primary-surface>Primary</div>
    </ngui-popover>`,
  );

  const externalTrigger = host.querySelector<HTMLButtonElement>('[data-external-trigger]')!;
  const implicitSubmit = host.querySelector<HTMLButtonElement>('[data-implicit-submit]')!;
  const primaryTrigger = host.querySelector<HTMLButtonElement>('[data-primary-trigger]')!;
  const nestedSurface = document.getElementById(nestedId)!;
  const manualSurface = document.getElementById(manualId)!;
  const hintSurface = document.getElementById(hintId)!;
  const primarySurface = document.getElementById(primaryId)!;

  expect(externalTrigger.hasAttribute('aria-expanded')).toBe(false);
  expect(implicitSubmit.hasAttribute('aria-expanded')).toBe(false);
  expect(primaryTrigger.getAttribute('aria-expanded')).toBe('false');

  externalSurface.showPopover();
  nestedSurface.showPopover();
  manualSurface.showPopover();
  hintSurface.showPopover();
  await new Promise((resolve) => setTimeout(resolve, 30));

  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  expect(primaryTrigger.getAttribute('aria-expanded')).toBe('false');

  externalSurface.hidePopover();
  nestedSurface.hidePopover();
  manualSurface.hidePopover();
  hintSurface.hidePopover();

  primarySurface.showPopover();
  await waitForCondition(() => host.matches(':state(open)'), 'primary auto popover should open host');
  expect(primaryTrigger.getAttribute('aria-expanded')).toBe('true');
});

test('replaces surface cleanly, ignores removed surface events, and cleans up only library-added aria-expanded', async () => {
  mountStateStyles();
  const { host, trigger, surface } = createPopoverFixture();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  // Author-owned aria-expanded is preserved on release (value synced while bound).
  const authored = createPopoverFixture({ triggerAriaExpanded: 'true' });
  expect(authored.trigger.getAttribute('aria-expanded')).toBe('false');

  const authoredReplacementId = nextId('authored-replacement-pop');
  const authoredReplacementTrigger = document.createElement('button');
  authoredReplacementTrigger.type = 'button';
  authoredReplacementTrigger.setAttribute('commandfor', authored.surface.id);
  authoredReplacementTrigger.setAttribute('command', 'toggle-popover');
  authoredReplacementTrigger.textContent = 'Replacement';
  authored.surface.id = authoredReplacementId;
  authoredReplacementTrigger.setAttribute('commandfor', authoredReplacementId);
  authored.trigger.replaceWith(authoredReplacementTrigger);
  await nextMicrotask();
  expect(authored.trigger.hasAttribute('aria-expanded')).toBe(true);
  expect(authoredReplacementTrigger.getAttribute('aria-expanded')).toBe('false');

  // Library-added aria-expanded is removed when the trigger is replaced.
  const replacementSurfaceId = nextId('replacement-pop');
  const replacementSurface = document.createElement('div');
  replacementSurface.id = replacementSurfaceId;
  replacementSurface.setAttribute('popover', 'auto');
  replacementSurface.textContent = 'Replacement surface';

  const replacementTrigger = document.createElement('button');
  replacementTrigger.type = 'button';
  replacementTrigger.setAttribute('commandfor', replacementSurfaceId);
  replacementTrigger.setAttribute('command', 'toggle-popover');
  replacementTrigger.textContent = 'Replacement trigger';

  trigger.replaceWith(replacementTrigger);
  surface.replaceWith(replacementSurface);
  await nextMicrotask();

  expect(trigger.hasAttribute('aria-expanded')).toBe(false);
  expect(replacementTrigger.getAttribute('aria-expanded')).toBe('false');

  // Removed surface must no longer affect the former host.
  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(surface);
  surface.showPopover();
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  expect(replacementTrigger.getAttribute('aria-expanded')).toBe('false');
  surface.hidePopover();

  await userEvent.click(replacementTrigger);
  await waitForCondition(
    () => host.matches(':state(open)') && replacementTrigger.getAttribute('aria-expanded') === 'true',
    'replacement pair should operate normally',
  );
});

test('preserves an author edit to aria-expanded when replacing the trigger', async () => {
  const { trigger } = createPopoverFixture();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  const replacement = trigger.cloneNode(true) as HTMLButtonElement;
  replacement.removeAttribute('aria-expanded');
  trigger.setAttribute('aria-expanded', 'true');
  trigger.replaceWith(replacement);
  await nextMicrotask();

  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(replacement.getAttribute('aria-expanded')).toBe('false');
});

test('retains aria-expanded when a receiving popover binds before the former host releases it', async () => {
  const { trigger, surface } = createPopoverFixture();
  const receiver = mount<NguiPopoverElement>('<ngui-popover></ngui-popover>');
  receiver.remove();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  receiver.append(trigger, surface);
  document.body.append(receiver);
  await nextMicrotask();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  trigger.click();
  await waitForCondition(() => trigger.getAttribute('aria-expanded') === 'true', 'receiver should open');
  expect(receiver.open).toBe(true);

  receiver.remove();
  expect(trigger.hasAttribute('aria-expanded')).toBe(false);
});

test('preserves trigger node, author styles, listener, and focus indication across upgrade', async () => {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  mounted.push(iframe);

  const ready = new Promise<{
    sameNode: boolean;
    borderBefore: string;
    borderAfter: string;
    markerAfter: string;
    authorClicks: number;
    openAfter: boolean;
    ariaExpandedAfter: string | null;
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
    <ngui-popover id="host">
      <button id="btn" class="author-btn" type="button" commandfor="pop" command="toggle-popover">Menu</button>
      <div id="pop" popover="auto">Options</div>
    </ngui-popover>
    <script type="module">
      const report = (payload) => parent.postMessage(payload, '*');
      try {
        const host = document.getElementById('host');
        const btnBefore = document.getElementById('btn');
        const borderBefore = getComputedStyle(btnBefore).borderTopColor;
        let authorClicks = 0;
        btnBefore.addEventListener('click', () => { authorClicks += 1; });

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
            openAfter: host.open,
            ariaExpandedAfter: btnAfter.getAttribute('aria-expanded'),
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
  expect(result.openAfter).toBe(true);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    throw new Error('Expected accessible iframe document.');
  }
  const btn = doc.getElementById('btn') as HTMLButtonElement;
  await waitForCondition(
    () => btn.getAttribute('aria-expanded') === 'true',
    'upgraded trigger should sync aria-expanded after toggle settles',
  );
  const lead = doc.getElementById('lead') as HTMLButtonElement;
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

registerLifecycleTests<NguiPopoverElement, HTMLButtonElement>({
  name: 'ngui-popover',
  createHost() {
    return document.createElement('ngui-popover') as NguiPopoverElement;
  },
  createMarkup() {
    const id = nextId('lifecycle-pop');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('commandfor', id);
    button.setAttribute('command', 'toggle-popover');
    button.textContent = 'Toggle popover';

    const surface = document.createElement('div');
    surface.id = id;
    surface.setAttribute('popover', 'auto');
    surface.textContent = 'Popover content';

    return { nodes: [button, surface], control: button };
  },
  createReplacement({ host }) {
    // Re-ID the surface so the shared harness can assert library-level isolation
    // without native commandfor retargeting the same surface ID. Same-ID native
    // invoker retention is covered explicitly in the test below.
    const surface = host.querySelector('[popover="auto"]');
    if (!(surface instanceof HTMLElement)) {
      throw new Error('Expected direct popover surface.');
    }
    const nextSurfaceId = nextId('lifecycle-pop-replaced');
    surface.id = nextSurfaceId;

    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('commandfor', nextSurfaceId);
    button.setAttribute('command', 'toggle-popover');
    button.textContent = 'Toggle popover (replacement)';
    return button;
  },
  async activate(control) {
    await userEvent.click(control);
    await new Promise((resolve) => setTimeout(resolve, 20));
  },
  readState(host) {
    const surface = host.querySelector('[popover="auto"]');
    const trigger = host.querySelector('button[type="button"]');
    return {
      open: host.open,
      popoverOpen: surface instanceof HTMLElement ? surface.matches(':popover-open') : false,
      stateOpen: host.matches(':state(open)'),
      ariaExpanded: trigger?.getAttribute('aria-expanded') ?? null,
    };
  },
});

test('releases aria-expanded while keeping author-owned commandfor active on same-ID trigger replacement', async () => {
  mountStateStyles();
  const { host, trigger, surface } = createPopoverFixture();
  const popoverId = surface.id;
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  const replacement = document.createElement('button');
  replacement.type = 'button';
  replacement.setAttribute('commandfor', popoverId);
  replacement.setAttribute('command', 'toggle-popover');
  replacement.textContent = 'Actions (replacement)';

  trigger.replaceWith(replacement);
  await nextMicrotask();

  // Library-added aria-expanded moves to the replacement; author-owned commandfor stays untouched.
  expect(trigger.hasAttribute('aria-expanded')).toBe(false);
  expect(trigger.getAttribute('commandfor')).toBe(popoverId);
  expect(trigger.getAttribute('command')).toBe('toggle-popover');
  expect(replacement.getAttribute('aria-expanded')).toBe('false');

  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(trigger);

  // Reinserted removed trigger still toggles the surface natively, while the host updates only
  // its current replacement trigger and never re-adds aria-expanded to the removed node.
  await userEvent.click(trigger);
  await waitForCondition(
    () =>
      surface.matches(':popover-open') &&
      host.open &&
      host.matches(':state(open)') &&
      replacement.getAttribute('aria-expanded') === 'true',
    'removed trigger with retained popover ID should still toggle the native popover',
  );
  expect(trigger.hasAttribute('aria-expanded')).toBe(false);

  await userEvent.click(trigger);
  await waitForCondition(
    () =>
      !surface.matches(':popover-open') &&
      !host.open &&
      !host.matches(':state(open)') &&
      replacement.getAttribute('aria-expanded') === 'false',
    'removed trigger should natively close the popover',
  );
  expect(trigger.hasAttribute('aria-expanded')).toBe(false);

  await userEvent.click(replacement);
  await waitForCondition(
    () =>
      surface.matches(':popover-open') &&
      host.open &&
      host.matches(':state(open)') &&
      replacement.getAttribute('aria-expanded') === 'true',
    'replacement trigger should still open the popover',
  );
  expect(trigger.hasAttribute('aria-expanded')).toBe(false);
});

test('reconciles aria-expanded and rebinds listeners when a trigger is replaced while disconnected', async () => {
  mountStateStyles();
  const { host, trigger, surface } = createPopoverFixture();
  const popoverId = surface.id;

  // Open the popover so the library-owned trigger carries aria-expanded="true".
  await userEvent.click(trigger);
  await waitForCondition(
    () => host.open && host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'true',
    'popover should open before disconnect',
  );

  // Disconnect, replace the trigger, and reuse the former button elsewhere in the DOM.
  host.remove();
  const replacement = document.createElement('button');
  replacement.type = 'button';
  replacement.setAttribute('commandfor', popoverId);
  replacement.setAttribute('command', 'toggle-popover');
  replacement.textContent = 'Replacement after disconnect';
  trigger.replaceWith(replacement);

  const reusedContainer = mount<HTMLDivElement>('<div></div>');
  reusedContainer.appendChild(trigger);

  document.body.appendChild(host);
  await nextMicrotask();

  expect(trigger.hasAttribute('aria-expanded')).toBe(false);
  expect(replacement.getAttribute('aria-expanded')).toBe('false');

  // Reconnecting with the retained surface must reattach toggle listeners.
  await userEvent.click(replacement);
  await waitForCondition(
    () =>
      surface.matches(':popover-open') &&
      host.open &&
      host.matches(':state(open)') &&
      replacement.getAttribute('aria-expanded') === 'true',
    'retained surface should stay synchronized after reconnect and trigger replacement',
  );
  expect(trigger.hasAttribute('aria-expanded')).toBe(false);

  // Author-provided aria-expanded on a former trigger must remain intact across disconnect replacement.
  const authored = createPopoverFixture({ triggerAriaExpanded: 'true' });
  const authoredId = authored.surface.id;
  authored.host.remove();
  const authoredReplacement = document.createElement('button');
  authoredReplacement.type = 'button';
  authoredReplacement.setAttribute('commandfor', authoredId);
  authoredReplacement.setAttribute('command', 'toggle-popover');
  authoredReplacement.textContent = 'Authored replacement';
  authored.trigger.replaceWith(authoredReplacement);

  document.body.appendChild(authored.host);
  await nextMicrotask();

  expect(authored.trigger.hasAttribute('aria-expanded')).toBe(true);
  expect(authoredReplacement.getAttribute('aria-expanded')).toBe('false');
});

test('keeps a transferred popover working when its former host reconnects', async () => {
  const { host, trigger, surface } = createPopoverFixture();
  const receiver = mount<NguiPopoverElement>('<ngui-popover></ngui-popover>');

  host.remove();
  receiver.append(trigger, surface);
  await nextMicrotask();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  document.body.appendChild(host);
  expect(host.open).toBe(false);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  await userEvent.click(trigger);
  await waitForCondition(
    () => receiver.open && trigger.getAttribute('aria-expanded') === 'true',
    'transferred trigger should open the popover and report its state',
  );
  expect(host.matches(':state(open)')).toBe(false);

  receiver.remove();
  expect(trigger.hasAttribute('aria-expanded')).toBe(false);
});
