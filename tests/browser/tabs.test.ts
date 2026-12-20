import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, NguiTabsElement } from '../../src/index.js';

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

function nextMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

interface TabSpec {
  id: string;
  label: string;
  panelHtml?: string;
  selected?: boolean;
  disabled?: boolean;
  omitPanel?: boolean;
  tabIndex?: number;
  panelTabIndex?: number;
}

function createTabsFixture(
  specs: TabSpec[],
  options?: {
    withLeadIn?: boolean;
    withTrailing?: boolean;
    tablistLabel?: string;
    focusgroupAttr?: string;
    extraPanelsHtml?: string;
  },
) {
  const leadIn = options?.withLeadIn
    ? mount<HTMLButtonElement>('<button type="button" data-lead-in>Before tabs</button>')
    : null;

  const focusgroup =
    options?.focusgroupAttr !== undefined ? ` focusgroup="${options.focusgroupAttr}"` : '';
  const tablistLabel = options?.tablistLabel ?? 'Settings sections';

  const tabsHtml = specs
    .map((spec) => {
      const selectedAttr = spec.selected ? ' aria-selected="true"' : '';
      const disabledAttr = spec.disabled ? ' disabled' : '';
      const tabindexAttr = spec.tabIndex !== undefined ? ` tabindex="${spec.tabIndex}"` : '';
      return `<button type="button" role="tab" id="${spec.id}"${selectedAttr}${disabledAttr}${tabindexAttr}>${spec.label}</button>`;
    })
    .join('\n');

  const panelsHtml = specs
    .filter((spec) => !spec.omitPanel)
    .map((spec) => {
      const content = spec.panelHtml ?? `<p>${spec.label} content</p>`;
      const tabindexAttr = spec.panelTabIndex !== undefined ? ` tabindex="${spec.panelTabIndex}"` : '';
      return `<div role="tabpanel" aria-labelledby="${spec.id}"${tabindexAttr}>${content}</div>`;
    })
    .join('\n');

  const host = mount<NguiTabsElement>(
    `<ngui-tabs>
      <div role="tablist" aria-label="${tablistLabel}"${focusgroup}>
        ${tabsHtml}
      </div>
      ${panelsHtml}
      ${options?.extraPanelsHtml ?? ''}
    </ngui-tabs>`,
  );

  const trailing = options?.withTrailing
    ? mount<HTMLButtonElement>('<button type="button" data-trailing>After tabs</button>')
    : null;

  const tablist = host.querySelector<HTMLElement>('[role="tablist"]')!;
  const tabs = specs.map((spec) => host.querySelector<HTMLButtonElement>(`#${spec.id}`)!);
  const panels = specs.map((spec) =>
    host.querySelector<HTMLElement>(`[role="tabpanel"][aria-labelledby="${spec.id}"]`),
  );

  return { host, tablist, tabs, panels, leadIn, trailing };
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('selects the first enabled tab by default and exposes read-only selectedId', () => {
  const firstId = nextId('tab-a');
  const secondId = nextId('tab-b');
  const thirdId = nextId('tab-c');

  const { host, tablist, tabs, panels } = createTabsFixture([
    { id: firstId, label: 'General', panelHtml: '<p>General text only</p>' },
    { id: secondId, label: 'Privacy', panelHtml: '<button type="button">Clear history</button>' },
    { id: thirdId, label: 'Disabled', disabled: true, panelHtml: '<p>Unavailable</p>' },
  ]);

  expect(tablist.getAttribute('focusgroup')).toBe('tablist nomemory wrap');
  expect(host.selectedId).toBe(firstId);

  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  expect(tabs[0].hasAttribute('focusgroupstart')).toBe(true);
  expect(tabs[1].getAttribute('aria-selected')).toBe('false');
  expect(tabs[1].hasAttribute('focusgroupstart')).toBe(false);
  expect(tabs[2].getAttribute('aria-selected')).toBe('false');
  expect(tabs[2].hasAttribute('focusgroupstart')).toBe(false);

  // Active text-only panel is visible and focusable.
  expect(panels[0]!.hasAttribute('hidden')).toBe(false);
  expect(panels[0]!.getAttribute('tabindex')).toBe('0');
  // Inactive enabled panel stays searchable.
  expect(panels[1]!.getAttribute('hidden')).toBe('until-found');
  expect(panels[1]!.hasAttribute('tabindex')).toBe(false);
  // Disabled tab's panel uses plain hidden.
  expect(panels[2]!.getAttribute('hidden')).toBe('');
  expect(panels[2]!.hasAttribute('tabindex')).toBe(false);

  // selectedId is read-only.
  const descriptor = Object.getOwnPropertyDescriptor(NguiTabsElement.prototype, 'selectedId');
  expect(typeof descriptor?.get).toBe('function');
  expect(descriptor?.set).toBeUndefined();
  expect(() => {
    (host as unknown as { selectedId: string }).selectedId = secondId;
  }).toThrow(TypeError);
  expect(host.selectedId).toBe(firstId);
});

test('prefers the first enabled tab marked aria-selected="true" over earlier or disabled tabs', () => {
  const disabledId = nextId('tab-dis');
  const firstEnabledId = nextId('tab-first');
  const markedOneId = nextId('tab-marked-1');
  const markedTwoId = nextId('tab-marked-2');

  const { host, tabs, panels } = createTabsFixture([
    { id: disabledId, label: 'Disabled selected', disabled: true, selected: true },
    { id: firstEnabledId, label: 'First enabled' },
    { id: markedOneId, label: 'Marked first', selected: true },
    { id: markedTwoId, label: 'Marked second', selected: true },
  ]);

  expect(host.selectedId).toBe(markedOneId);
  expect(tabs[0].getAttribute('aria-selected')).toBe('false');
  expect(tabs[1].getAttribute('aria-selected')).toBe('false');
  expect(tabs[2].getAttribute('aria-selected')).toBe('true');
  expect(tabs[2].hasAttribute('focusgroupstart')).toBe(true);
  expect(tabs[3].getAttribute('aria-selected')).toBe('false');

  expect(panels[0]!.getAttribute('hidden')).toBe('');
  expect(panels[1]!.getAttribute('hidden')).toBe('until-found');
  expect(panels[2]!.hasAttribute('hidden')).toBe(false);
  expect(panels[3]!.getAttribute('hidden')).toBe('until-found');
});

test('clicking an enabled tab selects it and clicking a disabled tab has no effect', async () => {
  const firstId = nextId('click-a');
  const secondId = nextId('click-b');
  const disabledId = nextId('click-dis');

  const { host, tabs, panels } = createTabsFixture([
    { id: firstId, label: 'First', panelHtml: '<p>Panel one</p>' },
    { id: secondId, label: '<span>Second</span>', panelHtml: '<button type="button">Action</button>' },
    { id: disabledId, label: 'Disabled', disabled: true, panelHtml: '<p>Disabled panel</p>' },
  ]);

  // Click nested span inside the second tab.
  const nestedLabel = tabs[1].querySelector('span')!;
  await userEvent.click(nestedLabel);
  expect(host.selectedId).toBe(secondId);
  expect(tabs[0].getAttribute('aria-selected')).toBe('false');
  expect(tabs[0].hasAttribute('focusgroupstart')).toBe(false);
  expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  expect(tabs[1].hasAttribute('focusgroupstart')).toBe(true);
  expect(panels[0]!.getAttribute('hidden')).toBe('until-found');
  expect(panels[0]!.hasAttribute('tabindex')).toBe(false);
  expect(panels[1]!.hasAttribute('hidden')).toBe(false);
  // Active panel contains a focusable button, so it does not get tabindex="0".
  expect(panels[1]!.hasAttribute('tabindex')).toBe(false);

  // Native disabled button ignores click.
  tabs[2].click();
  expect(host.selectedId).toBe(secondId);
  expect(panels[2]!.getAttribute('hidden')).toBe('');
});

test('navigates horizontally with ArrowRight and ArrowLeft, skipping disabled tabs and wrapping', async () => {
  const firstId = nextId('arrow-a');
  const middleDisabledId = nextId('arrow-dis');
  const lastId = nextId('arrow-c');

  const { host, tabs, panels } = createTabsFixture([
    { id: firstId, label: 'First' },
    { id: middleDisabledId, label: 'Middle disabled', disabled: true },
    { id: lastId, label: 'Last', tabIndex: -1 },
  ]);

  tabs[0].focus();
  expect(document.activeElement).toBe(tabs[0]);
  expect(host.selectedId).toBe(firstId);

  // ArrowRight skips the disabled tab and reaches the tab authored with tabindex="-1".
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(tabs[2]);
  expect(host.selectedId).toBe(lastId);
  expect(tabs[2].getAttribute('aria-selected')).toBe('true');
  expect(tabs[2].hasAttribute('focusgroupstart')).toBe(true);
  expect(panels[2]!.hasAttribute('hidden')).toBe(false);
  expect(panels[0]!.getAttribute('hidden')).toBe('until-found');

  // ArrowRight on last enabled wraps to first enabled.
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(tabs[0]);
  expect(host.selectedId).toBe(firstId);
  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  expect(panels[0]!.hasAttribute('hidden')).toBe(false);
  expect(panels[2]!.getAttribute('hidden')).toBe('until-found');

  // ArrowLeft on first enabled wraps to last enabled.
  await userEvent.keyboard('{ArrowLeft}');
  expect(document.activeElement).toBe(tabs[2]);
  expect(host.selectedId).toBe(lastId);

  // ArrowLeft skips disabled middle tab back to first enabled.
  await userEvent.keyboard('{ArrowLeft}');
  expect(document.activeElement).toBe(tabs[0]);
  expect(host.selectedId).toBe(firstId);

  tabs[2].remove();
  await nextMicrotask();
  expect(tabs[2].getAttribute('tabindex')).toBe('-1');
});

test('Tab enters selected tab, moves into active panel or its first control, and Shift+Tab returns to selected tab', async () => {
  const textId = nextId('tab-text');
  const controlId = nextId('tab-ctrl');
  const thirdId = nextId('tab-third');

  const { host, tabs, panels, leadIn, trailing } = createTabsFixture(
    [
      { id: textId, label: 'Text only', panelTabIndex: -1, panelHtml: '<p>Just prose here.</p>' },
      { id: controlId, label: 'With control', tabIndex: -1, panelHtml: '<button type="button" data-panel-btn>Save</button>' },
      { id: thirdId, label: 'Third', panelHtml: '<p>Third content</p>' },
    ],
    { withLeadIn: true, withTrailing: true },
  );

  // Click second tab (with focusable control inside its panel).
  await userEvent.click(tabs[1]);
  expect(host.selectedId).toBe(controlId);

  // Tab from selected tab proceeds to the active panel's first focusable control, bypassing other tabs.
  const panelButton = panels[1]!.querySelector<HTMLButtonElement>('[data-panel-btn]')!;
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panelButton);

  // Shift+Tab from panel control returns to selected tab.
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(tabs[1]);

  // Tab from before enters directly on selected tab (bypassing first tab).
  leadIn!.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(tabs[1]);

  // Switch to text-only first tab via ArrowLeft; Tab enters the panel itself via tabindex="0".
  await userEvent.keyboard('{ArrowLeft}');
  expect(document.activeElement).toBe(tabs[0]);
  expect(host.selectedId).toBe(textId);
  expect(panels[0]!.getAttribute('tabindex')).toBe('0');

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[0]);

  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(tabs[0]);

  // Entering from after the tabs with Shift+Tab lands on the active panel.
  trailing!.focus();
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(panels[0]);

  host.remove();
  expect(tabs[1].getAttribute('tabindex')).toBe('-1');
  expect(panels[0]!.getAttribute('tabindex')).toBe('-1');
});

