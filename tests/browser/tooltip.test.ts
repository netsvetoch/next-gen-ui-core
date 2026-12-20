import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, NguiPopoverElement, NguiTooltipElement } from '../../src/index.js';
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
      ngui-tooltip { --tooltip-state: closed; }
      ngui-tooltip:state(open) { --tooltip-state: open; }
    </style>`,
  );
}

function createTooltipFixture(options?: {
  triggerTag?: 'button' | 'a';
  href?: string;
  label?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  hintText?: string;
  hintRole?: string;
  popoverAttr?: string;
  hintId?: string;
  includeLead?: boolean;
  includeTrail?: boolean;
  includeHelpText?: boolean;
}) {
  const hintId = options?.hintId ?? nextId('tooltip-hint');
  const helpId = options?.includeHelpText ? nextId('tooltip-help') : null;
  const triggerTag = options?.triggerTag ?? 'button';
  const popoverAttr = options?.popoverAttr ?? 'popover="hint"';
  const roleAttr = options?.hintRole !== undefined ? ` role="${options.hintRole}"` : '';
  const ariaLabelAttr =
    options?.ariaLabel !== undefined ? ` aria-label="${options.ariaLabel}"` : '';

  const describedByTokens: string[] = [];
  if (helpId) describedByTokens.push(helpId);
  if (options?.ariaDescribedBy) describedByTokens.push(options.ariaDescribedBy);
  const describedByAttr =
    describedByTokens.length > 0 ? ` aria-describedby="${describedByTokens.join(' ')}"` : '';

  const lead = options?.includeLead
    ? mount<HTMLButtonElement>('<button type="button" data-lead>Before trigger</button>')
    : null;
  const helpText = helpId
    ? mount<HTMLParagraphElement>(`<p id="${helpId}" data-help>Existing help text</p>`)
    : null;

  const triggerMarkup =
    triggerTag === 'a'
      ? `<a href="${options?.href ?? '#tooltip-target'}" interestfor="${hintId}"${ariaLabelAttr}${describedByAttr} data-trigger>${options?.label ?? 'Docs'}</a>`
      : `<button type="button" interestfor="${hintId}"${ariaLabelAttr}${describedByAttr} data-trigger>${options?.label ?? 'Info'}</button>`;

  const host = mount<NguiTooltipElement>(
    `<ngui-tooltip>
      ${triggerMarkup}
      <div id="${hintId}" ${popoverAttr}${roleAttr} data-surface>${options?.hintText ?? 'Supplemental description'}</div>
    </ngui-tooltip>`,
  );

  const trail = options?.includeTrail
    ? mount<HTMLButtonElement>('<button type="button" data-trail>After trigger</button>')
    : null;

  const trigger = host.querySelector<HTMLButtonElement | HTMLAnchorElement>('[data-trigger]')!;
  const surface = host.querySelector<HTMLElement>('[data-surface]')!;

  return { host, trigger, surface, hintId, helpId, helpText, lead, trail };
}

async function waitForCondition(
  predicate: () => boolean,
  message: string,
  timeoutMs = 2000,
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
  if (location.hash) {
    history.replaceState(null, '', location.pathname + location.search);
  }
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

test('initializes closed state with read-only open, :state(open), role="tooltip", and aria-describedby before interaction', () => {
  mountStateStyles();
  const { host, trigger, surface, hintId } = createTooltipFixture();

  expect(surface.matches(':popover-open')).toBe(false);
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  expect(getComputedStyle(host).getPropertyValue('--tooltip-state').trim()).toBe('closed');
  expect(surface.getAttribute('role')).toBe('tooltip');
  expect(trigger.getAttribute('aria-describedby')).toBe(hintId);

  const descriptor = Object.getOwnPropertyDescriptor(NguiTooltipElement.prototype, 'open');
  expect(typeof descriptor?.get).toBe('function');
  expect(descriptor?.set).toBeUndefined();
  expect(() => {
    (host as unknown as { open: boolean }).open = true;
  }).toThrow(TypeError);
  expect(host.open).toBe(false);
});

test('merges hint description once before interaction while preserving existing accessible name and author description tokens', async () => {
  mountStateStyles();
  const { host, trigger, surface, hintId, helpId } = createTooltipFixture({
    ariaLabel: 'Delete draft',
    label: 'Delete',
    includeHelpText: true,
    hintText: 'Moves item to trash for 30 days',
  });

  // Accessible name stays untouched; both help text and hint ID appear once.
  expect(trigger.getAttribute('aria-label')).toBe('Delete draft');
  expect(trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([helpId, hintId]);
  expect(surface.getAttribute('role')).toBe('tooltip');
  expect(host.open).toBe(false);

  // Keep the first author-provided hint reference in place, including after release.
  const preAuthoredHintId = nextId('pre-authored-hint');
  const preAuthoredHelpId = nextId('pre-authored-help');
  const preAuthoredDetailsId = nextId('pre-authored-details');
  const preAuthored = createTooltipFixture({
    hintId: preAuthoredHintId,
    ariaDescribedBy: `${preAuthoredHelpId} ${preAuthoredHintId} ${preAuthoredDetailsId} ${preAuthoredHintId}`,
    hintRole: 'tooltip',
  });
  expect(preAuthored.trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([
    preAuthoredHelpId,
    preAuthoredHintId,
    preAuthoredDetailsId,
  ]);

  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(preAuthored.trigger);
  parking.appendChild(preAuthored.surface);
  await nextMicrotask();

  expect(preAuthored.trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([
    preAuthoredHelpId,
    preAuthoredHintId,
    preAuthoredDetailsId,
  ]);
  expect(preAuthored.surface.getAttribute('role')).toBe('tooltip');
});

test('preserves property-based accessible description references when merging and releasing the hint', async () => {
  mountStateStyles();
  const helpWithId = mount<HTMLParagraphElement>(
    `<p id="${nextId('property-help')}" data-help>Existing identified help</p>`,
  );
  const helpWithoutId = mount<HTMLParagraphElement>(
    '<p data-help-no-id>Existing anonymous help</p>',
  );
  const hintId = nextId('property-hint');

  const host = document.createElement('ngui-tooltip') as NguiTooltipElement;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.setAttribute('interestfor', hintId);
  trigger.textContent = 'Info';
  trigger.ariaDescribedByElements = [helpWithId, helpWithoutId];

  const surface = document.createElement('div');
  surface.id = hintId;
  surface.setAttribute('popover', 'hint');
  surface.textContent = 'Supplemental description';
  host.append(trigger, surface);
  document.body.appendChild(host);
  mounted.push(host);

  // Both authored references survive enhancement alongside the hint reference.
  expect(trigger.ariaDescribedByElements).toEqual([helpWithId, helpWithoutId, surface]);
  expect(trigger.getAttribute('aria-describedby')?.split(/\s+/).filter(Boolean) ?? []).not.toContain(
    helpWithoutId.id,
  );

  // Moving the hint away releases only the library-owned reference.
  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(surface);
  await nextMicrotask();
  expect(trigger.ariaDescribedByElements).toEqual([helpWithId, helpWithoutId]);

  // Reconnecting the hint merges once again, and reconnecting the host restores authored refs.
  host.appendChild(surface);
  await nextMicrotask();
  expect(trigger.ariaDescribedByElements).toEqual([helpWithId, helpWithoutId, surface]);
  host.remove();
  document.body.appendChild(host);
  await nextMicrotask();
  expect(trigger.ariaDescribedByElements).toEqual([helpWithId, helpWithoutId, surface]);
  expect(surface.getAttribute('role')).toBe('tooltip');
});

test('keeps pre-authored property-based hint references after enhancement and release', async () => {
  mountStateStyles();
  const help = mount<HTMLParagraphElement>('<p data-help>Existing help</p>');
  const hintId = nextId('property-pre-authored-hint');
  const host = document.createElement('ngui-tooltip') as NguiTooltipElement;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.setAttribute('interestfor', hintId);
  trigger.textContent = 'Info';

  const surface = document.createElement('div');
  surface.id = hintId;
  surface.setAttribute('popover', 'hint');
  surface.textContent = 'Authored hint';
  trigger.ariaDescribedByElements = [help, surface];
  host.append(trigger, surface);
  document.body.appendChild(host);
  mounted.push(host);

  expect(trigger.ariaDescribedByElements).toEqual([help, surface]);

  host.remove();
  document.body.appendChild(host);
  await nextMicrotask();
  expect(trigger.ariaDescribedByElements).toEqual([help, surface]);
});

test('supports a link trigger without adding tab stops or blocking normal navigation', async () => {
  mountStateStyles();
  const destinationId = nextId('docs-destination');
  const destination = mount<HTMLElement>(`<section id="${destinationId}">Docs target</section>`);
  const { host, trigger, surface, lead, trail, hintId } = createTooltipFixture({
    triggerTag: 'a',
    href: `#${destination.id}`,
    label: 'API Reference',
    hintText: 'Opens the reference section',
    includeLead: true,
    includeTrail: true,
  });

  expect(trigger.getAttribute('aria-describedby')).toBe(hintId);
  expect(surface.getAttribute('role')).toBe('tooltip');

  lead!.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(trigger);

  await waitForCondition(
    () => surface.matches(':popover-open') && host.open && host.matches(':state(open)'),
    'focusing link trigger should show hint tooltip',
  );
  expect(document.activeElement).toBe(trigger);

  // Next Tab leaves directly to the trailing control — the tooltip adds no tab stop.
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(trail);

  // Re-focus to display the hint and follow the link while visible.
  trigger.focus();
  await waitForCondition(() => surface.matches(':popover-open'), 'hint should reopen on link focus');
  let linkClicks = 0;
  trigger.addEventListener('click', () => {
    linkClicks += 1;
  });
  await userEvent.click(trigger);
  expect(linkClicks).toBe(1);
  expect(location.hash).toBe(`#${destination.id}`);
});

