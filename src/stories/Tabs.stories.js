import { expect, userEvent, waitFor, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

let instanceCounter = 0;

/**
 * Generates unique per-instance IDs so multiple stories rendered together in
 * Storybook Docs never collide on `id` or `aria-labelledby`.
 * @param {string} prefix
 */
function nextId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

/**
 * Creates a `<ngui-tabs>` element with labeled direct panels.
 * @param {{
 *   tablistLabel?: string,
 *   items?: Array<{
 *     label: string,
 *     body: string,
 *     selected?: boolean,
 *     disabled?: boolean,
 *     actionLabel?: string,
 *     wrapBody?: boolean,
 *     searchTokenId?: string,
 *   }>,
 * }} options
 */
function createTabsElement({
  tablistLabel = 'Documentation sections',
  items = [
    {
      label: 'Overview',
      body: 'Summary of the package and explicit registration with defineAll().',
      selected: true,
    },
    {
      label: 'Billing',
      body: 'Searchable hidden content: quasar-invoice-404 covers annual invoicing and receipts.',
    },
    {
      label: 'Exports',
      body: 'Searchable hidden content: cobalt-export-819 covers CSV and JSON downloads.',
      actionLabel: 'Download sample',
    },
    {
      label: 'Legacy',
      body: 'This panel belongs to a disabled tab and uses plain hidden.',
      disabled: true,
    },
  ],
} = {}) {
  const host = document.createElement('ngui-tabs');
  const tablist = document.createElement('div');
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', tablistLabel);

  /** @type {HTMLElement[]} */
  const panels = [];

  for (const item of items) {
    const tabId = nextId('ngui-tab');
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.id = tabId;
    if (item.selected) {
      tab.setAttribute('aria-selected', 'true');
    }
    if (item.disabled) {
      tab.disabled = true;
    }
    tab.textContent = item.label;
    tablist.appendChild(tab);

    const panel = document.createElement('div');
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tabId);

    const container = item.wrapBody ? document.createElement('div') : panel;
    if (item.wrapBody) {
      container.className = 'tabs-panel-body';
      panel.appendChild(container);
    }

    const paragraph = document.createElement('p');
    paragraph.textContent = item.body;
    if (item.searchTokenId) {
      paragraph.id = item.searchTokenId;
    }
    container.appendChild(paragraph);

    if (item.actionLabel) {
      const action = document.createElement('button');
      action.type = 'button';
      action.textContent = item.actionLabel;
      container.appendChild(action);
    }

    panels.push(panel);
  }

  host.append(tablist, ...panels);
  return host;
}

export default {
  title: 'Primitives/Tabs',
  tags: ['autodocs'],
  render: (args) => createTabsElement({ tablistLabel: args.tablistLabel }),
  argTypes: {
    tablistLabel: { control: 'text' },
  },
  args: {
    tablistLabel: 'Documentation sections',
  },
  parameters: {
    docs: {
      description: {
        component: [
          'Headless autonomous custom element coordinating single selection, `aria-selected`, native `focusgroup` keyboard navigation, `hidden="until-found"` search reveal, and `beforematch` synchronization across a direct `[role="tablist"]` and direct `[role="tabpanel"]` children.',
          '',
          '**Markup contract:**',
          '- **Tablist:** Provide a direct element with `role="tablist"` and an accessible name (`aria-label` or `aria-labelledby`). `<ngui-tabs>` applies `focusgroup="tablist nomemory wrap"` unless authored explicitly.',
          '- **Tabs:** Put `button[type="button"][role="tab"][id]` controls with unique IDs directly inside the tablist.',
          '- **Panels:** Use direct, block-level `[role="tabpanel"][aria-labelledby="<tab-id>"]` children such as `<div role="tabpanel" aria-labelledby="<tab-id>">`. Inline panels such as unstyled `<span>` elements are unsupported: `hidden="until-found"` can leave their content visible and keyboard-focusable.',
          '- **Selection & state:** Read-only `selectedId` returns the active tab ID or `null`. The selected tab receives `aria-selected="true"` and `focusgroupstart`.',
          '- **Search reveal:** Inactive enabled panels receive `hidden="until-found"` so browser Find in Page and URL fragments can reveal them and fire `beforematch`. Disabled or unpaired panels receive plain `hidden`.',
          '- **Panel focus:** Visible panels without focusable descendants receive `tabindex="0"`; panels containing focusable controls do not.',
          '',
          '**Author styling note:** Put padding, borders, margins, and backgrounds on an inner wrapper inside each `[role="tabpanel"]` rather than on the panel element itself. Keep the panels block-level: `display: inline` and `display: contents` prevent `hidden="until-found"` from hiding the panel content. `display: none` and `visibility: hidden` prevent Find in Page from revealing it. Do not rely on color alone to indicate `[aria-selected="true"]`.',
        ].join('\n'),
      },
    },
  },
};