test('inactive block-level panels hide their links and skip them in both tab directions', async () => {
  const { tabs, panels, trailing } = createTabsFixture(
    [
      { id: nextId('tab-link-a'), label: 'First', panelHtml: '<a href="#first">First link</a>' },
      { id: nextId('tab-link-b'), label: 'Second', panelHtml: '<a href="#second">Second link</a>' },
      { id: nextId('tab-link-c'), label: 'Third', panelHtml: '<a href="#third">Third link</a>' },
    ],
    { withTrailing: true },
  );
  const [firstLink, secondLink, thirdLink] = panels.map((panel) => panel!.querySelector('a')!);

  expect(firstLink.checkVisibility()).toBe(true);
  await userEvent.click(tabs[1]);

  // Until-found retains the panel's box, so check visibility on its content.
  expect(firstLink.checkVisibility()).toBe(false);
  expect(secondLink.checkVisibility()).toBe(true);
  expect(thirdLink.checkVisibility()).toBe(false);

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(secondLink);
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(trailing);
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(secondLink);
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(tabs[1]);
});

test('Tab enters active panel when its only control is not the radio group tab stop', async () => {
  const checkedGroup = nextId('radio-checked-group');
  const uncheckedGroup = nextId('radio-unchecked-group');
  const insideFirstGroup = nextId('radio-inside-first-group');

  mount<HTMLInputElement>(
    `<input type="radio" name="${checkedGroup}" checked data-external-checked>`,
  );
  mount<HTMLInputElement>(
    `<input type="radio" name="${uncheckedGroup}" data-external-unchecked>`,
  );

  const { host, tabs, panels } = createTabsFixture([
    {
      id: nextId('tab-radio-checked-outside'),
      label: 'Checked group member outside',
      panelHtml: `<input type="radio" name="${checkedGroup}" data-inside-checked>`,
    },
    {
      id: nextId('tab-radio-first-outside'),
      label: 'First group member outside',
      panelHtml: `<input type="radio" name="${uncheckedGroup}" data-inside-unchecked>`,
    },
    {
      id: nextId('tab-radio-first-inside'),
      label: 'First group member inside',
      panelHtml: `<input type="radio" name="${insideFirstGroup}" data-inside-first>`,
    },
  ]);

  expect(host.selectedId).toBe(tabs[0].id);
  expect(panels[0]!.getAttribute('tabindex')).toBe('0');
  tabs[0].focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[0]);
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(tabs[0]);

  await userEvent.click(tabs[1]);
  expect(panels[1]!.getAttribute('tabindex')).toBe('0');
  tabs[1].focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[1]);

  // A panel whose own radio is the group's tab stop still relies on that radio.
  await userEvent.click(tabs[2]);
  expect(panels[2]!.hasAttribute('tabindex')).toBe(false);
  const insideFirst = panels[2]!.querySelector<HTMLInputElement>('[data-inside-first]')!;
  tabs[2].focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(insideFirst);
});

