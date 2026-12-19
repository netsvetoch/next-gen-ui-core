/**
 * Small browser fixtures and behavior checks for the platform features the
 * primitives build on. Each probe exercises raw browser behavior with plain
 * markup and real keyboard or pointer input, so the result reflects the engine
 * rather than the library. `requiredFlags` names the launch flags a feature
 * needs beyond the noise-only baseline; they stay empty until the target build
 * proves an experiment is required.
 */

import { userEvent } from 'vitest/browser';

import type { CapabilityProbe } from './capability-harness.ts';

/** Structural types for APIs newer than the project's TypeScript lib. */
type StateSetLike = { add(state: string): void; delete(state: string): boolean; has(state: string): boolean };
type InternalsLike = { states: StateSetLike };
type StateHost = HTMLElement & { internals: InternalsLike };
type InvokerButton = HTMLButtonElement & { commandForElement: Element | null; command: string };
type InterestInvoker = HTMLButtonElement & { interestForElement: Element | null };
type CommandEventLike = Event & { command: string; source: EventTarget | null };
type InterestEventLike = Event & { source: EventTarget | null };

function query<T extends Element>(container: ParentNode, selector: string): T {
  const element = container.querySelector<T>(selector);
  if (!element) throw new Error(`the fixture is missing ${selector}`);
  return element;
}

export const capabilityProbes: CapabilityProbe[] = [
  {
    id: 'custom-states',
    feature: 'custom states (:state() and ElementInternals.states)',
    primitives: ['ngui-toggle', 'ngui-dialog', 'ngui-popover', 'ngui-tabs', 'ngui-accordion', 'ngui-tooltip'],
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
];
