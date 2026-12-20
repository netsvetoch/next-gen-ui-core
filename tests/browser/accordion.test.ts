import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, NguiAccordionElement } from '../../src/index.js';
import { registerLifecycleTests } from './lifecycle.ts';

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

function mountStateStyles(): HTMLStyleElement {
  return mount<HTMLStyleElement>(
    `<style>
      ngui-accordion { --accordion-state: closed; }
      ngui-accordion:state(open) { --accordion-state: open; }
    </style>`,
  );
}

function getItems(host: Element): HTMLDetailsElement[] {
  return Array.from(host.children).filter(
    (child): child is HTMLDetailsElement => child instanceof HTMLDetailsElement,
  );
}

function getSummary(item: HTMLDetailsElement): HTMLElement {
  const summary = item.querySelector(':scope > summary');
  if (!(summary instanceof HTMLElement)) {
    throw new Error('Expected a direct summary child inside details.');
  }
  return summary;
}

function nextMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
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

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('preserves initial open items in default mode and derives :state(open)', () => {
  mountStateStyles();

  const host = mount<NguiAccordionElement>(
    `<ngui-accordion>
      <details open>
        <summary>First</summary>
        <p>First content</p>
      </details>
      <details>
        <summary>Second</summary>
        <p>Second content</p>
      </details>
      <details open>
        <summary>Third</summary>
        <p>Third content</p>
      </details>
    </ngui-accordion>`,
  );

  const [first, second, third] = getItems(host);
  expect(host.exclusive).toBe(false);
  expect(first.open).toBe(true);
  expect(second.open).toBe(false);
  expect(third.open).toBe(true);
  expect(first.hasAttribute('name')).toBe(false);
  expect(second.hasAttribute('name')).toBe(false);
  expect(third.hasAttribute('name')).toBe(false);
  expect(host.matches(':state(open)')).toBe(true);
  expect(getComputedStyle(host).getPropertyValue('--accordion-state').trim()).toBe('open');

  const closedHost = mount<NguiAccordionElement>(
    `<ngui-accordion>
      <details><summary>Alpha</summary><p>Alpha content</p></details>
      <details><summary>Beta</summary><p>Beta content</p></details>
    </ngui-accordion>`,
  );

  expect(closedHost.matches(':state(open)')).toBe(false);
  expect(getComputedStyle(closedHost).getPropertyValue('--accordion-state').trim()).toBe('closed');
});

test('keeps multiple items open via click, Enter, and Space in normal keyboard order', async () => {
  mountStateStyles();
  const lead = mount<HTMLButtonElement>('<button type="button">Before accordion</button>');

  const host = mount<NguiAccordionElement>(
    `<ngui-accordion>
      <details open>
        <summary>First</summary>
        <p>First content</p>
      </details>
      <details>
        <summary>Second</summary>
        <p>Second content</p>
      </details>
      <details>
        <summary>Third</summary>
        <p>Third content</p>
      </details>
    </ngui-accordion>`,
  );

  const [first, second, third] = getItems(host);
  const firstSummary = getSummary(first);
  const secondSummary = getSummary(second);
  const thirdSummary = getSummary(third);

  // Normal keyboard order visits each summary in sequence.
  lead.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(firstSummary);
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(secondSummary);

  // Enter opens the second item while keeping the first open.
  await userEvent.keyboard('{Enter}');
  await waitForCondition(() => second.open, 'Enter should open the second item');
  expect(first.open).toBe(true);
  expect(host.matches(':state(open)')).toBe(true);

  // Tab advances to the third summary; Space opens it too.
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(thirdSummary);
  await userEvent.keyboard(' ');
  await waitForCondition(() => third.open, 'Space should open the third item');
  expect(first.open).toBe(true);
  expect(second.open).toBe(true);

  // Pointer click closes the second item without affecting its siblings.
  await userEvent.click(secondSummary);
  await waitForCondition(() => !second.open, 'click should close the second item');
  expect(first.open).toBe(true);
  expect(third.open).toBe(true);
  expect(host.matches(':state(open)')).toBe(true);
});