test('Tab enters active panel when descendants do not participate in sequential keyboard navigation', async () => {
  const negButtonId = nextId('tab-neg-btn');
  const mixedNegId = nextId('tab-mixed-neg');
  const withSeqId = nextId('tab-with-seq');

  const { host, tabs, panels, trailing } = createTabsFixture(
    [
      {
        id: negButtonId,
        label: 'Negative tabindex button',
        panelHtml: '<button type="button" tabindex="-1">Programmatic only</button>',
      },
      {
        id: mixedNegId,
        label: 'Non-sequential controls',
        panelHtml: [
          '<button type="button" tabindex=" -1 ">Whitespace negative</button>',
          '<a href="#skip" tabindex="-1">Skipped link</a>',
          '<div tabindex="-2">Negative div</div>',
          '<div tabindex="invalid">Invalid div tabindex</div>',
        ].join(''),
      },
      {
        id: withSeqId,
        label: 'Mixed',
        panelHtml: [
          '<button type="button" tabindex="-1">Skipped</button>',
          '<button type="button" data-seq-btn>Reachable</button>',
        ].join(''),
      },
      {
        id: nextId('tab-closed-dialog'),
        label: 'Closed dialog',
        panelHtml: '<p>Visible text</p><dialog><button type="button">Inside dialog</button></dialog>',
      },
      {
        id: nextId('tab-hidden-control'),
        label: 'CSS-hidden button',
        panelHtml: '<p>Visible text</p><button type="button" style="display: none">Hidden</button>',
      },
    ],
    { withTrailing: true },
  );

  // Selected panel with only a tabindex="-1" button gets tabindex="0" and receives Tab focus.
  expect(host.selectedId).toBe(negButtonId);
  expect(panels[0]!.getAttribute('tabindex')).toBe('0');

  tabs[0].focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[0]);
  expect(document.activeElement).not.toBe(trailing);

  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(tabs[0]);

  trailing!.focus();
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(panels[0]);

  // Panel with whitespace negative, link tabindex="-1", tabindex="-2", or invalid div tabindex also stays reachable.
  await userEvent.click(tabs[1]);
  expect(host.selectedId).toBe(mixedNegId);
  expect(panels[1]!.getAttribute('tabindex')).toBe('0');

  tabs[1].focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[1]);

  // Panel containing both a skipped control and a sequential button focuses the button directly.
  await userEvent.click(tabs[2]);
  expect(host.selectedId).toBe(withSeqId);
  expect(panels[2]!.hasAttribute('tabindex')).toBe(false);

  const reachableButton = panels[2]!.querySelector<HTMLButtonElement>('[data-seq-btn]')!;
  tabs[2].focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(reachableButton);

  // Removing the last sequential control while the tab is focused makes the panel the next stop.
  const mixedPanel = panels[2]!;
  tabs[2].focus();
  reachableButton.remove();
  await nextMicrotask();
  expect(mixedPanel.getAttribute('tabindex')).toBe('0');
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(mixedPanel);

  // Adding the control back removes the fallback stop without reselecting the tab.
  mixedPanel.append(reachableButton);
  await nextMicrotask();
  expect(mixedPanel.hasAttribute('tabindex')).toBe(false);
  trailing!.focus();
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(reachableButton);

  // Disabling an existing control also restores the fallback stop.
  tabs[2].focus();
  reachableButton.disabled = true;
  await nextMicrotask();
  expect(mixedPanel.getAttribute('tabindex')).toBe('0');
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(mixedPanel);

  // Arrow navigation activates each panel; its non-rendered button must not replace the panel's tab stop.
  for (const index of [3, 4]) {
    tabs[index - 1].focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(tabs[index]);
    expect(host.selectedId).toBe(tabs[index].id);

    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(panels[index]);
    expect(panels[index]!.getAttribute('tabindex')).toBe('0');

    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(trailing);

    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(panels[index]);
  }
});

