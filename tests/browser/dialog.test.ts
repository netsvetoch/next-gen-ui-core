import { afterEach, beforeAll, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { defineAll, NguiDialogElement } from '../../src/index.js';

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
      ngui-dialog { --dialog-state: closed; }
      ngui-dialog:state(open) { --dialog-state: open; }
    </style>`,
  );
}

function createDialogFixture(options?: { includeBackground?: boolean }) {
  const dialogId = nextId('dialog');
  const titleId = nextId('dialog-title');
  const background = options?.includeBackground
    ? mount<HTMLButtonElement>('<button type="button" data-background>Background action</button>')
    : null;

  const host = mount<NguiDialogElement>(
    `<ngui-dialog>
      <button type="button" commandfor="${dialogId}" command="show-modal" data-opener>Open settings</button>
      <dialog id="${dialogId}" aria-labelledby="${titleId}">
        <h2 id="${titleId}">Settings</h2>
        <label>Name <input type="text" autofocus data-input /></label>
        <button type="button" commandfor="${dialogId}" command="close" data-close>Done</button>
      </dialog>
    </ngui-dialog>`,
  );

  const opener = host.querySelector<HTMLButtonElement>('[data-opener]')!;
  const dialog = host.querySelector<HTMLDialogElement>('dialog')!;
  const title = host.querySelector<HTMLHeadingElement>(`#${titleId}`)!;
  const input = host.querySelector<HTMLInputElement>('[data-input]')!;
  const closeButton = host.querySelector<HTMLButtonElement>('[data-close]')!;

  return { host, opener, dialog, title, input, closeButton, background };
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
    if (node instanceof HTMLDialogElement && node.open) {
      node.close();
    }
    for (const dialog of node?.querySelectorAll('dialog[open]') ?? []) {
      if (dialog instanceof HTMLDialogElement) dialog.close();
    }
    node?.remove();
  }
});

test('initializes closed state with read-only open property and :state(open)', () => {
  mountStateStyles();
  const { host, dialog } = createDialogFixture();

  expect(dialog.open).toBe(false);
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  expect(getComputedStyle(host).getPropertyValue('--dialog-state').trim()).toBe('closed');

  const descriptor = Object.getOwnPropertyDescriptor(NguiDialogElement.prototype, 'open');
  expect(typeof descriptor?.get).toBe('function');
  expect(descriptor?.set).toBeUndefined();
  expect(() => {
    (host as unknown as { open: boolean }).open = true;
  }).toThrow(TypeError);
  expect(host.open).toBe(false);
});

test('opens modally by keyboard command with autofocus, inert background, and :state(open)', async () => {
  mountStateStyles();
  const { host, opener, dialog, title, input, background } = createDialogFixture({
    includeBackground: true,
  });

  let backgroundClicks = 0;
  background!.addEventListener('click', () => {
    backgroundClicks += 1;
  });

  expect(dialog.getAttribute('aria-labelledby')).toBe(title.id);
  expect(title.textContent).toBe('Settings');

  opener.focus();
  expect(document.activeElement).toBe(opener);

  await userEvent.keyboard('{Enter}');
  await waitForCondition(
    () => host.matches(':state(open)'),
    'host :state(open) should match after opening via command="show-modal"',
  );

  expect(dialog.open).toBe(true);
  expect(dialog.matches(':modal')).toBe(true);
  expect(host.open).toBe(true);
  expect(getComputedStyle(host).getPropertyValue('--dialog-state').trim()).toBe('open');
  expect(document.activeElement).toBe(input);

  // Background must remain inert while the modal is open.
  background!.focus();
  expect(document.activeElement).toBe(input);
  await userEvent.click(background!, { force: true });
  expect(backgroundClicks).toBe(0);
});

test('synchronizes open and :state(open) when opened and closed from script via showModal() and close()', async () => {
  mountStateStyles();
  const { host, opener, dialog } = createDialogFixture();

  opener.focus();
  dialog.showModal();
  expect(host.open).toBe(true);

  await waitForCondition(
    () => host.matches(':state(open)'),
    'host :state(open) should match after showModal()',
  );
  expect(dialog.matches(':modal')).toBe(true);
  expect(getComputedStyle(host).getPropertyValue('--dialog-state').trim()).toBe('open');

  dialog.close();
  expect(host.open).toBe(false);

  await waitForCondition(
    () => !host.matches(':state(open)'),
    'host :state(open) should clear after close()',
  );
  expect(getComputedStyle(host).getPropertyValue('--dialog-state').trim()).toBe('closed');
  expect(document.activeElement).toBe(opener);
});