test('opens on hover, stays open when pointer transfers onto the hint, and closes after leaving both', async () => {
  mountStateStyles();
  const hintId = nextId('hover-hint');
  mount<HTMLStyleElement>(
    `<style>
      #hover-lead { position: fixed; top: 20px; left: 20px; }
      #hover-trigger { position: fixed; top: 80px; left: 80px; width: 120px; height: 40px; }
      #${hintId} {
        position: fixed;
        inset: auto;
        margin: 0;
        top: 118px;
        left: 80px;
        width: 180px;
        height: 48px;
      }
    </style>`,
  );

  const lead = mount<HTMLButtonElement>('<button type="button" id="hover-lead">Neutral</button>');
  const host = mount<NguiTooltipElement>(
    `<ngui-tooltip>
      <button type="button" id="hover-trigger" interestfor="${hintId}">Details</button>
      <div id="${hintId}" popover="hint">Hoverable hint copy</div>
    </ngui-tooltip>`,
  );
  const trigger = document.getElementById('hover-trigger')!;
  const surface = document.getElementById(hintId)!;

  await userEvent.hover(trigger);
  await waitForCondition(
    () => surface.matches(':popover-open') && host.open && host.matches(':state(open)'),
    'hovering trigger should open hint tooltip',
  );
  expect(getComputedStyle(host).getPropertyValue('--tooltip-state').trim()).toBe('open');

  // Transfer pointer onto the displayed hint surface and confirm it remains open.
  await userEvent.hover(surface);
  await new Promise((resolve) => setTimeout(resolve, 650));
  expect(surface.matches(':popover-open')).toBe(true);
  expect(host.open).toBe(true);
  expect(host.matches(':state(open)')).toBe(true);

  // Move pointer away to a neutral element with no keyboard interest on the trigger.
  await userEvent.hover(lead);
  await waitForCondition(
    () => !surface.matches(':popover-open') && !host.open && !host.matches(':state(open)'),
    'leaving both trigger and hint should close the tooltip',
  );
  expect(getComputedStyle(host).getPropertyValue('--tooltip-state').trim()).toBe('closed');
});