test('Tab enters a rendered image map without adding a panel tab stop', async () => {
  const { tabs, panels } = createTabsFixture([
    {
      id: nextId('tab-image-map'),
      label: 'Image map',
      panelHtml: [
        '<img alt="Map" width="32" height="32" usemap="#tabs-map"',
        ' src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">',
        '<map name="tabs-map"><area shape="rect" coords="0,0,31,31" href="#target" alt="Target"></map>',
      ].join(''),
    },
  ]);

  tabs[0].focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[0]!.querySelector('area'));
  expect(panels[0]!.hasAttribute('tabindex')).toBe(false);
});

test('falls back when the selected tab is disabled or removed, and clears selection when none remains', async () => {
  const firstId = nextId('fallback-a');
  const secondId = nextId('fallback-b');
  const thirdId = nextId('fallback-c');

  const { host, tabs, panels } = createTabsFixture([
    { id: firstId, label: 'First' },
    { id: secondId, label: 'Second', selected: true },
    { id: thirdId, label: 'Third' },
  ]);

  expect(host.selectedId).toBe(secondId);

  // Disable currently selected tab -> moves to first remaining enabled pair (First).
  tabs[1].disabled = true;
  await nextMicrotask();
  expect(host.selectedId).toBe(firstId);
  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  expect(tabs[0].hasAttribute('focusgroupstart')).toBe(true);
  expect(tabs[1].getAttribute('aria-selected')).toBe('false');
  expect(tabs[1].hasAttribute('focusgroupstart')).toBe(false);
  expect(panels[0]!.hasAttribute('hidden')).toBe(false);
  expect(panels[1]!.getAttribute('hidden')).toBe('');

  // Remove selected tab's panel -> moves to Third.
  panels[0]!.remove();
  await nextMicrotask();
  expect(host.selectedId).toBe(thirdId);
  expect(tabs[0].getAttribute('aria-selected')).toBe('false');
  expect(tabs[2].getAttribute('aria-selected')).toBe('true');
  expect(panels[2]!.hasAttribute('hidden')).toBe(false);

  // Remove last enabled tab's pair -> clears selection and conceals remaining panels with plain hidden.
  tabs[2].remove();
  await nextMicrotask();
  expect(host.selectedId).toBeNull();
  expect(panels[2]!.getAttribute('hidden')).toBe('');
  expect(panels[1]!.getAttribute('hidden')).toBe('');
});

test.each([true, false])('clears selection in an enclosing fieldset (initially disabled: %s)', async (initiallyDisabled) => {
  const firstId = nextId('fieldset-a');
  const secondId = nextId('fieldset-b');
  const fieldset = mount<HTMLFieldSetElement>(`
    <fieldset${initiallyDisabled ? ' disabled' : ''}>
      <legend>Settings</legend>
      <div>
        <ngui-tabs>
          <div role="tablist" aria-label="Settings sections">
            <button type="button" role="tab" id="${firstId}">First</button>
            <button type="button" role="tab" id="${secondId}" aria-selected="true">Second</button>
          </div>
          <div role="tabpanel" aria-labelledby="${firstId}">First panel</div>
          <div role="tabpanel" aria-labelledby="${secondId}">Second panel</div>
        </ngui-tabs>
      </div>
    </fieldset>
  `);
  const host = fieldset.querySelector<NguiTabsElement>('ngui-tabs')!;
  const tabs = host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  const panels = host.querySelectorAll<HTMLElement>('[role="tabpanel"]');

  if (!initiallyDisabled) {
    expect(host.selectedId).toBe(secondId);
    expect(panels[1].hasAttribute('hidden')).toBe(false);
    fieldset.disabled = true;
    expect(host.selectedId).toBeNull();
    await nextMicrotask();
  }

  expect(host.selectedId).toBeNull();
  for (const tab of tabs) {
    expect(tab.disabled).toBe(false);
    expect(tab.matches(':disabled')).toBe(true);
    expect(tab.getAttribute('aria-selected')).toBe('false');
    expect(tab.hasAttribute('focusgroupstart')).toBe(false);
  }
  for (const panel of panels) {
    expect(panel.getAttribute('hidden')).toBe('');
    expect(panel.hasAttribute('tabindex')).toBe(false);
  }

  fieldset.disabled = false;
  await nextMicrotask();
  expect(host.selectedId).toBe(secondId);
  expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  expect(panels[0].getAttribute('hidden')).toBe('until-found');
  expect(panels[1].hasAttribute('hidden')).toBe(false);
});

test('selects the first remaining enabled pair when the selected panel is removed while disconnected', () => {
  const firstId = nextId('reconnect-a');
  const secondId = nextId('reconnect-b');
  const thirdId = nextId('reconnect-c');
  const { host, tabs, panels } = createTabsFixture([
    { id: firstId, label: 'First' },
    { id: secondId, label: 'Second', selected: true },
    { id: thirdId, label: 'Third' },
  ]);

  expect(host.selectedId).toBe(secondId);
  tabs[2].click();
  expect(host.selectedId).toBe(thirdId);

  host.remove();
  panels[2]!.remove();
  document.body.append(host);

  expect(host.selectedId).toBe(firstId);
  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  expect(tabs[0].hasAttribute('focusgroupstart')).toBe(true);
  expect(tabs[1].getAttribute('aria-selected')).toBe('false');
  expect(panels[0]!.hasAttribute('hidden')).toBe(false);
  expect(panels[1]!.getAttribute('hidden')).toBe('until-found');
});