test('closes via command="close", restores focus, and makes background operable', async () => {
  mountStateStyles();
  const { host, opener, dialog, closeButton, background } = createDialogFixture({
    includeBackground: true,
  });

  let backgroundClicks = 0;
  background!.addEventListener('click', () => {
    backgroundClicks += 1;
  });

  opener.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(
    () => host.matches(':state(open)'),
    'dialog should open before closing via command="close"',
  );

  await userEvent.click(closeButton);
  await waitForCondition(
    () => !dialog.open && !host.matches(':state(open)'),
    'dialog and :state(open) should close after command="close"',
  );

  expect(dialog.matches(':modal')).toBe(false);
  expect(host.open).toBe(false);
  expect(getComputedStyle(host).getPropertyValue('--dialog-state').trim()).toBe('closed');
  expect(document.activeElement).toBe(opener);

  await userEvent.click(background!);
  expect(backgroundClicks).toBe(1);
});

test('closes on Escape, restores focus, and makes background operable', async () => {
  mountStateStyles();
  const { host, opener, dialog, input, background } = createDialogFixture({
    includeBackground: true,
  });

  let backgroundClicks = 0;
  background!.addEventListener('click', () => {
    backgroundClicks += 1;
  });

  opener.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(
    () => host.matches(':state(open)'),
    'dialog should open before pressing Escape',
  );
  expect(document.activeElement).toBe(input);

  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !dialog.open && !host.matches(':state(open)'),
    'dialog and :state(open) should close after Escape',
  );

  expect(dialog.matches(':modal')).toBe(false);
  expect(host.open).toBe(false);
  expect(document.activeElement).toBe(opener);

  await userEvent.click(background!);
  expect(backgroundClicks).toBe(1);
});

test('stays modal with focus inside and host open when cancel event is prevented on Escape', async () => {
  mountStateStyles();
  const { host, opener, dialog, input, closeButton } = createDialogFixture();

  let cancelPrevented = false;
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault();
      cancelPrevented = event.defaultPrevented;
    },
    { once: true },
  );

  opener.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(
    () => host.matches(':state(open)'),
    'dialog should open before Escape cancellation test',
  );
  expect(document.activeElement).toBe(input);

  await userEvent.keyboard('{Escape}');
  await waitForCondition(() => cancelPrevented, 'Escape should dispatch a cancelable cancel event');
  // Allow a brief tick for any unwanted close/toggle tasks to settle.
  await new Promise((resolve) => setTimeout(resolve, 30));

  expect(dialog.open).toBe(true);
  expect(dialog.matches(':modal')).toBe(true);
  expect(host.open).toBe(true);
  expect(host.matches(':state(open)')).toBe(true);
  expect(getComputedStyle(host).getPropertyValue('--dialog-state').trim()).toBe('open');
  expect(dialog.contains(document.activeElement)).toBe(true);

  await userEvent.click(closeButton);
  await waitForCondition(
    () => !dialog.open && !host.matches(':state(open)'),
    'dialog should close cleanly once explicitly dismissed',
  );
  expect(document.activeElement).toBe(opener);
});

test('only tracks the first direct dialog child and ignores removed or detached dialogs', async () => {
  mountStateStyles();
  const nestedId = nextId('nested-dialog');
  const primaryId = nextId('primary-dialog');
  const secondaryId = nextId('secondary-dialog');

  const host = mount<NguiDialogElement>(
    `<ngui-dialog>
      <div><dialog id="${nestedId}" aria-label="Nested"></dialog></div>
      <dialog id="${primaryId}" aria-label="Primary"></dialog>
      <dialog id="${secondaryId}" aria-label="Secondary"></dialog>
    </ngui-dialog>`,
  );

  const nested = document.getElementById(nestedId) as HTMLDialogElement;
  const primary = document.getElementById(primaryId) as HTMLDialogElement;
  const secondary = document.getElementById(secondaryId) as HTMLDialogElement;

  nested.show();
  secondary.show();
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);

  // Close secondary so we can separately assert clearing when primary leaves.
  secondary.close();
  await waitForCondition(() => !secondary.open, 'secondary should close');

  primary.showModal();
  await waitForCondition(() => host.matches(':state(open)'), 'primary dialog should open host');
  expect(host.open).toBe(true);

  // Move primary out synchronously and trigger state change before MutationObserver runs.
  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(primary);
  expect(host.open).toBe(false);
  primary.dispatchEvent(new Event('toggle'));
  primary.show();
  await nextMicrotask();
  await waitForCondition(
    () => !host.matches(':state(open)'),
    'removing primary dialog should clear host :state(open)',
  );
  expect(host.open).toBe(false);

  // Events on the removed primary dialog must no longer affect the former host.
  primary.close();
  primary.showModal();
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  primary.close();

  // After primary leaves, secondary becomes the first direct dialog child.
  secondary.showModal();
  await waitForCondition(
    () => host.matches(':state(open)'),
    'promoted direct dialog should become tracked',
  );
  expect(host.open).toBe(true);
});