test('opens on keyboard focus without moving focus and closes on Escape leaving focus on trigger', async () => {
  mountStateStyles();
  const { host, trigger, surface, lead } = createTooltipFixture({
    includeLead: true,
    hintText: 'Keyboard accessible hint',
  });

  lead!.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(trigger);

  await waitForCondition(
    () => surface.matches(':popover-open') && host.open && host.matches(':state(open)'),
    'focusing trigger should open hint',
  );
  expect(document.activeElement).toBe(trigger);
  expect(getComputedStyle(host).getPropertyValue('--tooltip-state').trim()).toBe('open');

  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !surface.matches(':popover-open') && !host.open && !host.matches(':state(open)'),
    'Escape should close hint',
  );
  expect(document.activeElement).toBe(trigger);
  expect(getComputedStyle(host).getPropertyValue('--tooltip-state').trim()).toBe('closed');
});

test('opens a tooltip inside an open auto popover without dismissing the popover', async () => {
  mountStateStyles();
  const popoverId = nextId('parent-popover');
  const hintId = nextId('nested-tooltip-hint');

  const popoverHost = mount<NguiPopoverElement>(
    `<ngui-popover>
      <button type="button" commandfor="${popoverId}" command="toggle-popover" data-pop-trigger>Open panel</button>
      <div id="${popoverId}" popover="auto" data-pop-surface>
        <button type="button" data-pop-lead>First action</button>
        <ngui-tooltip data-tooltip-host>
          <button type="button" interestfor="${hintId}" data-tip-trigger>More info</button>
          <div id="${hintId}" popover="hint" data-tip-surface>Hint inside popover</div>
        </ngui-tooltip>
      </div>
    </ngui-popover>`,
  );

  const popTrigger = popoverHost.querySelector<HTMLButtonElement>('[data-pop-trigger]')!;
  const popSurface = popoverHost.querySelector<HTMLElement>('[data-pop-surface]')!;
  const popLead = popoverHost.querySelector<HTMLButtonElement>('[data-pop-lead]')!;
  const tooltipHost = popoverHost.querySelector<NguiTooltipElement>('[data-tooltip-host]')!;
  const tipTrigger = popoverHost.querySelector<HTMLButtonElement>('[data-tip-trigger]')!;
  const tipSurface = popoverHost.querySelector<HTMLElement>('[data-tip-surface]')!;

  await userEvent.click(popTrigger);
  await waitForCondition(
    () => popSurface.matches(':popover-open') && popoverHost.open,
    'parent auto popover should open',
  );

  popLead.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(tipTrigger);

  await waitForCondition(
    () => tipSurface.matches(':popover-open') && tooltipHost.open && tooltipHost.matches(':state(open)'),
    'tooltip hint should open inside open auto popover',
  );
  expect(popSurface.matches(':popover-open')).toBe(true);
  expect(popoverHost.open).toBe(true);
  expect(document.activeElement).toBe(tipTrigger);
});