test('skips an unpaired tab during keyboard navigation and restores it when its panel returns', async () => {
  const firstId = nextId('orphan-a');
  const secondId = nextId('orphan-b');
  const thirdId = nextId('orphan-c');
  const disabledId = nextId('orphan-disabled');
  const { host, tabs, panels, leadIn } = createTabsFixture(
    [
      { id: firstId, label: 'First' },
      { id: secondId, label: 'Second' },
      { id: thirdId, label: 'Third' },
      { id: disabledId, label: 'Disabled', disabled: true },
    ],
    { withLeadIn: true },
  );
  const thirdPanel = panels[2]!;
  const disabledPanel = panels[3]!;
  tabs[3].setAttribute('disabled', 'disabled');

  tabs[1].focus();
  thirdPanel.remove();
  disabledPanel.remove();
  await nextMicrotask();

  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(tabs[0]);
  expect(host.selectedId).toBe(firstId);
  await userEvent.keyboard('{ArrowLeft}');
  expect(document.activeElement).toBe(tabs[1]);
  expect(host.selectedId).toBe(secondId);

  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[1]);
  leadIn!.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(tabs[1]);

  host.append(thirdPanel, disabledPanel);
  await nextMicrotask();
  expect(tabs[2].hasAttribute('disabled')).toBe(false);
  expect(tabs[3].getAttribute('disabled')).toBe('disabled');
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(tabs[2]);
  expect(host.selectedId).toBe(thirdId);
  expect(thirdPanel.hasAttribute('hidden')).toBe(false);
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(tabs[0]);
  expect(host.selectedId).toBe(firstId);
});

test('handles empty state, unmatched panels, and late markup insertion', async () => {
  const emptyHost = mount<NguiTabsElement>('<ngui-tabs></ngui-tabs>');
  expect(emptyHost.selectedId).toBeNull();

  const unmatchedId = nextId('unmatched-panel');
  const tabAId = nextId('late-a');
  const tabBId = nextId('late-b');

  // Insert the tablist before its matching panels.
  const tablist = document.createElement('div');
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', 'Late tabs');

  const tabA = document.createElement('button');
  tabA.type = 'button';
  tabA.setAttribute('role', 'tab');
  tabA.id = tabAId;
  tabA.textContent = 'Late A';

  const tabB = document.createElement('button');
  tabB.type = 'button';
  tabB.setAttribute('role', 'tab');
  tabB.id = tabBId;
  tabB.setAttribute('aria-selected', 'true');
  tabB.textContent = 'Late B';

  const panelA = document.createElement('div');
  panelA.setAttribute('role', 'tabpanel');
  panelA.setAttribute('aria-labelledby', tabAId);
  panelA.textContent = 'Late panel A';

  const panelB = document.createElement('div');
  panelB.setAttribute('role', 'tabpanel');
  panelB.setAttribute('aria-labelledby', tabBId);
  panelB.textContent = 'Late panel B';

  const orphanPanel = document.createElement('div');
  orphanPanel.setAttribute('role', 'tabpanel');
  orphanPanel.setAttribute('aria-labelledby', unmatchedId);
  orphanPanel.textContent = 'Orphan panel';

  tablist.append(tabA, tabB);
  emptyHost.append(tablist, orphanPanel);
  await nextMicrotask();

  expect(emptyHost.selectedId).toBeNull();
  expect(tabA.disabled).toBe(true);
  expect(tabB.disabled).toBe(true);
  expect(tabB.getAttribute('aria-selected')).toBe('false');
  expect(orphanPanel.getAttribute('hidden')).toBe('');

  emptyHost.append(panelA, panelB);
  await nextMicrotask();

  expect(emptyHost.selectedId).toBe(tabBId);
  expect(tablist.getAttribute('focusgroup')).toBe('tablist nomemory wrap');
  expect(tabA.getAttribute('aria-selected')).toBe('false');
  expect(tabB.getAttribute('aria-selected')).toBe('true');
  expect(tabB.hasAttribute('focusgroupstart')).toBe(true);
  expect(panelA.getAttribute('hidden')).toBe('until-found');
  expect(panelB.hasAttribute('hidden')).toBe(false);
  expect(orphanPanel.getAttribute('hidden')).toBe('');

  await userEvent.click(tabA);
  expect(emptyHost.selectedId).toBe(tabAId);
  expect(panelA.hasAttribute('hidden')).toBe(false);
  expect(panelB.getAttribute('hidden')).toBe('until-found');
});

test('skips a cloned panel in the tab order while it is inactive', async () => {
  const { host, tabs, panels } = createTabsFixture([
    { id: nextId('clone-a'), label: 'First' },
    { id: nextId('clone-b'), label: 'Second' },
  ]);
  const replacement = panels[0]!.cloneNode(true) as HTMLElement;
  expect(replacement.getAttribute('tabindex')).toBe('0');
  panels[0]!.replaceWith(replacement);
  await nextMicrotask();

  await userEvent.click(tabs[1]);
  expect(host.selectedId).toBe(tabs[1].id);
  expect(replacement.getAttribute('hidden')).toBe('until-found');
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[1]);
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(tabs[1]);

  expect(replacement.hasAttribute('tabindex')).toBe(false);
  replacement.remove();
  await nextMicrotask();
  expect(replacement.getAttribute('tabindex')).toBe('0');
  expect(replacement.hasAttribute('hidden')).toBe(false);
});