test('handles late child insertion, replacement, and repeated reconnection while preserving author affordances', async () => {
  mountStateStyles();
  const authorStyle = mount<HTMLStyleElement>(
    `<style>
      .ngui-dialog-author-btn {
        --author-style-marker: author-owned;
        border: 2px solid rgb(10, 90, 140);
      }
      .ngui-dialog-author-btn:focus-visible {
        outline: 3px solid rgb(200, 30, 80);
        outline-offset: 2px;
      }
    </style>`,
  );
  expect(authorStyle.sheet).not.toBeNull();

  const lead = mount<HTMLButtonElement>('<button type="button">Focus lead-in</button>');
  const host = mount<NguiDialogElement>('<ngui-dialog></ngui-dialog>');
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);

  const dialogId = nextId('late-dialog');
  const titleId = nextId('late-title');
  const opener = document.createElement('button');
  opener.type = 'button';
  opener.className = 'ngui-dialog-author-btn';
  opener.setAttribute('commandfor', dialogId);
  opener.setAttribute('command', 'show-modal');
  opener.textContent = 'Open late';

  let authorClicks = 0;
  opener.addEventListener('click', () => {
    authorClicks += 1;
  });

  const dialog = document.createElement('dialog');
  dialog.id = dialogId;
  dialog.setAttribute('aria-labelledby', titleId);
  dialog.innerHTML = `<h2 id="${titleId}">Late dialog</h2><button type="button" commandfor="${dialogId}" command="close">Close</button>`;

  host.append(opener, dialog);
  await nextMicrotask();

  // Verify author styles, listener, node identity, and keyboard focus indication.
  expect(host.contains(opener)).toBe(true);
  expect(getComputedStyle(opener).getPropertyValue('--author-style-marker').trim()).toBe(
    'author-owned',
  );
  expect(getComputedStyle(opener).borderTopColor).toBe('rgb(10, 90, 140)');
  lead.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(opener);
  expect(opener.matches(':focus-visible')).toBe(true);
  expect(getComputedStyle(opener).outlineColor).toBe('rgb(200, 30, 80)');

  await userEvent.click(opener);
  await waitForCondition(() => host.matches(':state(open)'), 'late dialog should open');
  expect(host.open).toBe(true);
  expect(authorClicks).toBe(1);

  dialog.close();
  await waitForCondition(() => !host.matches(':state(open)'), 'late dialog should close');

  // Replace the dialog node with a fresh one.
  const replacementId = nextId('replacement-dialog');
  const replacement = document.createElement('dialog');
  replacement.id = replacementId;
  replacement.setAttribute('aria-label', 'Replacement dialog');
  opener.setAttribute('commandfor', replacementId);
  dialog.replaceWith(replacement);
  await nextMicrotask();

  // Events on the removed dialog must not affect the host.
  dialog.dispatchEvent(new Event('toggle'));
  document.body.appendChild(dialog);
  mounted.push(dialog);
  dialog.showModal();
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  dialog.close();

  // Disconnect and reconnect twice, ensuring single state tracking and author affordances remain intact.
  host.remove();
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  document.body.appendChild(host);
  await nextMicrotask();

  host.remove();
  document.body.appendChild(host);
  await nextMicrotask();

  expect(getComputedStyle(opener).getPropertyValue('--author-style-marker').trim()).toBe(
    'author-owned',
  );
  lead.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(opener);
  expect(opener.matches(':focus-visible')).toBe(true);

  await userEvent.click(opener);
  await waitForCondition(() => host.matches(':state(open)'), 'replacement dialog should open after reconnect');
  expect(host.open).toBe(true);
  expect(replacement.matches(':modal')).toBe(true);
  expect(authorClicks).toBe(2);
});