test('closes both the nested tooltip and parent auto popover on Escape and returns focus to the popover opener', async () => {
  mountStateStyles();
  mount<HTMLStyleElement>(
    `<style>
      ngui-popover { --popover-state: closed; }
      ngui-popover:state(open) { --popover-state: open; }
    </style>`,
  );
  const popoverId = nextId('parent-popover-esc');
  const hintId = nextId('nested-tooltip-esc-hint');

  const popoverHost = mount<NguiPopoverElement>(
    `<ngui-popover>
      <button type="button" commandfor="${popoverId}" command="toggle-popover" data-pop-trigger>Open panel</button>
      <div id="${popoverId}" popover="auto" data-pop-surface>
        <button type="button" data-pop-lead>First action</button>
        <ngui-tooltip data-tooltip-host>
          <button type="button" interestfor="${hintId}" data-tip-trigger>More info</button>
          <div id="${hintId}" popover="hint" data-tip-surface>Hint inside popover</div>
        </ngui-tooltip>
      </div>
    </ngui-popover>`,
  );

  const popTrigger = popoverHost.querySelector<HTMLButtonElement>('[data-pop-trigger]')!;
  const popSurface = popoverHost.querySelector<HTMLElement>('[data-pop-surface]')!;
  const popLead = popoverHost.querySelector<HTMLButtonElement>('[data-pop-lead]')!;
  const tooltipHost = popoverHost.querySelector<NguiTooltipElement>('[data-tooltip-host]')!;
  const tipTrigger = popoverHost.querySelector<HTMLButtonElement>('[data-tip-trigger]')!;
  const tipSurface = popoverHost.querySelector<HTMLElement>('[data-tip-surface]')!;

  await userEvent.click(popTrigger);
  await waitForCondition(
    () => popSurface.matches(':popover-open') && popoverHost.open && popoverHost.matches(':state(open)'),
    'parent auto popover should open',
  );

  popLead.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(tipTrigger);

  await waitForCondition(
    () => tipSurface.matches(':popover-open') && tooltipHost.open && tooltipHost.matches(':state(open)'),
    'tooltip hint should open inside open auto popover',
  );
  expect(popSurface.matches(':popover-open')).toBe(true);
  expect(popoverHost.open).toBe(true);

  const closeOrder: string[] = [];
  tipSurface.addEventListener('toggle', (event) => {
    const toggleEvent = event as ToggleEvent;
    closeOrder.push(`tip:${toggleEvent.oldState}->${toggleEvent.newState}`);
  });
  popSurface.addEventListener('toggle', (event) => {
    const toggleEvent = event as ToggleEvent;
    closeOrder.push(`pop:${toggleEvent.oldState}->${toggleEvent.newState}`);
  });

  // Intentionally delegates Escape to native browser dismissal: in Chrome Canary,
  // one Escape closes both the hint and its containing auto popover.
  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () =>
      !tipSurface.matches(':popover-open') &&
      !tooltipHost.open &&
      !tooltipHost.matches(':state(open)') &&
      !popSurface.matches(':popover-open') &&
      !popoverHost.open &&
      !popoverHost.matches(':state(open)'),
    'Escape should close both the nested hint and parent auto popover',
  );

  expect(closeOrder).toEqual(['tip:open->closed', 'pop:open->closed']);
  expect(popTrigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(popTrigger);
  expect(getComputedStyle(tooltipHost).getPropertyValue('--tooltip-state').trim()).toBe('closed');
  expect(getComputedStyle(popoverHost).getPropertyValue('--popover-state').trim()).toBe('closed');
});