test('replaces tabs, tablist, and panels cleanly while isolating removed controls', async () => {
  const firstId = nextId('rep-a');
  const secondId = nextId('rep-b');
  const replacementId = nextId('rep-b2');

  const { host, tablist, tabs, panels } = createTabsFixture([
    { id: firstId, label: 'First' },
    { id: secondId, label: 'Second' },
  ]);

  for (let reconnects = 0; reconnects < 2; reconnects += 1) {
    host.remove();
    document.body.appendChild(host);
    await nextMicrotask();
  }

  expect(host.selectedId).toBe(firstId);

  // Replace unselected tab B and update its panel reference.
  const replacementTab = document.createElement('button');
  replacementTab.type = 'button';
  replacementTab.setAttribute('role', 'tab');
  replacementTab.id = replacementId;
  replacementTab.textContent = 'Second replacement';
  panels[1]!.setAttribute('aria-labelledby', replacementId);

  const oldTab = tabs[1];
  oldTab.replaceWith(replacementTab);
  oldTab.click();
  expect(host.selectedId).toBe(firstId);
  await nextMicrotask();
  expect(oldTab.hasAttribute('aria-selected')).toBe(false);

  // Activating removed tab parked outside the host must not affect the host.
  const parking = mount<HTMLDivElement>('<div></div>');
  parking.appendChild(oldTab);
  await userEvent.click(oldTab);
  expect(host.selectedId).toBe(firstId);

  // Replacement tab selects cleanly.
  await userEvent.click(replacementTab);
  expect(host.selectedId).toBe(replacementId);
  expect(panels[1]!.hasAttribute('hidden')).toBe(false);

  // Replace entire tablist; library-added focusgroup is released from the old tablist.
  const newTablist = document.createElement('div');
  newTablist.setAttribute('role', 'tablist');
  newTablist.setAttribute('aria-label', 'Replaced tablist');
  const newFirst = tabs[0].cloneNode(true) as HTMLButtonElement;
  const newSecond = replacementTab.cloneNode(true) as HTMLButtonElement;
  newTablist.append(newFirst, newSecond);

  tablist.replaceWith(newTablist);
  await nextMicrotask();
  expect(tablist.hasAttribute('focusgroup')).toBe(false);
  expect(replacementTab.hasAttribute('aria-selected')).toBe(false);
  expect(replacementTab.hasAttribute('focusgroupstart')).toBe(false);
  expect(newTablist.getAttribute('focusgroup')).toBe('tablist nomemory wrap');
  expect(host.selectedId).toBe(replacementId);

  const oldPanel = panels[0]!;
  expect(oldPanel.getAttribute('hidden')).toBe('until-found');
  const newPanel = oldPanel.cloneNode(true) as HTMLElement;
  newPanel.setAttribute('hidden', '');
  oldPanel.replaceWith(newPanel);
  await nextMicrotask();
  expect(oldPanel.hasAttribute('hidden')).toBe(false);
  expect(newPanel.getAttribute('hidden')).toBe('until-found');

  // Clicking old tablist button outside the host must not change selection.
  parking.appendChild(tablist);
  const detachedFirst = tablist.querySelector<HTMLButtonElement>(`#${firstId}`)!;
  await userEvent.click(detachedFirst);
  expect(host.selectedId).toBe(replacementId);

  await userEvent.click(newFirst);
  expect(host.selectedId).toBe(firstId);
  expect(newPanel.hasAttribute('hidden')).toBe(false);

  newPanel.remove();
  await nextMicrotask();
  expect(newPanel.getAttribute('hidden')).toBe('');
  expect(newPanel.hasAttribute('tabindex')).toBe(false);
});

test('preserves an author edit to tabindex when replacing the selected panel', async () => {
  const id = nextId('authored-tabindex');
  const { panels } = createTabsFixture([{ id, label: 'First' }]);
  const panel = panels[0]!;
  expect(panel.getAttribute('tabindex')).toBe('0');

  const replacement = panel.cloneNode(true) as HTMLElement;
  replacement.removeAttribute('tabindex');
  panel.setAttribute('tabindex', '-1');
  await nextMicrotask();
  expect(panel.getAttribute('tabindex')).toBe('0');

  panel.replaceWith(replacement);
  await nextMicrotask();

  expect(panel.getAttribute('tabindex')).toBe('-1');
  expect(replacement.getAttribute('tabindex')).toBe('0');
});

test('survives repeated disconnection and reconnection while preserving selection, listeners, and author styles', async () => {
  const style = mount<HTMLStyleElement>(`
    <style>
      .author-tab {
        --author-marker: tabs-owned;
        border: 2px solid rgb(10, 90, 140);
      }
      .author-tab:focus-visible {
        outline: 3px solid rgb(200, 30, 80);
        outline-offset: 2px;
      }
    </style>
  `);
  void style;

  const firstId = nextId('recon-a');
  const secondId = nextId('recon-b');

  const { host, tabs, panels, leadIn } = createTabsFixture(
    [
      { id: firstId, label: 'First' },
      { id: secondId, label: 'Second' },
    ],
    { withLeadIn: true },
  );

  tabs[1].classList.add('author-tab');
  let authorClicks = 0;
  tabs[1].addEventListener('click', () => {
    authorClicks += 1;
  });

  // Disconnect #1 -> detached click on unselected tab must not change selection.
  host.remove();
  tabs[1].click();
  expect(host.selectedId).toBe(firstId);
  expect(tabs[1].hasAttribute('aria-selected')).toBe(false);

  document.body.appendChild(host);
  await nextMicrotask();

  // Disconnect #2 -> preserve a non-default selection and ignore detached clicks.
  tabs[1].click();
  expect(host.selectedId).toBe(secondId);
  host.remove();
  tabs[0].click();
  expect(host.selectedId).toBe(secondId);

  document.body.appendChild(host);
  await nextMicrotask();
  expect(tabs[1].getAttribute('aria-selected')).toBe('true');

  // Author style and node identity remain intact.
  expect(host.contains(tabs[1])).toBe(true);
  expect(getComputedStyle(tabs[1]).getPropertyValue('--author-marker').trim()).toBe('tabs-owned');
  expect(getComputedStyle(tabs[1]).borderTopColor).toBe('rgb(10, 90, 140)');

  // Single activation after reconnect selects tab B and invokes author listener once.
  tabs[0].click();
  const clicksBefore = authorClicks;
  await userEvent.click(tabs[1]);
  expect(host.selectedId).toBe(secondId);
  expect(panels[1]!.hasAttribute('hidden')).toBe(false);
  expect(authorClicks - clicksBefore).toBe(1);

  // Keyboard entry and focus-visible indication still work after reconnect.
  leadIn!.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(tabs[1]);
  expect(tabs[1].matches(':focus-visible')).toBe(true);
  expect(getComputedStyle(tabs[1]).outlineColor).toBe('rgb(200, 30, 80)');
});