test('updates :state(open) when items open or close via script', async () => {
  mountStateStyles();

  const host = mount<NguiAccordionElement>(
    `<ngui-accordion>
      <details open>
        <summary>Only open</summary>
        <p>Details body</p>
      </details>
      <details>
        <summary>Closed sibling</summary>
        <p>More body</p>
      </details>
    </ngui-accordion>`,
  );

  const [first, second] = getItems(host);
  expect(host.matches(':state(open)')).toBe(true);

  // Closing the final open item clears :state(open).
  first.open = false;
  await waitForCondition(
    () => !first.open && !host.matches(':state(open)'),
    'clearing open on the final item should clear :state(open)',
  );
  expect(getComputedStyle(host).getPropertyValue('--accordion-state').trim()).toBe('closed');

  // Opening via attribute sets :state(open).
  second.setAttribute('open', '');
  await waitForCondition(
    () => second.open && host.matches(':state(open)'),
    'setting open attribute should match :state(open)',
  );
  expect(getComputedStyle(host).getPropertyValue('--accordion-state').trim()).toBe('open');

  // Removing open attribute clears :state(open).
  second.removeAttribute('open');
  await waitForCondition(
    () => !second.open && !host.matches(':state(open)'),
    'removing open attribute should clear :state(open)',
  );
});

test('enforces exclusive mode on connection, reflects exclusive, and switches modes cleanly', async () => {
  mountStateStyles();

  // Initial exclusive markup with multiple open items keeps only the first open.
  const host = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details open><summary>One</summary><p>One body</p></details>
      <details open><summary>Two</summary><p>Two body</p></details>
      <details open><summary>Three</summary><p>Three body</p></details>
    </ngui-accordion>`,
  );

  const [one, two, three] = getItems(host);
  expect(host.exclusive).toBe(true);
  expect(one.open).toBe(true);
  expect(two.open).toBe(false);
  expect(three.open).toBe(false);

  const groupName = one.getAttribute('name');
  expect(groupName).toBeTruthy();
  expect(two.getAttribute('name')).toBe(groupName);
  expect(three.getAttribute('name')).toBe(groupName);
  expect(host.matches(':state(open)')).toBe(true);

  // Removing exclusive releases owned names and allows multiple items to open.
  host.exclusive = false;
  expect(host.hasAttribute('exclusive')).toBe(false);
  expect(one.hasAttribute('name')).toBe(false);
  expect(two.hasAttribute('name')).toBe(false);
  expect(three.hasAttribute('name')).toBe(false);

  two.open = true;
  three.open = true;
  await waitForCondition(
    () => one.open && two.open && three.open,
    'default mode should allow multiple open items after removing exclusive',
  );

  // Close the first item so two and three are open; enabling exclusive keeps two.
  one.open = false;
  await waitForCondition(() => !one.open, 'first item should close');

  host.setAttribute('exclusive', 'exclusive');
  expect(host.exclusive).toBe(true);
  expect(one.open).toBe(false);
  expect(two.open).toBe(true);
  expect(three.open).toBe(false);
  expect(one.getAttribute('name')).toBe(groupName);
  expect(two.getAttribute('name')).toBe(groupName);
  expect(three.getAttribute('name')).toBe(groupName);

  // Setting true while already present preserves the existing attribute value.
  host.exclusive = true;
  expect(host.getAttribute('exclusive')).toBe('exclusive');
  expect(host.matches(':state(open)')).toBe(true);
});

test('isolates adjacent exclusive groups and allows collapsing to empty', async () => {
  mountStateStyles();

  const firstGroup = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details open><summary>A1</summary><p>A1 content</p></details>
      <details><summary>A2</summary><p>A2 content</p></details>
    </ngui-accordion>`,
  );
  const secondGroup = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details open><summary>B1</summary><p>B1 content</p></details>
      <details><summary>B2</summary><p>B2 content</p></details>
    </ngui-accordion>`,
  );

  const [a1, a2] = getItems(firstGroup);
  const [b1, b2] = getItems(secondGroup);

  const nameA = a1.getAttribute('name');
  const nameB = b1.getAttribute('name');
  expect(nameA).toBeTruthy();
  expect(nameB).toBeTruthy();
  expect(nameA).not.toBe(nameB);
  expect(a2.getAttribute('name')).toBe(nameA);
  expect(b2.getAttribute('name')).toBe(nameB);

  // Opening A2 via click closes A1 and leaves B1 untouched.
  await userEvent.click(getSummary(a2));
  await waitForCondition(
    () => a2.open && !a1.open,
    'opening A2 should close A1 in the first exclusive group',
  );
  expect(b1.open).toBe(true);
  expect(b2.open).toBe(false);
  expect(firstGroup.matches(':state(open)')).toBe(true);
  expect(secondGroup.matches(':state(open)')).toBe(true);

  // Opening A1 via script closes A2 natively and still leaves B1 untouched.
  a1.open = true;
  await waitForCondition(
    () => a1.open && !a2.open,
    'programmatically opening A1 should close A2 in the first exclusive group',
  );
  expect(b1.open).toBe(true);
  expect(b2.open).toBe(false);

  // Collapsing the open item leaves the first group empty while second stays open.
  await userEvent.click(getSummary(a1));
  await waitForCondition(
    () => !a1.open && !firstGroup.matches(':state(open)'),
    'collapsing the active exclusive item should leave the first group empty',
  );
  expect(b1.open).toBe(true);
  expect(secondGroup.matches(':state(open)')).toBe(true);
});

test('ignores nested details inside wrappers or other details', async () => {
  mountStateStyles();

  const host = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details>
        <summary>Outer</summary>
        <details data-nested-in-details>
          <summary>Nested inside details</summary>
          <p>Nested body</p>
        </details>
      </details>
      <div>
        <details data-nested-in-div>
          <summary>Nested inside div</summary>
          <p>Wrapped body</p>
        </details>
      </div>
    </ngui-accordion>`,
  );

  const [outer] = getItems(host);
  const nestedInDetails = host.querySelector<HTMLDetailsElement>('[data-nested-in-details]')!;
  const nestedInDiv = host.querySelector<HTMLDetailsElement>('[data-nested-in-div]')!;

  expect(outer.hasAttribute('name')).toBe(true);
  expect(nestedInDetails.hasAttribute('name')).toBe(false);
  expect(nestedInDiv.hasAttribute('name')).toBe(false);

  nestedInDetails.open = true;
  nestedInDiv.open = true;
  await new Promise((resolve) => setTimeout(resolve, 30));

  expect(host.matches(':state(open)')).toBe(false);
});