test('exposes accessible names and complete modal keyboard flow in Canary', async () => {
  mountStateStyles();
  const lead = mount<HTMLButtonElement>('<button type="button">Lead</button>');
  const { host, opener, dialog, input, closeButton } = createDialogFixture();

  lead.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(opener);
  expect(opener.matches(':focus-visible')).toBe(true);

  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => host.matches(':state(open)'), 'dialog should open via Enter');

  const namedDialog = page.getByRole('dialog', { name: 'Settings' });
  await expect.element(namedDialog).toBeVisible();
  expect(namedDialog.element()).toBe(dialog);
  expect(document.activeElement).toBe(input);

  // Tab moves inside the modal and never reaches the inert background lead button.
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(closeButton);

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).not.toBe(lead);
  if (document.activeElement === document.body) {
    // Native Chrome modal dialogs may cycle through browser chrome between the
    // last and first focusable control; the next Tab returns to the input.
    await userEvent.keyboard('{Tab}');
  }
  expect(document.activeElement).toBe(input);

  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  if (document.activeElement === document.body) {
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  }
  expect(document.activeElement).toBe(closeButton);

  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !dialog.open && !host.matches(':state(open)'),
    'dialog should close on Escape',
  );
  expect(document.activeElement).toBe(opener);

  // Also verify aria-label naming when no visible heading exists.
  const ariaId = nextId('aria-label-dialog');
  const ariaHost = mount<NguiDialogElement>(
    `<ngui-dialog>
      <button type="button" commandfor="${ariaId}" command="show-modal">Quick note</button>
      <dialog id="${ariaId}" aria-label="Quick note">
        <button type="button" commandfor="${ariaId}" command="close">Close</button>
      </dialog>
    </ngui-dialog>`,
  );
  const ariaOpener = ariaHost.querySelector<HTMLButtonElement>('button[command="show-modal"]')!;
  await userEvent.click(ariaOpener);
  await waitForCondition(() => ariaHost.matches(':state(open)'), 'aria-label dialog should open');

  const ariaNamedDialog = page.getByRole('dialog', { name: 'Quick note' });
  await expect.element(ariaNamedDialog).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await waitForCondition(() => !ariaHost.matches(':state(open)'), 'aria-label dialog should close');
  expect(document.activeElement).toBe(ariaOpener);
});

test('closes cleanly without throwing when opener is removed before dismissal', async () => {
  mountStateStyles();
  const { host, opener, dialog } = createDialogFixture();

  opener.focus();
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => host.matches(':state(open)'), 'dialog should open');

  opener.remove();
  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !dialog.open && !host.matches(':state(open)'),
    'dialog should close cleanly even when opener is gone',
  );
  expect(host.open).toBe(false);
});

test('keeps author-owned commandfor active when a replaced opener retains the same dialog ID', async () => {
  mountStateStyles();
  const { host, opener, dialog } = createDialogFixture();
  const dialogId = dialog.id;

  const replacement = document.createElement('button');
  replacement.type = 'button';
  replacement.setAttribute('commandfor', dialogId);
  replacement.setAttribute('command', 'show-modal');
  replacement.textContent = 'Open settings (replacement)';

  opener.replaceWith(replacement);
  await nextMicrotask();

  // The library leaves author-owned commandfor intact.
  expect(opener.getAttribute('commandfor')).toBe(dialogId);
  expect(opener.getAttribute('command')).toBe('show-modal');

  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(opener);

  await userEvent.click(replacement);
  await waitForCondition(
    () => dialog.open && dialog.matches(':modal') && host.open && host.matches(':state(open)'),
    'replacement opener should open the dialog',
  );
  dialog.close();
  await waitForCondition(
    () => !dialog.open && !host.open && !host.matches(':state(open)'),
    'dialog should close before testing removed opener',
  );

  // Reinserted removed opener still operates the surface via its native commandfor relationship;
  // the host faithfully mirrors the dialog's resulting native open state.
  await userEvent.click(opener);
  await waitForCondition(
    () => dialog.open && dialog.matches(':modal') && host.open && host.matches(':state(open)'),
    'removed opener with retained dialog ID should still invoke the native dialog',
  );
  dialog.close();
  await waitForCondition(
    () => !dialog.open && !host.open && !host.matches(':state(open)'),
    'dialog should close after removed opener invocation',
  );
});