test('synchronizes host state when opened and hidden via the native Popover API', async () => {
  mountStateStyles();
  const { host, surface } = createTooltipFixture();

  surface.showPopover();
  expect(host.open).toBe(true);
  await waitForCondition(
    () => host.matches(':state(open)'),
    'showPopover() should sync :state(open)',
  );
  expect(getComputedStyle(host).getPropertyValue('--tooltip-state').trim()).toBe('open');

  surface.hidePopover();
  expect(host.open).toBe(false);
  await waitForCondition(
    () => !host.matches(':state(open)'),
    'hidePopover() should sync :state(open)',
  );
  expect(getComputedStyle(host).getPropertyValue('--tooltip-state').trim()).toBe('closed');

  // Coalesced show -> hide should settle on the actual closed visibility.
  surface.showPopover();
  surface.hidePopover();
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(surface.matches(':popover-open')).toBe(false);
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
});

test('only tracks direct hint popovers and matching button[type="button"] or a[href] triggers', async () => {
  mountStateStyles();
  const externalId = nextId('external-hint');
  const nestedId = nextId('nested-hint');
  const autoId = nextId('auto-hint');
  const manualId = nextId('manual-hint');
  const primaryId = nextId('primary-hint');

  const externalSurface = mount<HTMLElement>(`<div id="${externalId}" popover="hint">External</div>`);
  const host = mount<NguiTooltipElement>(
    `<ngui-tooltip>
      <button type="button" interestfor="${externalId}" data-external-trigger>External trigger</button>
      <button interestfor="${primaryId}" data-implicit-submit>Implicit submit</button>
      <a interestfor="${primaryId}" data-link-no-href>No href</a>
      <button type="button" interestfor="${primaryId}" data-primary-trigger>Primary trigger</button>
      <div><div id="${nestedId}" popover="hint">Nested</div></div>
      <div id="${autoId}" popover="auto">Auto</div>
      <div id="${manualId}" popover="manual">Manual</div>
      <div id="${primaryId}" popover="hint" data-primary-surface>Primary</div>
    </ngui-tooltip>`,
  );

  const externalTrigger = host.querySelector<HTMLButtonElement>('[data-external-trigger]')!;
  const implicitSubmit = host.querySelector<HTMLButtonElement>('[data-implicit-submit]')!;
  const linkNoHref = host.querySelector<HTMLAnchorElement>('[data-link-no-href]')!;
  const primaryTrigger = host.querySelector<HTMLButtonElement>('[data-primary-trigger]')!;
  const nestedSurface = document.getElementById(nestedId)!;
  const autoSurface = document.getElementById(autoId)!;
  const manualSurface = document.getElementById(manualId)!;
  const primarySurface = document.getElementById(primaryId)!;

  expect(externalTrigger.hasAttribute('aria-describedby')).toBe(false);
  expect(implicitSubmit.hasAttribute('aria-describedby')).toBe(false);
  expect(linkNoHref.hasAttribute('aria-describedby')).toBe(false);
  expect(primaryTrigger.getAttribute('aria-describedby')).toBe(primaryId);
  expect(externalSurface.hasAttribute('role')).toBe(false);
  expect(nestedSurface.hasAttribute('role')).toBe(false);
  expect(autoSurface.hasAttribute('role')).toBe(false);
  expect(manualSurface.hasAttribute('role')).toBe(false);
  expect(primarySurface.getAttribute('role')).toBe('tooltip');

  externalSurface.showPopover();
  nestedSurface.showPopover();
  autoSurface.showPopover();
  manualSurface.showPopover();
  await new Promise((resolve) => setTimeout(resolve, 30));

  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);

  externalSurface.hidePopover();
  nestedSurface.hidePopover();
  autoSurface.hidePopover();
  manualSurface.hidePopover();

  primarySurface.showPopover();
  await waitForCondition(() => host.matches(':state(open)'), 'primary hint should open host');
});