test('releases and rebinds owned names across item transfers and replacements', async () => {
  mountStateStyles();

  const groupA = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details open><summary>A1</summary><p>A1 content</p></details>
      <details><summary>A2</summary><p>A2 content</p></details>
    </ngui-accordion>`,
  );
  const groupB = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details open><summary>B1</summary><p>B1 content</p></details>
    </ngui-accordion>`,
  );
  const defaultGroup = mount<NguiAccordionElement>(
    `<ngui-accordion>
      <details open><summary>D1</summary><p>D1 content</p></details>
    </ngui-accordion>`,
  );
  const parking = mount<HTMLDivElement>('<div></div>');

  const [a1, a2] = getItems(groupA);
  const [b1] = getItems(groupB);
  const nameA = a1.getAttribute('name');
  const nameB = b1.getAttribute('name');
  expect(nameA).toBeTruthy();
  expect(nameB).toBeTruthy();
  expect(nameA).not.toBe(nameB);

  // Transfer open item A1 into exclusive group B (after open B1):
  // B1 stays open (first in document order), A1 closes and adopts B's group name,
  // and group A becomes empty with :state(open) cleared.
  groupB.appendChild(a1);
  await nextMicrotask();
  await waitForCondition(
    () => !groupA.matches(':state(open)'),
    'removing the only open item from group A should clear its :state(open)',
  );

  expect(b1.open).toBe(true);
  expect(a1.open).toBe(false);
  expect(a1.getAttribute('name')).toBe(nameB);
  expect(b1.getAttribute('name')).toBe(nameB);
  expect(a2.getAttribute('name')).toBe(nameA);

  // Opening the transferred item closes B1 and never affects group A.
  a1.open = true;
  await waitForCondition(
    () => a1.open && !b1.open,
    'opening the transferred item should obey group B exclusivity',
  );
  expect(a2.open).toBe(false);
  expect(groupA.matches(':state(open)')).toBe(false);

  // Transfer A1 from exclusive group B into default accordion: releases B's owned name.
  defaultGroup.appendChild(a1);
  await nextMicrotask();
  expect(a1.hasAttribute('name')).toBe(false);
  expect(a1.open).toBe(true);
  expect(defaultGroup.matches(':state(open)')).toBe(true);

  // Replace A2 with a new details item: A2 loses group A's name and cannot affect A.
  const replacement = document.createElement('details');
  replacement.innerHTML = '<summary>A2 replacement</summary><p>Replacement body</p>';
  a2.replaceWith(replacement);
  await nextMicrotask();

  expect(a2.hasAttribute('name')).toBe(false);
  expect(replacement.getAttribute('name')).toBe(nameA);

  parking.appendChild(a2);
  a2.open = true;
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(groupA.matches(':state(open)')).toBe(false);

  // Verify the replacement now controls group A.
  replacement.open = true;
  await waitForCondition(
    () => groupA.matches(':state(open)'),
    'opening replacement item should match group A :state(open)',
  );
});