export const Unstyled = {
  parameters: {
    docs: {
      description: {
        story:
          'Works with no library stylesheet. Includes a text-only active panel (`tabindex="0"`), two inactive enabled panels with `hidden="until-found"`, and a disabled tab whose panel uses plain `hidden`.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const host = canvasElement.querySelector('ngui-tabs');
    const overviewTab = canvas.getByRole('tab', { name: 'Overview' });
    const billingTab = canvas.getByRole('tab', { name: 'Billing' });
    const exportsTab = canvas.getByRole('tab', { name: 'Exports' });
    const legacyTab = canvas.getByRole('tab', { name: 'Legacy' });

    const overviewPanel = host?.querySelector(`[role="tabpanel"][aria-labelledby="${overviewTab.id}"]`);
    const billingPanel = host?.querySelector(`[role="tabpanel"][aria-labelledby="${billingTab.id}"]`);
    const exportsPanel = host?.querySelector(`[role="tabpanel"][aria-labelledby="${exportsTab.id}"]`);
    const legacyPanel = host?.querySelector(`[role="tabpanel"][aria-labelledby="${legacyTab.id}"]`);

    expect(host?.selectedId).toBe(overviewTab.id);
    expect(overviewTab).toHaveAttribute('aria-selected', 'true');
    expect(overviewTab).toHaveAttribute('focusgroupstart');
    expect(overviewPanel).toHaveAttribute('tabindex', '0');
    expect(billingPanel).toHaveAttribute('hidden', 'until-found');
    expect(exportsPanel).toHaveAttribute('hidden', 'until-found');
    expect(legacyPanel).toHaveAttribute('hidden', '');

    await userEvent.click(exportsTab);
    expect(host?.selectedId).toBe(exportsTab.id);
    expect(exportsTab).toHaveAttribute('aria-selected', 'true');
    expect(exportsTab).toHaveAttribute('focusgroupstart');
    expect(exportsPanel).not.toHaveAttribute('hidden');
    expect(exportsPanel).not.toHaveAttribute('tabindex');
    expect(overviewPanel).toHaveAttribute('hidden', 'until-found');

    await userEvent.click(overviewTab);
    expect(host?.selectedId).toBe(overviewTab.id);
  },
};

export const SearchableHiddenContent = {
  render: () => {
    const wrapper = document.createElement('div');
    const note = document.createElement('p');
    note.textContent =
      'Use browser Find in Page (Ctrl+F / Cmd+F) to search for "quasar-invoice-404" or "cobalt-export-819". The matching panel reveals automatically, the previous panel hides, and pressing Tab from "Before tabs" enters the newly selected tab.';

    const leadIn = document.createElement('button');
    leadIn.type = 'button';
    leadIn.textContent = 'Before tabs';

    const host = createTabsElement({
      tablistLabel: 'Searchable workspace sections',
      items: [
        {
          label: 'Summary',
          body: 'Initial visible panel with no focusable controls.',
          selected: true,
        },
        {
          label: 'Invoices',
          body: 'Hidden searchable phrase: quasar-invoice-404 — annual billing records and receipts.',
          searchTokenId: nextId('search-invoices'),
        },
        {
          label: 'Data exports',
          body: 'Hidden searchable phrase: cobalt-export-819 — downloadable CSV and JSON archives.',
          actionLabel: 'Export archive',
          searchTokenId: nextId('search-exports'),
        },
        {
          label: 'Deprecated',
          body: 'Unavailable phrase: onyx-disabled-999 — excluded from search with plain hidden.',
          disabled: true,
        },
      ],
    });

    const status = document.createElement('output');
    const updateStatus = () => {
      const selected = host.selectedId
        ? host.querySelector(`#${CSS.escape(host.selectedId)}`)?.textContent ?? host.selectedId
        : 'none';
      status.textContent = `Selected tab: ${selected}`;
    };
    updateStatus();

    const deferredUpdate = () => queueMicrotask(updateStatus);
    host.addEventListener('click', deferredUpdate);
    host.addEventListener('focusin', deferredUpdate);
    host.addEventListener('beforematch', deferredUpdate);

    wrapper.append(note, leadIn, ' ', status, host);
    return wrapper;
  },
  parameters: {
    docs: {
      description: {
        story:
          'Labeled panels with unique searchable phrases in inactive `hidden="until-found"` panels. Try a real Find in Page (`Ctrl+F` / `Cmd+F`) for `quasar-invoice-404` or `cobalt-export-819`, then press `Tab` from **Before tabs** to verify keyboard entry targets the revealed tab.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const leadIn = canvas.getByRole('button', { name: 'Before tabs' });
    const host = canvasElement.querySelector('ngui-tabs');
    const summaryTab = canvas.getByRole('tab', { name: 'Summary' });
    const invoicesTab = canvas.getByRole('tab', { name: 'Invoices' });
    const deprecatedTab = canvas.getByRole('tab', { name: 'Deprecated' });

    const summaryPanel = host?.querySelector(`[role="tabpanel"][aria-labelledby="${summaryTab.id}"]`);
    const invoicesPanel = host?.querySelector(`[role="tabpanel"][aria-labelledby="${invoicesTab.id}"]`);
    const deprecatedPanel = host?.querySelector(`[role="tabpanel"][aria-labelledby="${deprecatedTab.id}"]`);
    const status = canvasElement.querySelector('output');

    expect(host?.selectedId).toBe(summaryTab.id);
    expect(summaryPanel).not.toHaveAttribute('hidden');
    expect(invoicesPanel).toHaveAttribute('hidden', 'until-found');
    expect(deprecatedPanel).toHaveAttribute('hidden', '');

    // Exercise the beforematch handler and verify state + focus entry updates.
    // Real Find in Page (Ctrl+F) is verified separately in Chrome Canary.
    invoicesPanel?.dispatchEvent(new Event('beforematch', { bubbles: true }));
    await waitFor(() => {
      expect(host?.selectedId).toBe(invoicesTab.id);
      expect(status?.textContent).toBe('Selected tab: Invoices');
    });

    expect(invoicesTab).toHaveAttribute('aria-selected', 'true');
    expect(invoicesTab).toHaveAttribute('focusgroupstart');
    expect(summaryTab).toHaveAttribute('aria-selected', 'false');
    expect(summaryTab).not.toHaveAttribute('focusgroupstart');
    expect(invoicesPanel).not.toHaveAttribute('hidden');
    expect(summaryPanel).toHaveAttribute('hidden', 'until-found');
    expect(leadIn).toBeVisible();
    // Storybook's synthetic userEvent.tab() walks DOM order instead of native
    // focusgroupstart; real Tab entry after beforematch is tested in Canary.
  },
};

export const AuthorStyled = {
  render: () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'tabs-author-demo';

    // Consumer-owned CSS: underline via pseudo-element border (never color alone),
    // :focus-visible ring, and padding/border/background on .tabs-panel-body so
    // hidden="until-found" panels do not leave empty boxes.
    const style = document.createElement('style');
    style.textContent = `
      .tabs-author-demo {
        font-family: system-ui, sans-serif;
        max-inline-size: 38rem;
      }
      .tabs-author-demo [role="tablist"] {
        display: flex;
        gap: 0.25rem;
        border-block-end: 1px solid #cbd5e1;
      }
      .tabs-author-demo [role="tab"] {
        position: relative;
        padding: 0.55rem 0.9rem;
        border: 0;
        background: transparent;
        color: #334155;
        font: inherit;
        cursor: pointer;
      }
      .tabs-author-demo [role="tab"][aria-selected="true"] {
        color: #0f766e;
      }
      .tabs-author-demo [role="tab"][aria-selected="true"]::after {
        content: "";
        position: absolute;
        inset: auto 0 0;
        border-block-end: 3px solid #0f766e;
      }
      .tabs-author-demo [role="tab"]:disabled {
        color: #94a3b8;
        cursor: not-allowed;
      }
      .tabs-author-demo :is([role="tab"], [role="tabpanel"], button):focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
      .tabs-author-demo .tabs-panel-body {
        margin-block-start: 0.75rem;
        padding: 1rem;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        background: #f8fafc;
        color: #0f172a;
      }
      .tabs-author-demo .tabs-panel-body p {
        margin-block: 0 0.75rem;
      }
      .tabs-author-demo .tabs-panel-body p:last-child {
        margin-block-end: 0;
      }
    `;

    const host = createTabsElement({
      tablistLabel: 'Project settings',
      items: [
        {
          label: 'General',
          body: 'Project name, description, and default branch settings.',
          selected: true,
          wrapBody: true,
        },
        {
          label: 'Webhooks',
          body: 'Searchable hidden content: amber-webhook-702 delivers signed event payloads.',
          actionLabel: 'Add endpoint',
          wrapBody: true,
        },
        {
          label: 'Tokens',
          body: 'Searchable hidden content: cedar-token-514 manages scoped API access.',
          wrapBody: true,
        },
        {
          label: 'Audit log',
          body: 'Unavailable on this plan.',
          disabled: true,
          wrapBody: true,
        },
      ],
    });

    wrapper.append(style, host);
    return wrapper;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const host = canvasElement.querySelector('ngui-tabs');
    const generalTab = canvas.getByRole('tab', { name: 'General' });
    const webhooksTab = canvas.getByRole('tab', { name: 'Webhooks' });
    const webhooksPanel = host?.querySelector(`[role="tabpanel"][aria-labelledby="${webhooksTab.id}"]`);

    expect(host?.selectedId).toBe(generalTab.id);
    expect(getComputedStyle(webhooksPanel).display).not.toBe('none');
    expect(webhooksPanel).toHaveAttribute('hidden', 'until-found');

    await userEvent.click(webhooksTab);
    expect(host?.selectedId).toBe(webhooksTab.id);
    expect(webhooksPanel).not.toHaveAttribute('hidden');
  },
};