test('keeps transferred tabs working when their former host reconnects', async () => {
  const firstId = nextId('transfer-a');
  const secondId = nextId('transfer-b');
  const { host, tablist, tabs, panels } = createTabsFixture([
    { id: firstId, label: 'First' },
    { id: secondId, label: 'Second' },
  ]);
  const receiver = mount<NguiTabsElement>('<ngui-tabs></ngui-tabs>');

  host.remove();
  receiver.append(tablist, panels[0]!, panels[1]!);
  await nextMicrotask();
  expect(receiver.selectedId).toBe(firstId);

  document.body.appendChild(host);
  expect(host.selectedId).toBeNull();
  expect(tablist.getAttribute('focusgroup')).toBe('tablist nomemory wrap');
  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  expect(tabs[0].hasAttribute('focusgroupstart')).toBe(true);
  expect(panels[0]!.getAttribute('tabindex')).toBe('0');
  expect(panels[1]!.getAttribute('hidden')).toBe('until-found');

  tabs[0].focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(tabs[1]);
  expect(receiver.selectedId).toBe(secondId);
  expect(panels[1]!.getAttribute('tabindex')).toBe('0');
  expect(panels[1]!.hasAttribute('hidden')).toBe(false);

  receiver.remove();
  expect(tablist.hasAttribute('focusgroup')).toBe(false);
  expect(tabs[1].hasAttribute('focusgroupstart')).toBe(false);
  expect(panels[1]!.hasAttribute('tabindex')).toBe(false);
});

test('keeps managed tab attributes when a receiving host binds before the former host releases them', async () => {
  const firstId = nextId('immediate-a');
  const secondId = nextId('immediate-b');
  const thirdId = nextId('immediate-c');
  const { host, tablist, tabs, panels } = createTabsFixture([
    { id: firstId, label: 'First' },
    { id: secondId, label: 'Second' },
    { id: thirdId, label: 'Third' },
  ]);
  const receiver = mount<NguiTabsElement>('<ngui-tabs></ngui-tabs>');
  receiver.remove();

  receiver.append(tablist, panels[0]!, panels[1]!, panels[2]!);
  document.body.append(receiver);
  await nextMicrotask();

  expect(host.selectedId).toBeNull();
  expect(receiver.selectedId).toBe(firstId);
  expect(tablist.getAttribute('focusgroup')).toBe('tablist nomemory wrap');
  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  expect(tabs[0].hasAttribute('focusgroupstart')).toBe(true);
  expect(tabs[1].getAttribute('aria-selected')).toBe('false');
  expect(panels[0]!.getAttribute('tabindex')).toBe('0');
  expect(panels[1]!.getAttribute('hidden')).toBe('until-found');

  tabs[2].click();
  expect(receiver.selectedId).toBe(thirdId);
  expect(panels[0]!.hasAttribute('tabindex')).toBe(false);
  expect(panels[2]!.getAttribute('tabindex')).toBe('0');

  receiver.remove();
  expect(tablist.hasAttribute('focusgroup')).toBe(false);
  expect(tabs[2].hasAttribute('aria-selected')).toBe(false);
  expect(tabs[2].hasAttribute('focusgroupstart')).toBe(false);
  expect(panels[2]!.hasAttribute('tabindex')).toBe(false);
  expect(panels[1]!.hasAttribute('hidden')).toBe(false);
});

test('upgrades in place with preserved tab node, author styles, listeners, and focusgroup navigation', async () => {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  mounted.push(iframe);

  const ready = new Promise<{
    sameNode: boolean;
    borderBefore: string;
    borderAfter: string;
    authorClicks: number;
    selectedId: string | null;
    ariaSelected: string | null;
  }>((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      window.removeEventListener('message', onMessage);
      if (event.data?.ok) {
        resolve(event.data.value);
      } else {
        reject(new Error(event.data?.error ?? 'Upgrade check failed.'));
      }
    };
    window.addEventListener('message', onMessage);
  });

  iframe.srcdoc = `<!doctype html>
<html>
  <head>
    <style>
      .author-tab { border: 2px solid rgb(15, 110, 160); }
    </style>
  </head>
  <body>
    <ngui-tabs id="host">
      <div role="tablist" aria-label="Docs">
        <button id="t1" class="author-tab" type="button" role="tab">Overview</button>
        <button id="t2" class="author-tab" type="button" role="tab" aria-selected="true">API</button>
      </div>
      <div role="tabpanel" aria-labelledby="t1"><p>Overview body</p></div>
      <div role="tabpanel" aria-labelledby="t2"><p>API body</p></div>
    </ngui-tabs>
    <script type="module">
      const report = (payload) => parent.postMessage(payload, '*');
      try {
        const host = document.getElementById('host');
        const tabBefore = document.getElementById('t1');
        const borderBefore = getComputedStyle(tabBefore).borderTopColor;
        let authorClicks = 0;
        tabBefore.addEventListener('click', () => { authorClicks += 1; });

        const mod = await import(${JSON.stringify(MODULE_URL)});
        mod.defineAll();

        const tabAfter = host.querySelector('#t1');
        tabAfter.click();

        report({
          ok: true,
          value: {
            sameNode: tabAfter === tabBefore,
            borderBefore,
            borderAfter: getComputedStyle(tabAfter).borderTopColor,
            authorClicks,
            selectedId: host.selectedId,
            ariaSelected: tabAfter.getAttribute('aria-selected'),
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
  expect(result.authorClicks).toBe(1);
  expect(result.selectedId).toBe('t1');
  expect(result.ariaSelected).toBe('true');
});

async function waitForCondition(
  predicate: () => boolean,
  message: string,
  timeoutMs = 1500,
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for condition: ${message}`);
}