test('cleans up library-owned descriptions and roles across replacement, ID change, and disconnection', async () => {
  mountStateStyles();
  const { host, trigger, surface, hintId, helpId } = createTooltipFixture({
    includeHelpText: true,
  });

  expect(trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([helpId, hintId]);
  expect(surface.getAttribute('role')).toBe('tooltip');

  // Author mutating aria-describedby keeps the hint token merged once.
  const extraHelpId = nextId('extra-help');
  trigger.setAttribute('aria-describedby', `${helpId} ${extraHelpId}`);
  await nextMicrotask();
  expect(trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([
    helpId,
    extraHelpId,
    hintId,
  ]);

  // Changing surface ID and interestfor replaces only the library-owned token.
  const renamedHintId = nextId('renamed-hint');
  surface.id = renamedHintId;
  trigger.setAttribute('interestfor', renamedHintId);
  await nextMicrotask();
  expect(trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([
    helpId,
    extraHelpId,
    renamedHintId,
  ]);

  // Replacing trigger removes owned token from old trigger while keeping author tokens.
  const replacementTrigger = document.createElement('button');
  replacementTrigger.type = 'button';
  replacementTrigger.setAttribute('interestfor', renamedHintId);
  replacementTrigger.textContent = 'Replacement';
  trigger.replaceWith(replacementTrigger);
  await nextMicrotask();
  expect(trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([helpId, extraHelpId]);
  expect(replacementTrigger.getAttribute('aria-describedby')).toBe(renamedHintId);

  // Removing old surface releases library-added role and ignores future events from it.
  const replacementSurfaceId = nextId('replacement-hint');
  const replacementSurface = document.createElement('div');
  replacementSurface.id = replacementSurfaceId;
  replacementSurface.setAttribute('popover', 'hint');
  replacementSurface.textContent = 'Replacement hint';
  replacementTrigger.setAttribute('interestfor', replacementSurfaceId);
  surface.replaceWith(replacementSurface);
  await nextMicrotask();

  expect(surface.hasAttribute('role')).toBe(false);
  expect(replacementSurface.getAttribute('role')).toBe('tooltip');
  expect(replacementTrigger.getAttribute('aria-describedby')).toBe(replacementSurfaceId);

  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(surface);
  surface.showPopover();
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(host.open).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);
  surface.hidePopover();

  // Disconnecting releases the owned description and role; reconnecting restores both.
  host.remove();
  expect(host.matches(':state(open)')).toBe(false);
  expect(replacementTrigger.hasAttribute('aria-describedby')).toBe(false);
  expect(replacementSurface.hasAttribute('role')).toBe(false);

  document.body.appendChild(host);
  await nextMicrotask();
  expect(replacementTrigger.getAttribute('aria-describedby')).toBe(replacementSurfaceId);
  expect(replacementSurface.getAttribute('role')).toBe('tooltip');
});

test('drops the previous hint description when a trigger moves from a disconnected tooltip', async () => {
  const source = createTooltipFixture({ includeHelpText: true });
  const destination = createTooltipFixture();
  expect(source.trigger.getAttribute('aria-describedby')).toBe(`${source.helpId} ${source.hintId}`);

  source.host.remove();
  source.trigger.setAttribute('interestfor', destination.hintId);
  destination.trigger.replaceWith(source.trigger);
  mount(`<p id="${source.hintId}">Unrelated content</p>`);
  await nextMicrotask();

  expect(source.trigger.getAttribute('aria-describedby')).toBe(
    `${source.helpId} ${destination.hintId}`,
  );
  expect(source.trigger.ariaDescribedByElements).toEqual([source.helpText, destination.surface]);
});

test.each([
  { kind: 'library-owned', hintRole: undefined, roleAfterReplacement: null },
  { kind: 'author-provided', hintRole: 'tooltip', roleAfterReplacement: 'tooltip' },
])('handles $kind roles when replacing a transferred tooltip surface', async ({
  hintRole,
  roleAfterReplacement,
}) => {
  const source = createTooltipFixture({ hintRole });
  const destination = createTooltipFixture();

  source.host.remove();
  destination.host.remove();
  destination.host.replaceChildren(source.trigger, source.surface);
  document.body.appendChild(destination.host);
  expect(source.surface.getAttribute('role')).toBe('tooltip');

  destination.host.remove();
  document.body.appendChild(destination.host);
  const replacementSurface = document.createElement('div');
  replacementSurface.popover = 'hint';
  source.surface.replaceWith(replacementSurface);
  await nextMicrotask();

  expect(source.surface.getAttribute('role')).toBe(roleAfterReplacement);
  expect(replacementSurface.getAttribute('role')).toBe('tooltip');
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
    roleAfter: string | null;
    describedByAfter: string | null;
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
    <p id="help">Existing help</p>
    <ngui-tooltip id="host">
      <button id="btn" class="author-btn" type="button" interestfor="tip" aria-describedby="help">Save</button>
      <div id="tip" popover="hint">Saves your changes</div>
    </ngui-tooltip>
    <script type="module">
      const report = (payload) => parent.postMessage(payload, '*');
      try {
        const btnBefore = document.getElementById('btn');
        const borderBefore = getComputedStyle(btnBefore).borderTopColor;
        let authorClicks = 0;
        btnBefore.addEventListener('click', () => { authorClicks += 1; });

        const mod = await import(${JSON.stringify(MODULE_URL)});
        mod.defineAll();

        const host = document.getElementById('host');
        const btnAfter = host.querySelector('button');
        const tipAfter = host.querySelector('#tip');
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
            roleAfter: tipAfter.getAttribute('role'),
            describedByAfter: btnAfter.getAttribute('aria-describedby'),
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
  expect(result.roleAfter).toBe('tooltip');
  expect(result.describedByAfter).toBe('help tip');

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    throw new Error('Expected accessible iframe document.');
  }
  const btn = doc.getElementById('btn') as HTMLButtonElement;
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

registerLifecycleTests<NguiTooltipElement, HTMLButtonElement>({
  name: 'ngui-tooltip',
  createHost() {
    return document.createElement('ngui-tooltip') as NguiTooltipElement;
  },
  createMarkup() {
    const id = nextId('lifecycle-tip');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('interestfor', id);
    button.textContent = 'Tooltip trigger';

    const surface = document.createElement('div');
    surface.id = id;
    surface.setAttribute('popover', 'hint');
    surface.textContent = 'Tooltip content';

    return { nodes: [button, surface], control: button };
  },
  createReplacement({ host }) {
    // Re-ID the surface so the shared harness can assert library-level isolation
    // without native interestfor retargeting the same surface ID. Same-ID native
    // invoker retention is covered explicitly in the test below.
    const surface = host.querySelector('[popover="hint"]');
    if (!(surface instanceof HTMLElement)) {
      throw new Error('Expected direct hint surface.');
    }
    const nextSurfaceId = nextId('lifecycle-tip-replaced');
    surface.id = nextSurfaceId;

    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('interestfor', nextSurfaceId);
    button.textContent = 'Tooltip trigger (replacement)';
    return button;
  },
  async activate(control) {
    control.focus();
    await userEvent.click(control);
    const targetId = control.getAttribute('interestfor');
    const surface = targetId ? document.getElementById(targetId) : null;
    if (surface && surface.parentElement === control.parentElement) {
      await waitForCondition(
        () => surface.matches(':popover-open'),
        'tooltip should open after activating bound trigger',
      );
    } else {
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  },
  readState(host) {
    const surface = host.querySelector('[popover="hint"]');
    const trigger = host.querySelector('button[type="button"]');
    const tokens = (trigger?.getAttribute('aria-describedby') ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return {
      open: host.open,
      popoverOpen: surface instanceof HTMLElement ? surface.matches(':popover-open') : false,
      stateOpen: host.matches(':state(open)'),
      role: surface?.getAttribute('role') ?? null,
      describedByMatchesSurface: Boolean(surface?.id && tokens.includes(surface.id)),
    };
  },
});

test('releases owned aria-describedby while keeping author-owned interestfor active on same-ID trigger replacement', async () => {
  mountStateStyles();
  const { host, trigger, surface, hintId, helpId } = createTooltipFixture({
    includeHelpText: true,
    hintText: 'Same-ID replacement hint',
  });
  expect(trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([helpId, hintId]);

  const replacement = document.createElement('button');
  replacement.type = 'button';
  replacement.setAttribute('interestfor', hintId);
  replacement.textContent = 'Tooltip trigger (replacement)';

  trigger.replaceWith(replacement);
  await nextMicrotask();

  // Only the library-added description token is removed; author token and interestfor remain.
  expect(trigger.getAttribute('aria-describedby')).toBe(helpId);
  expect(trigger.getAttribute('interestfor')).toBe(hintId);
  expect(replacement.getAttribute('aria-describedby')).toBe(hintId);
  expect(surface.getAttribute('role')).toBe('tooltip');

  const lead = mount<HTMLButtonElement>('<button type="button">Neutral lead</button>');
  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(trigger);

  // Reinserted removed trigger still opens the hint natively via interestfor, while the host
  // mirrors the native open state and never re-adds the description token to the removed node.
  await userEvent.hover(trigger);
  await waitForCondition(
    () => surface.matches(':popover-open') && host.open && host.matches(':state(open)'),
    'removed trigger with retained hint ID should still open the native hint popover',
  );
  expect(trigger.getAttribute('aria-describedby')).toBe(helpId);
  expect(replacement.getAttribute('aria-describedby')).toBe(hintId);
  expect(surface.getAttribute('role')).toBe('tooltip');

  await userEvent.hover(lead);
  await waitForCondition(
    () => !surface.matches(':popover-open') && !host.open && !host.matches(':state(open)'),
    'leaving removed trigger should close the native hint popover',
  );

  await userEvent.hover(replacement);
  await waitForCondition(
    () => surface.matches(':popover-open') && host.open && host.matches(':state(open)'),
    'replacement trigger should still open the hint popover',
  );
  expect(trigger.getAttribute('aria-describedby')).toBe(helpId);
});

test('releases owned descriptions and roles on disconnect and rebinds listeners on reconnect', async () => {
  mountStateStyles();
  const { host, trigger, surface, hintId, helpId } = createTooltipFixture({
    includeHelpText: true,
    hintText: 'Disconnected replacement hint',
  });
  expect(trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([helpId, hintId]);
  expect(surface.getAttribute('role')).toBe('tooltip');

  // Disconnect, replace the trigger, and reuse the former button outside the host.
  host.remove();
  const replacementTrigger = document.createElement('button');
  replacementTrigger.type = 'button';
  replacementTrigger.setAttribute('interestfor', hintId);
  replacementTrigger.textContent = 'Replacement tooltip trigger';
  trigger.replaceWith(replacementTrigger);

  const reusedContainer = mount<HTMLDivElement>('<div></div>');
  reusedContainer.appendChild(trigger);

  document.body.appendChild(host);
  await nextMicrotask();

  expect(trigger.getAttribute('aria-describedby')).toBe(helpId);
  expect(replacementTrigger.getAttribute('aria-describedby')).toBe(hintId);
  expect(surface.getAttribute('role')).toBe('tooltip');

  // Reconnecting with the retained surface must reattach toggle listeners.
  await userEvent.hover(replacementTrigger);
  await waitForCondition(
    () => surface.matches(':popover-open') && host.open && host.matches(':state(open)'),
    'retained tooltip surface should sync state after reconnect and trigger replacement',
  );
  surface.hidePopover();
  await waitForCondition(
    () => !surface.matches(':popover-open') && !host.open && !host.matches(':state(open)'),
    'hiding tooltip should clear host open state',
  );

  // Disconnect before the replacement is reconciled, then reuse the former hint as content.
  const replacementSurfaceId = nextId('disconnected-replacement-hint');
  const replacementSurface = document.createElement('div');
  replacementSurface.id = replacementSurfaceId;
  replacementSurface.setAttribute('popover', 'hint');
  replacementSurface.textContent = 'Replacement surface';
  replacementTrigger.setAttribute('interestfor', replacementSurfaceId);
  surface.replaceWith(replacementSurface);
  host.remove();
  surface.removeAttribute('popover');
  reusedContainer.appendChild(surface);
  expect(surface.hasAttribute('role')).toBe(false);

  document.body.appendChild(host);
  await nextMicrotask();

  expect(replacementSurface.getAttribute('role')).toBe('tooltip');
  expect(replacementTrigger.getAttribute('aria-describedby')).toBe(replacementSurfaceId);

  // Author-provided matching description token and role must survive disconnect replacement.
  const authoredHintId = nextId('disconnected-authored-hint');
  const authoredHelpId = nextId('disconnected-authored-help');
  const authored = createTooltipFixture({
    hintId: authoredHintId,
    ariaDescribedBy: `${authoredHelpId} ${authoredHintId}`,
    hintRole: 'tooltip',
  });
  const authoredNextSurfaceId = nextId('disconnected-authored-next-hint');
  const authoredNextSurface = document.createElement('div');
  authoredNextSurface.id = authoredNextSurfaceId;
  authoredNextSurface.setAttribute('popover', 'hint');
  authoredNextSurface.textContent = 'Next authored surface';
  const authoredNextTrigger = document.createElement('button');
  authoredNextTrigger.type = 'button';
  authoredNextTrigger.setAttribute('interestfor', authoredNextSurfaceId);
  authoredNextTrigger.textContent = 'Next authored trigger';
  authored.trigger.replaceWith(authoredNextTrigger);
  authored.surface.replaceWith(authoredNextSurface);
  authored.host.remove();
  reusedContainer.appendChild(authored.surface);
  expect(authored.surface.getAttribute('role')).toBe('tooltip');

  document.body.appendChild(authored.host);
  await nextMicrotask();

  expect(authored.trigger.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([
    authoredHelpId,
    authoredHintId,
  ]);
  expect(authoredNextTrigger.getAttribute('aria-describedby')).toBe(authoredNextSurfaceId);
  expect(authoredNextSurface.getAttribute('role')).toBe('tooltip');
});