test.each([
  { timing: 'before regrouping', waitForRegrouping: false },
  { timing: 'after regrouping', waitForRegrouping: true },
])('opens a transferred closed item $timing', async ({ waitForRegrouping }) => {
  const source = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details open><summary>Source open item</summary></details>
      <details><summary>Transferred item</summary></details>
    </ngui-accordion>`,
  );
  const destination = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details open><summary>Destination open item</summary></details>
    </ngui-accordion>`,
  );
  const [sourceItem, transferredItem] = getItems(source);
  const [destinationItem] = getItems(destination);

  destination.appendChild(transferredItem);
  if (waitForRegrouping) await Promise.resolve();
  transferredItem.open = true;

  // Native grouping closes the open item whose name currently matches.
  expect(transferredItem.open).toBe(true);
  expect(sourceItem.open).toBe(waitForRegrouping);
  expect(destinationItem.open).toBe(!waitForRegrouping);

  await nextMicrotask();
  expect(transferredItem.getAttribute('name')).toBe(destinationItem.getAttribute('name'));
  expect(transferredItem.open).toBe(waitForRegrouping);
});

test('releases owned names and clears :state(open) on disconnect, then restores on reconnect', async () => {
  mountStateStyles();

  const host = mount<NguiAccordionElement>(
    `<ngui-accordion exclusive>
      <details open><summary>One</summary><p>One body</p></details>
      <details><summary>Two</summary><p>Two body</p></details>
    </ngui-accordion>`,
  );

  const [one, two] = getItems(host);
  const groupName = one.getAttribute('name');
  expect(groupName).toBeTruthy();
  expect(host.matches(':state(open)')).toBe(true);

  host.remove();
  expect(one.hasAttribute('name')).toBe(false);
  expect(two.hasAttribute('name')).toBe(false);
  expect(host.matches(':state(open)')).toBe(false);

  // While detached, multiple items can open without stale group coordination.
  two.open = true;
  expect(one.open).toBe(true);
  expect(two.open).toBe(true);
  expect(host.matches(':state(open)')).toBe(false);

  // Reconnecting restores exclusivity (keeping first open item) and :state(open).
  document.body.appendChild(host);
  expect(one.open).toBe(true);
  expect(two.open).toBe(false);
  expect(one.getAttribute('name')).toBe(groupName);
  expect(two.getAttribute('name')).toBe(groupName);
  expect(host.matches(':state(open)')).toBe(true);
});

registerLifecycleTests<NguiAccordionElement, HTMLElement>({
  name: 'ngui-accordion',
  createHost() {
    return document.createElement('ngui-accordion') as NguiAccordionElement;
  },
  createMarkup() {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Details heading';
    const body = document.createElement('p');
    body.textContent = 'Details content';
    details.append(summary, body);
    return { nodes: [details], control: summary };
  },
  createReplacement() {
    const summary = document.createElement('summary');
    summary.textContent = 'Details heading (replacement)';
    return summary;
  },
  async activate(control) {
    const details = control.parentElement;
    if (details instanceof HTMLDetailsElement) {
      const toggled = new Promise<void>((resolve) => {
        details.addEventListener('toggle', () => resolve(), { once: true });
      });
      await userEvent.click(control);
      await toggled;
      return;
    }
    await userEvent.click(control);
  },
  readState(host) {
    return {
      stateOpen: host.matches(':state(open)'),
    };
  },
});