test('search reveal via beforematch updates selection, conceals previous panel, and retargets keyboard entry', async () => {
  const firstId = nextId('search-a');
  const secondId = nextId('search-b');
  const disabledId = nextId('search-dis');
  const targetId = nextId('search-needle');
  const originalUrl = location.href;

  const { host, tabs, panels, leadIn } = createTabsFixture(
    [
      { id: firstId, label: 'Overview', panelHtml: '<p>Overview text only</p>' },
      {
        id: secondId,
        label: 'Migration',
        panelHtml: `<p>Searchable guide: <span id="${targetId}">zephyr-token-42</span></p>`,
      },
      {
        id: disabledId,
        label: 'Archived',
        disabled: true,
        panelHtml: '<p>Archived content</p>',
      },
    ],
    { withLeadIn: true },
  );

  expect(host.selectedId).toBe(firstId);
  expect(tabs[0].hasAttribute('focusgroupstart')).toBe(true);
  expect(panels[0]!.getAttribute('tabindex')).toBe('0');
  expect(panels[1]!.getAttribute('hidden')).toBe('until-found');
  expect(panels[2]!.getAttribute('hidden')).toBe('');

  let beforematchFired = false;
  panels[1]!.addEventListener('beforematch', () => {
    beforematchFired = true;
  }, { once: true });

  try {
    // Fragment navigation exercises the same browser reveal path as Find in Page.
    location.hash = `#${targetId}`;
    await waitForCondition(
      () => beforematchFired && host.selectedId === secondId,
      'beforematch did not reveal the inactive panel and update selectedId',
    );
  } finally {
    history.replaceState(null, '', originalUrl);
  }

  expect(tabs[0].getAttribute('aria-selected')).toBe('false');
  expect(tabs[0].hasAttribute('focusgroupstart')).toBe(false);
  expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  expect(tabs[1].hasAttribute('focusgroupstart')).toBe(true);

  expect(panels[0]!.getAttribute('hidden')).toBe('until-found');
  expect(panels[0]!.hasAttribute('tabindex')).toBe(false);
  expect(panels[1]!.hasAttribute('hidden')).toBe(false);
  expect(panels[1]!.getAttribute('tabindex')).toBe('0');
  expect(panels[2]!.getAttribute('hidden')).toBe('');

  // Next Tab entry into the tablist lands on the newly selected tab.
  leadIn!.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(tabs[1]);

  // Moving from the newly selected tab into its revealed panel works as expected.
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(panels[1]);
});

test('beforematch ignores disabled, orphaned, and detached panels and isolates nested tabs', async () => {
  const outerA = nextId('outer-a');
  const outerB = nextId('outer-b');
  const outerDis = nextId('outer-dis');
  const innerA = nextId('inner-a');
  const innerB = nextId('inner-b');
  const orphanTarget = nextId('orphan-ref');

  const host = mount<NguiTabsElement>(
    `<ngui-tabs>
      <div role="tablist" aria-label="Outer tabs">
        <button type="button" role="tab" id="${outerA}">Outer A</button>
        <button type="button" role="tab" id="${outerB}">Outer B</button>
        <button type="button" role="tab" id="${outerDis}" disabled>Outer disabled</button>
      </div>
      <div role="tabpanel" aria-labelledby="${outerA}"><p>Outer panel A</p></div>
      <div role="tabpanel" aria-labelledby="${outerB}">
        <ngui-tabs data-inner>
          <div role="tablist" aria-label="Inner tabs">
            <button type="button" role="tab" id="${innerA}">Inner A</button>
            <button type="button" role="tab" id="${innerB}">Inner B</button>
          </div>
          <div role="tabpanel" aria-labelledby="${innerA}"><p>Inner panel A</p></div>
          <div role="tabpanel" aria-labelledby="${innerB}"><p>Inner panel B needle</p></div>
        </ngui-tabs>
      </div>
      <div role="tabpanel" aria-labelledby="${outerDis}"><p>Disabled panel</p></div>
      <div role="tabpanel" aria-labelledby="${orphanTarget}" data-orphan><p>Orphan panel</p></div>
    </ngui-tabs>`,
  );

  const outerPanelB = host.querySelector<HTMLElement>(`[role="tabpanel"][aria-labelledby="${outerB}"]`)!;
  const outerDisabledPanel = host.querySelector<HTMLElement>(`[role="tabpanel"][aria-labelledby="${outerDis}"]`)!;
  const orphanPanel = host.querySelector<HTMLElement>('[data-orphan]')!;
  const innerHost = host.querySelector<NguiTabsElement>('[data-inner]')!;
  const innerPanelB = innerHost.querySelector<HTMLElement>(`[role="tabpanel"][aria-labelledby="${innerB}"]`)!;

  expect(host.selectedId).toBe(outerA);
  expect(innerHost.selectedId).toBe(innerA);

  // Disabled and orphaned panels are ignored.
  outerDisabledPanel.dispatchEvent(new Event('beforematch', { bubbles: true }));
  orphanPanel.dispatchEvent(new Event('beforematch', { bubbles: true }));
  expect(host.selectedId).toBe(outerA);
  expect(outerDisabledPanel.getAttribute('hidden')).toBe('');
  expect(orphanPanel.getAttribute('hidden')).toBe('');

  // Inner beforematch updates only the inner host, not the outer host.
  innerPanelB.dispatchEvent(new Event('beforematch', { bubbles: true }));
  expect(innerHost.selectedId).toBe(innerB);
  expect(innerPanelB.hasAttribute('hidden')).toBe(false);
  expect(host.selectedId).toBe(outerA);
  expect(outerPanelB.getAttribute('hidden')).toBe('until-found');

  // Outer beforematch updates outer selection without disturbing inner selection.
  outerPanelB.dispatchEvent(new Event('beforematch', { bubbles: true }));
  expect(host.selectedId).toBe(outerB);
  expect(outerPanelB.hasAttribute('hidden')).toBe(false);
  expect(innerHost.selectedId).toBe(innerB);

  // Detached host ignores beforematch.
  const outerPanelA = host.querySelector<HTMLElement>(`[role="tabpanel"][aria-labelledby="${outerA}"]`)!;
  host.remove();
  outerPanelA.dispatchEvent(new Event('beforematch', { bubbles: true }));
  expect(host.selectedId).toBe(outerB);
});
