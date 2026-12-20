/**
 * Small browser fixtures and behavior checks for the platform features the
 * primitives build on. Each probe exercises raw browser behavior with plain
 * markup and real keyboard or pointer input, so the result reflects the engine
 * rather than the library. `requiredFlags` names the launch flags a feature
 * needs beyond the noise-only baseline; they stay empty until the target build
 * proves an experiment is required.
 */

import { cdp, userEvent } from 'vitest/browser';

import type { CapabilityProbe } from './capability-harness.ts';

/** Structural types for APIs newer than the project's TypeScript lib. */
type StateSetLike = { add(state: string): void; delete(state: string): boolean; has(state: string): boolean };
type InternalsLike = { states: StateSetLike };
type InternalsAriaLike = InternalsLike & { role: string | null; ariaReadOnly: string | null };
type StateHost = HTMLElement & { internals: InternalsLike };
type AriaHost = HTMLElement & { internals: InternalsAriaLike };
type InvokerButton = HTMLButtonElement & { commandForElement: Element | null; command: string };
type InterestInvoker = HTMLButtonElement & { interestForElement: Element | null };
type CommandEventLike = Event & { command: string; source: EventTarget | null };
type InterestEventLike = Event & { source: EventTarget | null };
type AXPropertyLike = { name: string; value?: { value?: unknown; relatedNodes?: Array<{ backendDOMNodeId?: number }> } };
type AXNodeLike = {
  backendDOMNodeId?: number;
  role?: { value?: string };
  name?: { value?: string };
  properties?: AXPropertyLike[];
};
type CDPSessionLike = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

function query<T extends Element>(container: ParentNode, selector: string): T {
  const element = container.querySelector<T>(selector);
  if (!element) throw new Error(`the fixture is missing ${selector}`);
  return element;
}

async function getTestFrameId(session: CDPSessionLike): Promise<string | undefined> {
  const frameTree = (await session.send('Page.getFrameTree')) as {
    frameTree?: { childFrames?: Array<{ frame?: { id?: string; name?: string } }> };
  };
  const childFrames = frameTree.frameTree?.childFrames ?? [];
  return (
    childFrames.find(({ frame }) => frame?.name === 'vitest-iframe')?.frame?.id ??
    childFrames[0]?.frame?.id
  );
}

export async function getAxNodeByName(name: string): Promise<AXNodeLike | undefined> {
  const session = cdp() as unknown as CDPSessionLike;
  await session.send('Accessibility.enable');
  const frameId = await getTestFrameId(session);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const result = (await session.send('Accessibility.getFullAXTree', frameId ? { frameId } : {})) as {
      nodes?: AXNodeLike[];
    };
    const node = result.nodes?.find((candidate) => candidate.name?.value === name);
    if (node) return node;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return undefined;
}

/** Names of the nodes a relation property of the named node points to. */
async function getAxRelatedNames(name: string, relation: string): Promise<string[]> {
  const node = await getAxNodeByName(name);
  const related = node?.properties?.find((property) => property.name === relation)?.value?.relatedNodes ?? [];
  if (related.length === 0) return [];
  const session = cdp() as unknown as CDPSessionLike;
  const frameId = await getTestFrameId(session);
  const { nodes = [] } = (await session.send('Accessibility.getFullAXTree', frameId ? { frameId } : {})) as {
    nodes?: AXNodeLike[];
  };
  return related.map(
    ({ backendDOMNodeId }) =>
      nodes.find((candidate) => candidate.backendDOMNodeId === backendDOMNodeId)?.name?.value ?? '',
  );
}

export function axProperty(node: AXNodeLike | undefined, name: string): unknown {
  return node?.properties?.find((property) => property.name === name)?.value?.value;
}

function defineProbeElement(tagName: string, configure: (internals: InternalsAriaLike) => void): void {
  if (customElements.get(tagName)) return;
  customElements.define(
    tagName,
    class extends HTMLElement {
      internals: InternalsAriaLike;
      constructor() {
        super();
        this.internals = (this as HTMLElement & { attachInternals: () => InternalsAriaLike }).attachInternals();
        configure(this.internals);
      }
    },
  );
}

