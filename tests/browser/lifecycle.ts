import { afterEach, describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

export interface LifecycleMarkup<TControl extends HTMLElement = HTMLElement> {
  nodes: Node[];
  control: TControl;
}

export interface LifecycleHarness<
  THost extends HTMLElement,
  TControl extends HTMLElement = HTMLElement,
> {
  /** Tag name or label used in test descriptions. */
  name: string;
  /** Create an empty, detached host element. */
  createHost(): THost;
  /** Create fresh light-DOM child nodes and identify the primary interactive control. */
  createMarkup(): LifecycleMarkup<TControl>;
  /** Create an equivalent replacement for the primary interactive control. */
  createReplacement(current: { host: THost; control: TControl }): TControl;
  /** Activate the given control using real user input. */
  activate(control: TControl): Promise<void>;
  /** Read observable host state so tests can detect changes and no-ops. */
  readState(host: THost): unknown;
  /** Optional host event expected to fire once per user activation. */
  actionEvent?: string;
  /** Control attributes expected to return to their original values on replacement. */
  releasedControlAttributes?: string[];
}

function nextMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

function mountAuthorStyles(): {
  style: HTMLStyleElement;
  cssClass: string;
  markerValue: string;
  outlineColor: string;
} {
  const cssClass = 'ngui-lifecycle-author-control';
  const markerValue = 'author-owned';
  const outlineColor = 'rgb(200, 30, 80)';
  const style = document.createElement('style');
  style.textContent = `
    .${cssClass} {
      --author-style-marker: ${markerValue};
      border: 2px solid rgb(10, 90, 140);
      padding: 6px 12px;
    }
    .${cssClass}:focus-visible {
      outline: 3px solid ${outlineColor};
      outline-offset: 2px;
    }
  `;
  document.head.appendChild(style);
  return { style, cssClass, markerValue, outlineColor };
}

async function focusWithKeyboardAndAssertIndication(
  control: HTMLElement,
  outlineColor: string,
  cleanupNodes: Element[],
): Promise<void> {
  const before = document.createElement('button');
  before.type = 'button';
  before.textContent = 'Focus lead-in';
  control.closest('body > *')?.before(before) ?? document.body.prepend(before);
  cleanupNodes.push(before);

  before.focus();
  expect(document.activeElement).toBe(before);

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(control);
  expect(control.matches(':focus-visible')).toBe(true);

  const computed = getComputedStyle(control);
  expect(computed.outlineStyle).toBe('solid');
  expect(computed.outlineWidth).toBe('3px');
  expect(computed.outlineColor).toBe(outlineColor);
}

/**
 * Registers shared lifecycle tests covering late child insertion, replacement,
 * removed-node isolation, repeated reconnection, and preservation of author
 * node identity, styles, listeners, and keyboard focus indication.
 */
export function registerLifecycleTests<
  THost extends HTMLElement,
  TControl extends HTMLElement = HTMLElement,
>(harness: LifecycleHarness<THost, TControl>): void {
  describe(`${harness.name} shared lifecycle`, () => {
    const mounted: Element[] = [];

    const track = <T extends Element>(node: T): T => {
      mounted.push(node);
      return node;
    };

    const countActionEvents = (host: THost): { count: () => number } => {
      let total = 0;
      if (harness.actionEvent) {
        host.addEventListener(harness.actionEvent, () => {
          total += 1;
        });
      }
      return { count: () => total };
    };

    afterEach(() => {
      while (mounted.length > 0) {
        mounted.pop()?.remove();
      }
    });

    test('becomes operable after late child insertion while preserving author styling, listener, and focus indication', async () => {
      const author = mountAuthorStyles();
      track(author.style);

      const host = track(harness.createHost());
      const events = countActionEvents(host);
      document.body.appendChild(host);

      const stateWhileEmpty = harness.readState(host);
      const { nodes, control } = harness.createMarkup();

      control.classList.add(author.cssClass);
      let authorClicks = 0;
      control.addEventListener('click', () => {
        authorClicks += 1;
      });

      host.append(...nodes);
      await nextMicrotask();

      // Same node, author styling, and keyboard focus indication remain intact.
      expect(host.contains(control)).toBe(true);
      expect(getComputedStyle(control).getPropertyValue('--author-style-marker').trim()).toBe(
        author.markerValue,
      );
      expect(getComputedStyle(control).borderTopColor).toBe('rgb(10, 90, 140)');

      await focusWithKeyboardAndAssertIndication(control, author.outlineColor, mounted);

      await harness.activate(control);
      expect(harness.readState(host)).not.toEqual(stateWhileEmpty);
      expect(authorClicks).toBe(1);
      if (harness.actionEvent) {
        expect(events.count()).toBe(1);
      }
    });

    test('replaces the control with a single action and prevents removed controls from affecting the host', async () => {
      const author = mountAuthorStyles();
      track(author.style);

      const host = track(harness.createHost());
      const events = countActionEvents(host);
      const { nodes, control: oldControl } = harness.createMarkup();
      const originalAttributes = (harness.releasedControlAttributes ?? []).map(
        (name) => ({ name, value: oldControl.getAttribute(name) }),
      );
      host.append(...nodes);
      document.body.appendChild(host);
      await nextMicrotask();

      for (let reconnects = 0; reconnects < 2; reconnects += 1) {
        host.remove();
        document.body.appendChild(host);
        await nextMicrotask();
      }

      const stateBeforeReplacement = harness.readState(host);
      const replacement = harness.createReplacement({ host, control: oldControl });
      replacement.classList.add(author.cssClass);
      let replacementAuthorClicks = 0;
      replacement.addEventListener('click', () => {
        replacementAuthorClicks += 1;
      });

      // Replace the active control; also place the removed node outside the host
      // so both synchronous and real user clicks can be asserted against it.
      oldControl.replaceWith(replacement);

      // Synchronous activation before the MutationObserver microtask must be ignored.
      oldControl.click();
      if (harness.actionEvent) {
        expect(events.count()).toBe(0);
      }

      await nextMicrotask();
      expect(harness.readState(host)).toEqual(stateBeforeReplacement);
      for (const { name, value } of originalAttributes) {
        expect(oldControl.getAttribute(name), `released ${name}`).toBe(value);
      }
      if (harness.actionEvent) {
        expect(events.count()).toBe(0);
      }

      const parking = track(document.createElement('div'));
      parking.appendChild(oldControl);
      document.body.appendChild(parking);

      await harness.activate(oldControl);
      expect(harness.readState(host)).toEqual(stateBeforeReplacement);
      if (harness.actionEvent) {
        expect(events.count()).toBe(0);
      }

      // Replacement keeps node identity, author styles, focus indication, and fires once.
      expect(host.contains(replacement)).toBe(true);
      expect(getComputedStyle(replacement).getPropertyValue('--author-style-marker').trim()).toBe(
        author.markerValue,
      );
      await focusWithKeyboardAndAssertIndication(replacement, author.outlineColor, mounted);

      await harness.activate(replacement);
      expect(harness.readState(host)).not.toEqual(stateBeforeReplacement);
      expect(replacementAuthorClicks).toBe(1);
      if (harness.actionEvent) {
        expect(events.count()).toBe(1);
      }
    });

    test('survives repeated disconnection and reconnection with one action and preserved author affordances', async () => {
      const author = mountAuthorStyles();
      track(author.style);

      const host = track(harness.createHost());
      const events = countActionEvents(host);
      const { nodes, control } = harness.createMarkup();
      control.classList.add(author.cssClass);
      let authorClicks = 0;
      control.addEventListener('click', () => {
        authorClicks += 1;
      });

      host.append(...nodes);
      document.body.appendChild(host);
      await nextMicrotask();

      const initialState = harness.readState(host);

      // First disconnect -> click while detached must not affect host state.
      host.remove();
      const firstDetachedState = harness.readState(host);
      control.click();
      expect(harness.readState(host)).toEqual(firstDetachedState);
      if (harness.actionEvent) {
        expect(events.count()).toBe(0);
      }

      // First reconnect.
      document.body.appendChild(host);
      await nextMicrotask();

      // Second disconnect -> click while detached must still not affect host state.
      host.remove();
      const secondDetachedState = harness.readState(host);
      control.click();
      expect(harness.readState(host)).toEqual(secondDetachedState);
      if (harness.actionEvent) {
        expect(events.count()).toBe(0);
      }

      // Second reconnect.
      document.body.appendChild(host);
      await nextMicrotask();

      expect(host.contains(control)).toBe(true);
      expect(getComputedStyle(control).getPropertyValue('--author-style-marker').trim()).toBe(
        author.markerValue,
      );
      expect(getComputedStyle(control).borderTopColor).toBe('rgb(10, 90, 140)');

      await focusWithKeyboardAndAssertIndication(control, author.outlineColor, mounted);

      // Reset author click count after detached clicks (which still invoke the author's
      // own listener) so we verify the final connected activation invokes it once.
      const clicksBeforeActivation = authorClicks;
      await harness.activate(control);
      expect(harness.readState(host)).not.toEqual(initialState);
      expect(authorClicks - clicksBeforeActivation).toBe(1);
      if (harness.actionEvent) {
        expect(events.count()).toBe(1);
      }
    });
  });
}