export const capabilityProbes: CapabilityProbe[] = [
  {
    id: 'custom-states',
    feature: 'custom states (:state() and ElementInternals.states)',
    primitives: [
      'ngui-toggle',
      'ngui-dialog',
      'ngui-popover',
      'ngui-accordion',
      'ngui-tooltip',
      'ngui-checkbox',
      'ngui-checkbox-group',
      'ngui-radio-group',
      'ngui-switch',
      'ngui-slider',
      'ngui-number-field',
      'ngui-password-field',
      'ngui-otp-field',
      'ngui-listbox',
      'ngui-combobox',
      'ngui-autocomplete',
    ],
    requiredFlags: [],
    fixture: `
      <style>
        #probe-state-host:state(pressed) { --probe-state: pressed; }
        #probe-state-host:state(open) { --probe-state: open; }
      </style>
      <probe-custom-state id="probe-state-host"></probe-custom-state>
    `,
    verify({ container, check }) {
      const internalsApi =
        typeof (HTMLElement.prototype as { attachInternals?: unknown }).attachInternals === 'function';
      check(internalsApi, 'attachInternals() is missing: a custom element cannot expose state');
      if (!internalsApi) return;
      if (!customElements.get('probe-custom-state')) {
        customElements.define(
          'probe-custom-state',
          class extends HTMLElement {
            internals = (this as HTMLElement & { attachInternals: () => InternalsLike }).attachInternals();
          },
        );
      }
      const host = query<StateHost>(container, '#probe-state-host');
      const states = host.internals?.states;
      check(states, 'ElementInternals.states (CustomStateSet) is missing');
      if (!states) return;
      const styledState = () => getComputedStyle(host).getPropertyValue('--probe-state').trim();
      for (const state of ['pressed', 'open']) {
        states.add(state);
        check(host.matches(`:state(${state})`), `:state(${state}) does not match after the state was added`);
        check(states.has(state), `CustomStateSet.has("${state}") reports false after adding the state`);
        check(
          styledState() === state,
          `the :state(${state}) style rule did not apply (computed --probe-state is "${styledState()}")`,
        );
        states.delete(state);
        check(!host.matches(`:state(${state})`), `:state(${state}) still matches after the state was removed`);
        check(
          styledState() === '',
          `the :state(${state}) style rule still applies after the state was removed (computed --probe-state is "${styledState()}")`,
        );
      }
    },
  },
  {
    id: 'invoker-commands',
    feature: 'invoker commands (commandfor and command)',
    primitives: ['ngui-dialog', 'ngui-popover'],
    requiredFlags: [],
    fixture: `
      <button type="button" id="probe-invoker-show" commandfor="probe-invoker-dialog" command="show-modal">
        Open dialog
      </button>
      <dialog id="probe-invoker-dialog" aria-label="Probe dialog">
        <button type="button" id="probe-invoker-close" commandfor="probe-invoker-dialog" command="close">
          Close
        </button>
      </dialog>
      <button type="button" id="probe-invoker-toggle" commandfor="probe-invoker-popover" command="toggle-popover">
        Toggle popover
      </button>
      <div id="probe-invoker-popover" popover="auto">Probe popover</div>
    `,
    async verify({ container, check, waitFor }) {
      check(
        Object.hasOwn(HTMLButtonElement.prototype, 'commandForElement'),
        'HTMLButtonElement.commandForElement is missing: invoker commands are not implemented',
      );
      const show = query<InvokerButton>(container, '#probe-invoker-show');
      const close = query<InvokerButton>(container, '#probe-invoker-close');
      const toggle = query<InvokerButton>(container, '#probe-invoker-toggle');
      const dialog = query<HTMLDialogElement>(container, '#probe-invoker-dialog');
      const popover = query<HTMLElement>(container, '#probe-invoker-popover');
      check(show.commandForElement === dialog, 'commandfor does not resolve to the dialog element');
      check(show.command === 'show-modal', `the opener reports command "${show.command}" instead of "show-modal"`);
      const delivered: string[] = [];
      for (const target of [dialog, popover]) {
        target.addEventListener('command', (event) => delivered.push((event as CommandEventLike).command));
      }
      await userEvent.click(show);
      await waitFor(() => dialog.open, 'activating command="show-modal" did not open the dialog');
      check(dialog.matches(':modal'), 'the dialog opened but not as a modal');
      await userEvent.click(close);
      await waitFor(() => !dialog.open, 'activating command="close" did not close the dialog');
      await userEvent.click(toggle);
      await waitFor(() => popover.matches(':popover-open'), 'activating command="toggle-popover" did not open the popover');
      await userEvent.click(toggle);
      await waitFor(
        () => !popover.matches(':popover-open'),
        'activating command="toggle-popover" again did not close the popover',
      );
      check(
        delivered.includes('show-modal') && delivered.includes('close') && delivered.includes('toggle-popover'),
        `the command event delivered ${JSON.stringify(delivered)} instead of every invoked command`,
      );
    },
  },
  {
    id: 'focus-group',
    feature: 'focus group navigation (focusgroup and focusgroupstart)',
    primitives: ['ngui-tabs'],
    requiredFlags: [],
    fixture: `
      <button type="button" id="probe-fg-before">Before the group</button>
      <div id="probe-fg-group" focusgroup="tablist nomemory wrap" aria-label="Probe focus group">
        <button type="button" id="probe-fg-first">First</button>
        <button type="button" id="probe-fg-middle" focusgroupstart>Middle</button>
        <button type="button" id="probe-fg-last">Last</button>
      </div>
    `,
    async verify({ container, check }) {
      check(
        Object.hasOwn(HTMLElement.prototype, 'focusGroup'),
        'HTMLElement.focusGroup is missing: the focusgroup attribute is not implemented',
      );
      const before = query<HTMLElement>(container, '#probe-fg-before');
      const first = query<HTMLElement>(container, '#probe-fg-first');
      const middle = query<HTMLElement>(container, '#probe-fg-middle');
      const last = query<HTMLElement>(container, '#probe-fg-last');
      await userEvent.click(before);
      check(document.activeElement === before, 'the control before the group did not take focus');
      await userEvent.tab();
      check(
        document.activeElement === middle,
        `Tab entered the group on ${document.activeElement?.id || document.activeElement?.tagName} ` +
          `instead of the focusgroupstart item (#${middle.id})`,
      );
      await userEvent.keyboard('{ArrowRight}');
      check(document.activeElement === last, 'ArrowRight did not move focus forward inside the group');
      await userEvent.keyboard('{ArrowRight}');
      check(document.activeElement === first, 'ArrowRight on the last item did not wrap to the first item');
      await userEvent.keyboard('{ArrowLeft}');
      check(document.activeElement === last, 'ArrowLeft on the first item did not wrap to the last item');
    },
  },
  {
    id: 'search-reveal',
    feature: 'search reveal (hidden="until-found" and beforematch)',
    primitives: ['ngui-tabs'],
    requiredFlags: [],
    fixture: `
      <div id="probe-search-panel" hidden="until-found">
        <p id="probe-search-target">probe-search-needle</p>
      </div>
      <div id="probe-search-plain" hidden>probe-search-contrast</div>
    `,
    async verify({ container, check, waitFor }) {
      check(
        'onbeforematch' in HTMLElement.prototype,
        'the beforematch event is not implemented: revealed content cannot synchronize state',
      );
      const panel = query<HTMLElement>(container, '#probe-search-panel');
      const plain = query<HTMLElement>(container, '#probe-search-plain');
      check(panel.getAttribute('hidden') === 'until-found', 'the fixture panel is not in the hidden until found state');
      check(panel.hidden, 'hidden="until-found" does not report the element as hidden');
      const panelStyle = getComputedStyle(panel);
      check(
        panelStyle.contentVisibility === 'hidden',
        `hidden="until-found" computed content-visibility is "${panelStyle.contentVisibility}" instead of "hidden": ` +
          'the content is not in the searchable hidden state',
      );
      check(
        panelStyle.display !== 'none',
        'hidden="until-found" computes display:none, which removes the content from find in page',
      );
      check(
        getComputedStyle(plain).display === 'none',
        'plain hidden does not compute to display:none, so the searchable hidden state cannot be distinguished',
      );
      check(panel.textContent?.includes('probe-search-needle'), 'the hidden content left the DOM and cannot be found');
      let beforematchSeen = false;
      panel.addEventListener('beforematch', () => (beforematchSeen = true), { once: true });
      // Fragment navigation exercises the same reveal path as find in page.
      location.hash = '#probe-search-target';
      await waitFor(() => beforematchSeen, 'fragment navigation into the hidden panel did not fire beforematch');
      await waitFor(() => !panel.hidden, 'the reveal did not clear the hidden until found state');
    },
  },
  {
    id: 'grouped-disclosures',
    feature: 'grouped disclosures (details name)',
    primitives: ['ngui-accordion'],
    requiredFlags: [],
    fixture: `
      <details id="probe-disc-a" name="probe-disc-shared" open>
        <summary>Item A</summary>
        <p>Content A</p>
      </details>
      <details id="probe-disc-b" name="probe-disc-shared">
        <summary>Item B</summary>
        <p>Content B</p>
      </details>
      <details id="probe-disc-c" name="probe-disc-other">
        <summary>Item C</summary>
        <p>Content C</p>
      </details>
    `,
    async verify({ container, check, waitFor }) {
      check(
        Object.hasOwn(HTMLDetailsElement.prototype, 'name'),
        'HTMLDetailsElement.name is missing: disclosures cannot be grouped',
      );
      const first = query<HTMLDetailsElement>(container, '#probe-disc-a');
      const second = query<HTMLDetailsElement>(container, '#probe-disc-b');
      const other = query<HTMLDetailsElement>(container, '#probe-disc-c');
      check(
        first.name === 'probe-disc-shared' && second.name === 'probe-disc-shared',
        `details name reflects as "${first.name}"/"${second.name}" instead of the authored group name`,
      );
      await userEvent.click(query<HTMLElement>(second, 'summary'));
      await waitFor(
        () => second.open && !first.open,
        'opening a grouped disclosure did not close its open sibling',
      );
      await userEvent.click(query<HTMLElement>(other, 'summary'));
      await waitFor(() => other.open, 'the disclosure in the other group did not open');
      check(second.open, 'opening a disclosure in another group closed the first group');
      first.open = true;
      await waitFor(
        () => first.open && !second.open && other.open,
        'programmatically opening one grouped item did not close only its group sibling',
      );
    },
  },
  {
    id: 'hint-interest',
    feature: 'hint interest (interestfor and popover="hint")',
    primitives: ['ngui-tooltip'],
    requiredFlags: [],
    fixture: `
      <button type="button" id="probe-hint-before">Before the trigger</button>
      <button type="button" id="probe-hint-trigger" interestfor="probe-hint-target">Hint trigger</button>
      <div id="probe-hint-target" popover="hint">Probe hint text</div>
    `,
    async verify({ container, check, waitFor }) {
      check(
        Object.hasOwn(HTMLButtonElement.prototype, 'interestForElement'),
        'HTMLButtonElement.interestForElement is missing: interest invokers are not implemented',
      );
      const stateProbe = document.createElement('div');
      stateProbe.setAttribute('popover', 'hint');
      check(
        stateProbe.popover === 'hint',
        `popover="hint" is not a recognized state (it round-trips as "${stateProbe.popover}"): ` +
          'hints would not coexist with auto popovers',
      );
      const before = query<HTMLElement>(container, '#probe-hint-before');
      const trigger = query<InterestInvoker>(container, '#probe-hint-trigger');
      const hint = query<HTMLElement>(container, '#probe-hint-target');
      check(trigger.interestForElement === hint, 'interestfor does not resolve to the hint popover');
      const interestLog: string[] = [];
      hint.addEventListener('interest', (event) =>
        interestLog.push(`interest:${(event as InterestEventLike).source ? 'sourced' : 'sourceless'}`),
      );
      hint.addEventListener('loseinterest', () => interestLog.push('loseinterest'));
      await userEvent.click(before);
      await userEvent.tab();
      check(document.activeElement === trigger, 'the hint trigger did not take keyboard focus');
      await waitFor(() => hint.matches(':popover-open'), 'keyboard focus did not show the hint');
      check(document.activeElement === trigger, 'showing the hint moved focus away from the trigger');
      await userEvent.keyboard('{Escape}');
      await waitFor(() => !hint.matches(':popover-open'), 'Escape did not dismiss the hint');
      check(document.activeElement === trigger, 'dismissing the hint moved focus away from the trigger');
      // Pointer interest without remaining keyboard interest on the trigger.
      trigger.blur();
      await userEvent.hover(trigger);
      await waitFor(() => hint.matches(':popover-open'), 'hovering the trigger did not show the hint');
      await userEvent.hover(before);
      await waitFor(
        () => !hint.matches(':popover-open'),
        'moving the pointer away with no keyboard interest did not dismiss the hint',
      );
      check(
        interestLog.includes('interest:sourced'),
        `the interest events were ${JSON.stringify(interestLog)} instead of a sourced interest on the hint`,
      );
    },
  },
  {
    id: 'anchor-flipping',
    feature: 'anchor flipping (position-area and position-try-fallbacks)',
    primitives: ['ngui-popover', 'ngui-tooltip'],
    requiredFlags: [],
    fixture: `
      <style>
        #probe-anchor-top-trigger { position: fixed; top: 4px; left: 8px; }
        #probe-anchor-bottom-trigger { position: fixed; bottom: 4px; left: 8px; }
        #probe-anchor-unrelated-trigger { position: fixed; top: 4px; right: 8px; }
        #probe-anchor-bottom-popover { min-block-size: 120px; }
        @supports (position-area: block-end) {
          #probe-anchor-top-popover,
          #probe-anchor-bottom-popover {
            position-area: block-end span-inline-end;
            position-try-fallbacks: flip-block;
            inset: auto;
            margin: 0;
          }
        }
      </style>
      <button type="button" id="probe-anchor-top-trigger" popovertarget="probe-anchor-top-popover">Top</button>
      <div id="probe-anchor-top-popover" popover="auto">Top popover</div>
      <button type="button" id="probe-anchor-bottom-trigger" popovertarget="probe-anchor-bottom-popover">Bottom</button>
      <div id="probe-anchor-bottom-popover" popover="auto">Bottom popover</div>
      <button type="button" id="probe-anchor-unrelated-trigger" popovertarget="probe-anchor-unrelated-popover">
        Unrelated
      </button>
      <div id="probe-anchor-unrelated-popover" popover="auto">Unrelated popover</div>
    `,
    async verify({ container, check, waitFor }) {
      check(
        Object.hasOwn(HTMLElement.prototype, 'popover'),
        'HTMLElement.popover is missing: the Popover API is not implemented',
      );
      check(CSS.supports('anchor-name: --probe-anchor'), 'CSS anchor positioning (anchor-name) is not supported');
      check(
        CSS.supports('position-area: block-end'),
        'position-area is not supported: anchored surfaces cannot be placed beside their invoker',
      );
      check(
        CSS.supports('position-try-fallbacks: flip-block'),
        'position-try-fallbacks is not supported: anchored surfaces cannot flip at the viewport edge',
      );
      const topTrigger = query<HTMLElement>(container, '#probe-anchor-top-trigger');
      const topPopover = query<HTMLElement>(container, '#probe-anchor-top-popover');
      const bottomTrigger = query<HTMLElement>(container, '#probe-anchor-bottom-trigger');
      const bottomPopover = query<HTMLElement>(container, '#probe-anchor-bottom-popover');
      const unrelatedTrigger = query<HTMLElement>(container, '#probe-anchor-unrelated-trigger');
      const unrelatedPopover = query<HTMLElement>(container, '#probe-anchor-unrelated-popover');

      await userEvent.click(bottomTrigger);
      await waitFor(() => bottomPopover.matches(':popover-open'), 'the bottom invoker did not open its popover');
      const bottomTriggerRect = bottomTrigger.getBoundingClientRect();
      const flippedRect = bottomPopover.getBoundingClientRect();
      check(
        flippedRect.bottom <= bottomTriggerRect.top + 4,
        `the surface did not flip above its invoker near the viewport edge ` +
          `(popover bottom ${flippedRect.bottom} vs invoker top ${bottomTriggerRect.top})`,
      );
      check(flippedRect.top >= -1, `the flipped surface left the viewport (top ${flippedRect.top})`);
      bottomPopover.hidePopover();
      await waitFor(() => !bottomPopover.matches(':popover-open'), 'the bottom popover did not close');

      await userEvent.click(topTrigger);
      await waitFor(() => topPopover.matches(':popover-open'), 'the top invoker did not open its popover');
      const topTriggerRect = topTrigger.getBoundingClientRect();
      const topPopoverRect = topPopover.getBoundingClientRect();
      check(
        topPopoverRect.top >= topTriggerRect.bottom - 4,
        `the surface did not open below its invoker with room available ` +
          `(popover top ${topPopoverRect.top} vs invoker bottom ${topTriggerRect.bottom})`,
      );
      topPopover.hidePopover();
      await waitFor(() => !topPopover.matches(':popover-open'), 'the top popover did not close');

      await userEvent.click(unrelatedTrigger);
      await waitFor(() => unrelatedPopover.matches(':popover-open'), 'the unstyled popover did not open');
      const unrelatedRect = unrelatedPopover.getBoundingClientRect();
      const centerX = unrelatedRect.left + unrelatedRect.width / 2;
      const centerY = unrelatedRect.top + unrelatedRect.height / 2;
      check(
        Math.abs(centerX - window.innerWidth / 2) <= 24 && Math.abs(centerY - window.innerHeight / 2) <= 24,
        `an unstyled popover left the user-agent centered placement ` +
          `(center ${Math.round(centerX)},${Math.round(centerY)} in ${window.innerWidth}x${window.innerHeight})`,
      );
    },
  },
  {
    id: 'canceled-activation',
    feature: 'canceled activation (a prevented click restores checkbox and radio state without input or change)',
    primitives: ['ngui-checkbox', 'ngui-switch', 'ngui-radio-group'],
    requiredFlags: [],
    fixture: `
      <input type="checkbox" id="probe-cancel-checked" checked aria-label="Probe checked checkbox">
      <input type="checkbox" id="probe-cancel-mixed" aria-label="Probe mixed checkbox">
      <input type="radio" name="probe-cancel-radio" id="probe-cancel-radio-a" value="a" checked aria-label="Probe radio A">
      <input type="radio" name="probe-cancel-radio" id="probe-cancel-radio-b" value="b" aria-label="Probe radio B">
    `,
    async verify({ container, check }) {
      const checked = query<HTMLInputElement>(container, '#probe-cancel-checked');
      const mixed = query<HTMLInputElement>(container, '#probe-cancel-mixed');
      const radioA = query<HTMLInputElement>(container, '#probe-cancel-radio-a');
      const radioB = query<HTMLInputElement>(container, '#probe-cancel-radio-b');
      const inputs = [checked, mixed, radioA, radioB];
      const events: string[] = [];
      for (const input of inputs) {
        for (const type of ['input', 'change']) {
          input.addEventListener(type, () => events.push(`${input.id}:${type}`));
        }
        input.addEventListener('click', (event) => event.preventDefault());
      }
      mixed.indeterminate = true;

      await userEvent.click(checked);
      check(checked.checked, 'a prevented click did not restore a checked checkbox to checked');
      check(!checked.indeterminate, 'a prevented click on a checked checkbox changed its mixed state');

      await userEvent.click(mixed);
      check(
        !mixed.checked && mixed.indeterminate,
        'a prevented click did not restore a mixed checkbox to unchecked and indeterminate',
      );

      await userEvent.click(radioB);
      check(radioA.checked && !radioB.checked, 'a prevented click changed the selected radio button instead of restoring it');
      check(events.length === 0, `a prevented activation fired ${JSON.stringify(events)} instead of no input or change events`);
    },
  },
  {
    id: 'internals-aria',
    feature: 'ElementInternals ARIA (role and ariaReadOnly reach the accessibility tree)',
    primitives: ['ngui-radio-group', 'ngui-toggle-group', 'ngui-listbox'],
    requiredFlags: [],
    fixture: `
      <probe-internals-radio id="probe-internals-radio" aria-label="Probe internals radiogroup"></probe-internals-radio>
      <probe-internals-group id="probe-internals-group" aria-label="Probe internals group"></probe-internals-group>
      <probe-internals-textbox id="probe-internals-textbox" aria-label="Probe internals textbox"></probe-internals-textbox>
    `,
    async verify({ container, check, note }) {
      const internalsApi =
        typeof (HTMLElement.prototype as { attachInternals?: unknown }).attachInternals === 'function';
      check(internalsApi, 'attachInternals() is missing: an element cannot expose role or readOnly through ElementInternals');
      if (!internalsApi) return;

      defineProbeElement('probe-internals-radio', (internals) => {
        internals.role = 'radiogroup';
        internals.ariaReadOnly = 'true';
      });
      defineProbeElement('probe-internals-group', (internals) => {
        internals.role = 'group';
      });
      defineProbeElement('probe-internals-textbox', (internals) => {
        internals.role = 'textbox';
        internals.ariaReadOnly = 'true';
      });

      const radiogroup = query<AriaHost>(container, '#probe-internals-radio');
      check(radiogroup.internals?.role === 'radiogroup', 'ElementInternals.role did not hold "radiogroup"');
      check(
        radiogroup.internals?.ariaReadOnly === 'true',
        `ElementInternals.ariaReadOnly did not hold "true" (got "${String(radiogroup.internals?.ariaReadOnly)}")`,
      );

      const radioNode = await getAxNodeByName('Probe internals radiogroup');
      check(
        radioNode?.role?.value === 'radiogroup',
        `ElementInternals.role="radiogroup" did not reach the accessibility tree (AX role is "${radioNode?.role?.value}")`,
      );

      const groupNode = await getAxNodeByName('Probe internals group');
      check(
        groupNode?.role?.value === 'group',
        `ElementInternals.role="group" did not reach the accessibility tree (AX role is "${groupNode?.role?.value}")`,
      );

      const textboxNode = await getAxNodeByName('Probe internals textbox');
      check(
        textboxNode?.role?.value === 'textbox',
        `ElementInternals.role="textbox" did not reach the accessibility tree (AX role is "${textboxNode?.role?.value}")`,
      );
      check(
        axProperty(textboxNode, 'readonly') === true,
        `ElementInternals.ariaReadOnly="true" did not reach the accessibility tree as readonly (AX readonly is "${String(
          axProperty(textboxNode, 'readonly'),
        )}")`,
      );
      // CDP only serializes the AX readonly property for text-entry roles; the
      // radiogroup host still reflects ariaReadOnly through ElementInternals.
      note('readonly AX mapping is checked on a textbox role because CDP omits it from radiogroup AX nodes');
    },
  },
  {
    id: 'focus-group-axis',
    feature: 'focus group axis and role behavior (focusgroup axes, wrapping and behavior tokens)',
    primitives: ['ngui-toggle-group'],
    requiredFlags: [],
    fixture: `
      <div id="probe-fg-axis-inline" focusgroup="toolbar inline wrap" aria-label="Probe inline group">
        <button type="button" id="probe-fg-axis-inline-1">Inline one</button>
        <button type="button" id="probe-fg-axis-inline-2" disabled>Inline two</button>
        <button type="button" id="probe-fg-axis-inline-3">Inline three</button>
      </div>
      <div id="probe-fg-axis-block" focusgroup="toolbar block wrap" aria-label="Probe block group">
        <button type="button" id="probe-fg-axis-block-1">Block one</button>
        <button type="button" id="probe-fg-axis-block-2" disabled>Block two</button>
        <button type="button" id="probe-fg-axis-block-3">Block three</button>
      </div>
      <div id="probe-fg-axis-nowrap" focusgroup="toolbar inline" aria-label="Probe no-wrap group">
        <button type="button" id="probe-fg-axis-nowrap-1">No-wrap one</button>
        <button type="button" id="probe-fg-axis-nowrap-2">No-wrap two</button>
      </div>
      <div id="probe-fg-axis-token" focusgroup="toolbar inline wrap" aria-label="Probe toolbar role">
        <button type="button">Token one</button>
        <button type="button">Token two</button>
      </div>
      <probe-fg-axis-group id="probe-fg-axis-group" focusgroup="toolbar inline wrap" aria-label="Probe group role">
        <button type="button">Group one</button>
        <button type="button">Group two</button>
      </probe-fg-axis-group>
    `,
    async verify({ container, check }) {
      check(
        Object.hasOwn(HTMLElement.prototype, 'focusGroup'),
        'HTMLElement.focusGroup is missing: the focusgroup attribute is not implemented',
      );

      const inlineFirst = query<HTMLButtonElement>(container, '#probe-fg-axis-inline-1');
      const inlineThird = query<HTMLButtonElement>(container, '#probe-fg-axis-inline-3');
      inlineFirst.focus();
      await userEvent.keyboard('{ArrowRight}');
      check(
        document.activeElement === inlineThird,
        `ArrowRight on the inline group moved focus to ${document.activeElement?.id || document.activeElement?.tagName} ` +
          `instead of skipping the disabled item to #${inlineThird.id}`,
      );
      await userEvent.keyboard('{ArrowRight}');
      check(document.activeElement === inlineFirst, 'ArrowRight on the last inline item did not wrap to the first');
      await userEvent.keyboard('{ArrowLeft}');
      check(document.activeElement === inlineThird, 'ArrowLeft on the first inline item did not wrap to the last');
      await userEvent.keyboard('{ArrowDown}');
      check(document.activeElement === inlineThird, 'ArrowDown moved focus inside the inline axis group');

      const blockFirst = query<HTMLButtonElement>(container, '#probe-fg-axis-block-1');
      const blockThird = query<HTMLButtonElement>(container, '#probe-fg-axis-block-3');
      blockFirst.focus();
      await userEvent.keyboard('{ArrowDown}');
      check(
        document.activeElement === blockThird,
        `ArrowDown on the block group moved focus to ${document.activeElement?.id || document.activeElement?.tagName} ` +
          `instead of skipping the disabled item to #${blockThird.id}`,
      );
      await userEvent.keyboard('{ArrowDown}');
      check(document.activeElement === blockFirst, 'ArrowDown on the last block item did not wrap to the first');
      await userEvent.keyboard('{ArrowUp}');
      check(document.activeElement === blockThird, 'ArrowUp on the first block item did not wrap to the last');
      await userEvent.keyboard('{ArrowRight}');
      check(document.activeElement === blockThird, 'ArrowRight moved focus inside the block axis group');

      const nowrapFirst = query<HTMLButtonElement>(container, '#probe-fg-axis-nowrap-1');
      const nowrapSecond = query<HTMLButtonElement>(container, '#probe-fg-axis-nowrap-2');
      nowrapFirst.focus();
      await userEvent.keyboard('{ArrowRight}');
      check(document.activeElement === nowrapSecond, 'ArrowRight did not move inside the non-wrapping group');
      await userEvent.keyboard('{ArrowRight}');
      check(
        document.activeElement === nowrapSecond,
        'ArrowRight wrapped inside a group without the wrap token',
      );
      await userEvent.keyboard('{ArrowLeft}');
      await userEvent.keyboard('{ArrowLeft}');
      check(
        document.activeElement === nowrapFirst,
        'ArrowLeft wrapped inside a group without the wrap token',
      );

      const tokenNode = await getAxNodeByName('Probe toolbar role');
      check(
        tokenNode?.role?.value === 'toolbar',
        `focusgroup="toolbar inline wrap" exposed role "${tokenNode?.role?.value}" instead of "toolbar": ` +
          'the behavior token does not map to its role',
      );

      const internalsApi =
        typeof (HTMLElement.prototype as { attachInternals?: unknown }).attachInternals === 'function';
      check(internalsApi, 'attachInternals() is missing: ElementInternals.role cannot expose the toggle group role');
      if (internalsApi) {
        defineProbeElement('probe-fg-axis-group', (internals) => {
          internals.role = 'group';
        });
        const groupNode = await getAxNodeByName('Probe group role');
        check(
          groupNode?.role?.value === 'group',
          `ElementInternals.role="group" with focusgroup="toolbar inline wrap" exposed role ` +
            `"${groupNode?.role?.value}" instead of "group"`,
        );
      }
    },
  },
  {
    id: 'user-validity',
    feature: 'user validity (:user-valid and :user-invalid only after interaction or submission)',
    primitives: ['Field recipe', 'Input recipe', 'Form recipe'],
    requiredFlags: [],
    fixture: `
      <form id="probe-validity-valid-form">
        <label for="probe-validity-email">Email</label>
        <input id="probe-validity-email" name="email" type="email" required>
      </form>
      <form id="probe-validity-blur-form">
        <label for="probe-validity-name">Secondary email</label>
        <input id="probe-validity-name" name="secondary-email" type="email" required>
      </form>
      <form id="probe-validity-submit-form">
        <label for="probe-validity-code">Code</label>
        <input id="probe-validity-code" name="code" type="text" required>
        <button type="submit" id="probe-validity-submit">Submit</button>
      </form>
      <button type="button" id="probe-validity-neutral">Neutral</button>
    `,
    async verify({ container, check }) {
      const validForm = query<HTMLFormElement>(container, '#probe-validity-valid-form');
      const blurForm = query<HTMLFormElement>(container, '#probe-validity-blur-form');
      const submitForm = query<HTMLFormElement>(container, '#probe-validity-submit-form');
      const email = query<HTMLInputElement>(container, '#probe-validity-email');
      const name = query<HTMLInputElement>(container, '#probe-validity-name');
      const code = query<HTMLInputElement>(container, '#probe-validity-code');
      const submitButton = query<HTMLButtonElement>(container, '#probe-validity-submit');
      const neutral = query<HTMLButtonElement>(container, '#probe-validity-neutral');
      const submitted: string[] = [];
      for (const form of [validForm, blurForm, submitForm]) {
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          submitted.push(form.id);
        });
      }

      check(email.matches(':invalid'), 'a required empty email did not match :invalid on initial load');
      for (const input of [email, name, code]) {
        check(!input.matches(':user-invalid'), `${input.id} matched :user-invalid on initial load`);
        check(!input.matches(':user-valid'), `${input.id} matched :user-valid on initial load`);
      }

      await userEvent.click(email);
      await userEvent.keyboard('person@example.com');
      await userEvent.click(neutral);
      check(email.matches(':user-valid'), 'a valid email did not match :user-valid after leaving the field');
      check(!email.matches(':user-invalid'), 'a valid email matched :user-invalid after leaving the field');

      await userEvent.click(name);
      await userEvent.keyboard('not-an-email');
      await userEvent.click(neutral);
      check(name.matches(':user-invalid'), 'an invalid email did not match :user-invalid after leaving the field');
      check(!name.matches(':user-valid'), 'an invalid email matched :user-valid after leaving the field');

      check(!code.matches(':user-invalid'), 'the submit form input was already :user-invalid before submission');
      await userEvent.click(submitButton);
      check(
        !submitted.includes(submitForm.id),
        'the empty required form submitted instead of being blocked by native constraint validation',
      );
      check(code.matches(':user-invalid'), 'submitting the form did not mark the empty required input :user-invalid');
      check(!code.matches(':user-valid'), 'the empty required input matched :user-valid after submitting the form');
    },
  },
  {
    id: 'custom-commands',
    feature: 'custom invoker commands (--prefixed command events on an input target)',
    primitives: ['ngui-number-field', 'ngui-password-field', 'ngui-combobox', 'ngui-autocomplete'],
    requiredFlags: [],
    fixture: `
      <input type="number" id="probe-command-input" aria-label="Probe command target">
      <button type="button" id="probe-command-button" commandfor="probe-command-input" command="--step-up">
        Step up
      </button>
      <button type="button" id="probe-command-disabled" commandfor="probe-command-input" command="--step-up" disabled>
        Disabled step up
      </button>
    `,
    async verify({ container, check }) {
      const input = query<HTMLInputElement>(container, '#probe-command-input');
      const button = query<InvokerButton>(container, '#probe-command-button');
      const disabled = query<InvokerButton>(container, '#probe-command-disabled');
      check(button.commandForElement === input, 'commandfor does not resolve to the input element');
      check(button.command === '--step-up', `the button reports command "${button.command}" instead of "--step-up"`);
      const delivered: CommandEventLike[] = [];
      input.addEventListener('command', (event) => delivered.push(event as CommandEventLike));

      const activations: Array<[string, () => Promise<void>]> = [
        ['click', () => userEvent.click(button)],
        ['Enter', () => userEvent.keyboard('{Enter}')],
        ['Space', () => userEvent.keyboard(' ')],
      ];
      for (const [name, activate] of activations) {
        delivered.length = 0;
        button.focus();
        await activate();
        check(delivered.length === 1, `${name} dispatched ${delivered.length} command events on the input instead of one`);
        const [event] = delivered;
        if (!event) continue;
        check(event.command === '--step-up', `${name} delivered command "${event.command}" instead of "--step-up"`);
        check(event.source === button, `${name} delivered a command event whose source is not the invoking button`);
      }

      delivered.length = 0;
      // userEvent waits for a disabled button to become enabled, so activate it from script.
      disabled.click();
      check(delivered.length === 0, 'a disabled button dispatched a command event');
    },
  },
  {
    id: 'vertical-range',
    feature: 'vertical range inputs (writing-mode arrow keys and accessible orientation)',
    primitives: ['ngui-slider'],
    requiredFlags: [],
    fixture: `
      <input type="range" id="probe-vertical-range" aria-label="Probe vertical range" min="0" max="10" step="1" value="5"
        style="writing-mode: vertical-lr; direction: rtl">
    `,
    async verify({ container, check }) {
      const range = query<HTMLInputElement>(container, '#probe-vertical-range');
      const rect = range.getBoundingClientRect();
      check(rect.height > rect.width, `the range did not lay out vertically (${rect.width}x${rect.height})`);
      range.focus();
      await userEvent.keyboard('{ArrowUp}');
      check(range.value === '6', `ArrowUp moved the value from 5 to ${range.value} instead of 6`);
      await userEvent.keyboard('{ArrowDown}{ArrowDown}');
      check(range.value === '4', `two ArrowDown presses left the value at ${range.value} instead of 4`);
      const node = await getAxNodeByName('Probe vertical range');
      check(node?.role?.value === 'slider', `the range exposed role "${node?.role?.value}" instead of "slider"`);
      check(
        axProperty(node, 'orientation') === 'vertical',
        `the accessibility tree reports orientation "${String(axProperty(node, 'orientation'))}" instead of "vertical"`,
      );
    },
  },
  {
    id: 'input-selectionchange',
    feature: 'input selectionchange (caret changes are reported on the input)',
    primitives: ['ngui-otp-field'],
    requiredFlags: [],
    fixture: `
      <input type="text" id="probe-selection-input" aria-label="Probe selection input">
    `,
    async verify({ container, check, waitFor }) {
      const input = query<HTMLInputElement>(container, '#probe-selection-input');
      let seen: string[] = [];
      input.addEventListener('selectionchange', () => seen.push(`${input.selectionStart}-${input.selectionEnd}`));
      const expectSelection = async (action: string, selection: string) => {
        await waitFor(
          () => seen.at(-1) === selection,
          `${action} did not report selection ${selection} through selectionchange on the input`,
        );
        seen = [];
      };
      input.focus();
      await userEvent.keyboard('123');
      await expectSelection('typing', '3-3');
      await userEvent.keyboard('{ArrowLeft}');
      await expectSelection('ArrowLeft', '2-2');
      await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}');
      await expectSelection('Shift+ArrowLeft', '1-2');
      input.setSelectionRange(0, 0);
      await expectSelection('setSelectionRange()', '0-0');
    },
  },
  {
    id: 'customizable-select',
    feature: 'customizable select (appearance: base-select, ::picker(select) and selectedcontent)',
    primitives: ['Select recipe'],
    requiredFlags: [],
    fixture: `
      <style>
        #probe-select, #probe-select::picker(select) { appearance: base-select; }
      </style>
      <form>
        <label for="probe-select">Probe fruit</label>
        <select id="probe-select" name="fruit">
          <button><selectedcontent></selectedcontent></button>
          <optgroup label="Citrus">
            <option value="lemon" selected><span aria-hidden="true">*</span> Lemon</option>
            <option value="lime"><span aria-hidden="true">+</span> Lime</option>
          </optgroup>
          <hr>
          <option value="fig">Fig</option>
        </select>
      </form>
    `,
    async verify({ container, check, waitFor }) {
      for (const condition of [
        'appearance: base-select',
        'selector(::picker(select))',
        'selector(option::checkmark)',
        'selector(select::picker-icon)',
        'selector(select:open)',
      ]) {
        check(CSS.supports(condition), `${condition} is not supported`);
      }
      const select = query<HTMLSelectElement>(container, '#probe-select');
      const mirror = query<HTMLElement>(select, 'selectedcontent');
      const [lemon, lime] = [...select.options];
      const events: string[] = [];
      for (const type of ['input', 'change']) select.addEventListener(type, () => events.push(type));
      const mirrored = () => mirror.textContent?.trim();

      check(getComputedStyle(select).appearance === 'base-select', 'the select did not take appearance: base-select');
      await waitFor(() => mirrored() === '* Lemon', 'selectedcontent did not mirror the selected option');
      select.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => select.matches(':open'), 'Enter did not open the picker');
      await waitFor(() => document.activeElement === lemon, 'the picker did not focus the selected option');
      await userEvent.keyboard('{ArrowDown}');
      check(document.activeElement === lime, 'ArrowDown did not move focus to the next option');
      await userEvent.keyboard('{Enter}');
      await waitFor(() => !select.matches(':open'), 'Enter did not close the picker');
      check(select.value === 'lime', `Enter left the value at "${select.value}" instead of "lime"`);
      check(document.activeElement === select, 'choosing an option did not return focus to the select');
      check(
        events.join() === 'input,change',
        `choosing an option fired ${JSON.stringify(events)} instead of one input and one change`,
      );
      await waitFor(() => mirrored() === '+ Lime', 'selectedcontent did not follow the new selection');
    },
  },
  {
    id: 'focus-group-listbox',
    feature: 'focus group listbox behavior (focusgroup="listbox" keys, single tab stop, wrap and inline)',
    primitives: ['ngui-listbox'],
    requiredFlags: [],
    fixture: `
      <button type="button" id="probe-fgl-before">Before</button>
      <div id="probe-fgl-list" role="listbox" focusgroup="listbox" aria-label="Probe listbox">
        <div role="option" tabindex="0" id="probe-fgl-1">One</div>
        <div role="option" tabindex="0" id="probe-fgl-2">Two</div>
        <div role="option" tabindex="0" id="probe-fgl-3">Three</div>
      </div>
      <button type="button" id="probe-fgl-after">After</button>
      <div role="listbox" focusgroup="listbox inline wrap" aria-label="Probe horizontal listbox">
        <div role="option" tabindex="0" id="probe-fgl-wrap-1">Left</div>
        <div role="option" tabindex="0" id="probe-fgl-wrap-2">Right</div>
      </div>
      <button type="button" id="probe-fgl-disabled-before">Before disabled</button>
      <div role="listbox" focusgroup="listbox" aria-label="Probe disabled listbox">
        <div role="option" tabindex="-1">Skipped one</div>
        <div role="option" tabindex="-1">Skipped two</div>
      </div>
      <button type="button" id="probe-fgl-disabled-after">After disabled</button>
    `,
    async verify({ container, check, note }) {
      check(
        Object.hasOwn(HTMLElement.prototype, 'focusGroup'),
        'HTMLElement.focusGroup is missing: the focusgroup attribute is not implemented',
      );
      const element = (suffix: string) => query<HTMLElement>(container, `#probe-fgl-${suffix}`);
      const expectFocus = async (keys: string, suffix: string, detail: string) => {
        await userEvent.keyboard(keys);
        check(
          document.activeElement === element(suffix),
          `${detail} (focus is on ${document.activeElement?.id || document.activeElement?.tagName})`,
        );
      };

      element('before').focus();
      await expectFocus('{Tab}', '1', 'Tab did not enter the listbox on the first option');
      await expectFocus('{ArrowDown}', '2', 'ArrowDown did not move to the next option');
      await expectFocus('{ArrowRight}', '2', 'ArrowRight moved focus in a vertical listbox');
      await expectFocus('{End}', '3', 'End did not move to the last option');
      await expectFocus('{ArrowDown}', '3', 'ArrowDown wrapped without the wrap token');
      await expectFocus('{Home}', '1', 'Home did not move to the first option');
      await expectFocus('{ArrowUp}', '1', 'ArrowUp wrapped without the wrap token');
      await expectFocus('{ArrowDown}', '2', 'ArrowDown did not move to the second option');
      await expectFocus('{Tab}', 'after', 'the listbox is more than one tab stop');
      await expectFocus('{Shift>}{Tab}{/Shift}', '2', 'Shift+Tab did not return to the last focused option');

      element('wrap-1').focus();
      await expectFocus('{ArrowDown}', 'wrap-1', 'ArrowDown moved focus in an inline listbox');
      await expectFocus('{ArrowRight}', 'wrap-2', 'ArrowRight did not move inside an inline listbox');
      await expectFocus('{ArrowRight}', 'wrap-1', 'ArrowRight did not wrap with the wrap token');
      await expectFocus('{ArrowLeft}', 'wrap-2', 'ArrowLeft did not wrap with the wrap token');

      element('disabled-before').focus();
      await expectFocus('{Tab}', 'disabled-after', 'options with tabindex="-1" stayed in sequential focus');

      // The listbox primitive extends ranges itself, so either native behavior
      // is usable as long as preventDefault() suppresses any movement.
      element('1').focus();
      await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
      note(`Shift+ArrowDown ${document.activeElement === element('1') ? 'did not move' : 'moved'} focus natively`);
      element('1').focus();
      query<HTMLElement>(container, '#probe-fgl-list').addEventListener('keydown', (event) => event.preventDefault());
      await expectFocus('{Shift>}{ArrowDown}{/Shift}', '1', 'preventDefault() did not stop Shift+ArrowDown');
    },
  },
  {
    id: 'aria-element-reflection',
    feature: 'ARIA element reflection (ariaActiveDescendantElement and ariaControlsElements)',
    primitives: ['ngui-combobox', 'ngui-autocomplete'],
    requiredFlags: [],
    fixture: `
      <input type="text" role="combobox" aria-expanded="true" aria-label="Probe reflection input">
      <div role="listbox" aria-label="Probe reflection list">
        <div role="option">Probe first option</div>
        <div role="option">Probe second option</div>
      </div>
    `,
    async verify({ container, check, waitFor }) {
      check(
        'ariaActiveDescendantElement' in Element.prototype && 'ariaControlsElements' in Element.prototype,
        'ARIA element reflection is missing: references would need generated IDs',
      );
      type Reflecting = HTMLInputElement & {
        ariaActiveDescendantElement: Element | null;
        ariaControlsElements: readonly Element[] | null;
      };
      const input = query<Reflecting>(container, 'input');
      const list = query<HTMLElement>(container, '[role="listbox"]');
      const second = query<HTMLElement>(container, '[role="option"]:last-child');
      const related = (relation: string) => getAxRelatedNames('Probe reflection input', relation);

      input.ariaControlsElements = [list];
      input.ariaActiveDescendantElement = second;
      check(input.ariaActiveDescendantElement === second, 'ariaActiveDescendantElement did not hold the option');
      check(input.ariaControlsElements?.[0] === list, 'ariaControlsElements did not hold the list');
      const active = await related('activedescendant');
      check(
        active.join() === 'Probe second option',
        `the active descendant did not reach the accessibility tree (got ${JSON.stringify(active)})`,
      );
      const controls = await related('controls');
      check(
        controls.join() === 'Probe reflection list',
        `the controlled list did not reach the accessibility tree (got ${JSON.stringify(controls)})`,
      );

      input.ariaControlsElements = null;
      input.ariaActiveDescendantElement = null;
      let cleared = false;
      for (let attempt = 0; attempt < 20 && !cleared; attempt += 1) {
        cleared = (await related('activedescendant')).length === 0 && (await related('controls')).length === 0;
        if (!cleared) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      await waitFor(() => cleared, 'setting the references to null did not remove them from the accessibility tree');
    },
  },
  {
    id: 'form-associated',
    feature: 'form-associated custom elements (form value, validity anchor and form callbacks)',
    primitives: ['ngui-combobox'],
    requiredFlags: [],
    fixture: `
      <form>
        <fieldset>
          <probe-form-associated name="probe-multi"><input aria-label="Probe anchor"></probe-form-associated>
        </fieldset>
        <button type="submit">Submit</button>
      </form>
    `,
    async verify({ container, check, waitFor, note }) {
      type FormInternals = {
        setFormValue(value: string | FormData | null, state?: string): void;
        setValidity(flags: ValidityStateFlags, message?: string, anchor?: HTMLElement): void;
        validationMessage: string;
      };
      if (!customElements.get('probe-form-associated')) {
        customElements.define(
          'probe-form-associated',
          class extends HTMLElement {
            static formAssociated = true;
            internals = (this as HTMLElement & { attachInternals: () => FormInternals }).attachInternals();
            calls: string[] = [];
            formResetCallback() {
              this.calls.push('reset');
            }
            formDisabledCallback(disabled: boolean) {
              this.calls.push(`disabled:${disabled}`);
            }
          },
        );
      }
      const form = query<HTMLFormElement>(container, 'form');
      const host = query<HTMLElement & { internals: FormInternals; calls: string[] }>(
        container,
        'probe-form-associated',
      );
      const input = query<HTMLInputElement>(host, 'input');
      const submitted = () => new FormData(form).getAll('probe-multi').join();
      let submissions = 0;
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        submissions += 1;
      });

      const values = new FormData();
      values.append('probe-multi', 'a');
      values.append('probe-multi', 'b');
      host.internals.setFormValue(values);
      check(submitted() === 'a,b', `a FormData value submitted "${submitted()}" instead of two entries`);
      host.internals.setFormValue('c');
      check(submitted() === 'c', `a string value submitted "${submitted()}" instead of "c"`);
      host.internals.setFormValue(null);
      check(!new FormData(form).has('probe-multi'), 'a null value still submitted an entry');

      host.internals.setValidity({ valueMissing: true }, 'Probe missing', input);
      check(host.matches(':invalid'), 'setValidity() did not make the host match :invalid');
      check(host.internals.validationMessage === 'Probe missing', 'the validation message was not kept');
      await userEvent.click(query<HTMLButtonElement>(container, 'button'));
      check(submissions === 0, 'an invalid form-associated element did not block submission');
      check(document.activeElement === input, 'the blocked submission did not focus the validity anchor');
      note(`the invalid host ${host.matches(':user-invalid') ? 'matches' : 'does not match'} :user-invalid`);
      host.internals.setValidity({});
      check(host.matches(':valid'), 'clearing validity did not make the host match :valid');

      form.reset();
      await waitFor(() => host.calls.includes('reset'), 'formResetCallback did not run on form reset');
      const fieldset = query<HTMLFieldSetElement>(container, 'fieldset');
      fieldset.disabled = true;
      await waitFor(() => host.calls.includes('disabled:true'), 'a disabled fieldset did not call formDisabledCallback');
      fieldset.disabled = false;
      await waitFor(() => host.calls.includes('disabled:false'), 're-enabling did not call formDisabledCallback');

      // State restoration needs a real history traversal. It runs in a popup,
      // whose history is its own, so going back can never leave the test page.
      const page = (body: string) =>
        URL.createObjectURL(new Blob([`<!doctype html>${body}`], { type: 'text/html' }));
      const formPage = page(`
        <script>
          customElements.define('probe-restore', class extends HTMLElement {
            static formAssociated = true;
            internals = this.attachInternals();
            formStateRestoreCallback(state, mode) { this.dataset.restored = mode + ':' + state; }
          });
        </script>
        <form><probe-restore name="probe-restore"></probe-restore></form>
      `);
      const otherPage = page('<p>elsewhere</p>');
      const popup = window.open(formPage);
      try {
        check(popup, 'the restore check could not open a popup');
        if (!popup) return;
        const find = <T extends Element>(selector: string) =>
          popup.document.readyState === 'complete' ? popup.document.querySelector<T>(selector) : null;
        const restoreHost = () => find<HTMLElement & { internals?: FormInternals }>('probe-restore');
        // A navigation started during load replaces the history entry, so
        // let each load finish before moving on.
        const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
        await waitFor(() => restoreHost()?.internals, 'the restore page did not load');
        await settle();
        restoreHost()?.internals?.setFormValue('submitted', 'saved-state');
        popup.location.assign(otherPage);
        await waitFor(() => find('p'), 'the popup did not navigate away');
        await settle();
        popup.history.back();
        await waitFor(
          () => restoreHost()?.dataset.restored === 'restore:saved-state',
          'history traversal did not call formStateRestoreCallback with the saved state',
        );
      } finally {
        popup?.close();
        URL.revokeObjectURL(formPage);
        URL.revokeObjectURL(otherPage);
      }
    },
  },
  {
    id: 'popover-source-anchor',
    feature: 'popover source anchoring (showPopover({ source }) anchors position-area)',
    primitives: ['ngui-combobox', 'ngui-autocomplete'],
    requiredFlags: [],
    fixture: `
      <style>
        #probe-source-top { position: fixed; top: 4px; left: 40px; width: 240px; }
        #probe-source-bottom { position: fixed; bottom: 4px; left: 40px; width: 240px; }
        [data-probe-source-popup] {
          position-area: block-end span-inline-end;
          position-try-fallbacks: flip-block;
          min-inline-size: anchor-size(inline);
          min-block-size: 120px;
          inset: auto;
          margin: 0;
        }
      </style>
      <input id="probe-source-top" aria-label="Probe top source">
      <input id="probe-source-bottom" aria-label="Probe bottom source">
      <div popover="manual" data-probe-source-popup>x</div>
    `,
    verify({ container, check }) {
      const popup = query<HTMLElement & { showPopover(options: { source: Element }): void }>(container, '[popover]');
      for (const side of ['top', 'bottom']) {
        const input = query<HTMLInputElement>(container, `#probe-source-${side}`);
        popup.showPopover({ source: input });
        const anchor = input.getBoundingClientRect();
        const rect = popup.getBoundingClientRect();
        check(
          side === 'top' ? Math.abs(rect.top - anchor.bottom) <= 1 : Math.abs(rect.bottom - anchor.top) <= 1,
          `the popup of the ${side} input is not ${side === 'top' ? 'below' : 'flipped above'} it ` +
            `(popup ${rect.top}-${rect.bottom}, input ${anchor.top}-${anchor.bottom})`,
        );
        check(Math.abs(rect.left - anchor.left) <= 1, `the popup of the ${side} input is not aligned with it`);
        check(rect.width >= anchor.width - 1, `the popup is narrower than its ${side} input (${rect.width}px)`);
        popup.hidePopover();
      }
    },
  },
];
