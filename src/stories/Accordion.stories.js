import { expect, userEvent, waitFor, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

/**
 * Creates a `<ngui-accordion>` element with direct `<details>` children and
 * plain-text `<summary>` labels (no author `name` attributes).
 * @param {{
 *   exclusive?: boolean,
 *   items?: Array<{
 *     summary: string,
 *     body: string,
 *     open?: boolean,
 *   }>,
 * }} options
 */
function createAccordionElement({
  exclusive = false,
  items = [
    {
      summary: 'Installation',
      body: 'Import defineAll() from the built ES module and call it once before rendering controls.',
      open: true,
    },
    {
      summary: 'Styling',
      body: 'Target :state(open), details[open], summary:focus-visible, and ::details-content with your own CSS.',
    },
    {
      summary: 'Keyboard behavior',
      body: 'Move between summaries with Tab and toggle each item with Enter or Space.',
    },
  ],
} = {}) {
  const host = document.createElement('ngui-accordion');
  if (exclusive) {
    host.setAttribute('exclusive', '');
  }

  for (const item of items) {
    const details = document.createElement('details');
    if (item.open) {
      details.open = true;
    }

    const summary = document.createElement('summary');
    summary.textContent = item.summary;

    const paragraph = document.createElement('p');
    paragraph.textContent = item.body;

    details.append(summary, paragraph);
    host.appendChild(details);
  }

  return host;
}

/**
 * Creates a labeled wrapper for displaying a group heading alongside its accordion.
 * @param {string} headingText
 * @param {HTMLElement} accordion
 */
function createLabeledGroup(headingText, accordion) {
  const group = document.createElement('div');
  const heading = document.createElement('h3');
  heading.textContent = headingText;
  group.append(heading, accordion);
  return group;
}

export default {
  title: 'Primitives/Accordion',
  tags: ['autodocs'],
  render: (args) => createAccordionElement({ exclusive: args.exclusive }),
  argTypes: {
    exclusive: { control: 'boolean' },
  },
  args: {
    exclusive: false,
  },
  parameters: {
    docs: {
      description: {
        component: [
          'Headless autonomous custom element enhancing direct `<details>` children into an independent (default) or mutually exclusive accordion using native disclosure grouping. No library stylesheet is required.',
          '',
          '**Modes:**',
          '- **Default (independent):** Omitting `exclusive` lets any number of direct `<details>` items stay open at once and preserves all initial `open` attributes.',
          '- **Exclusive (`exclusive`):** Adding the boolean `exclusive` attribute limits expansion to at most one direct `<details>` item per `<ngui-accordion>` host. Each host assigns a unique, isolated `name` to its direct items and releases it when `exclusive` is removed, an item leaves the host, or the host disconnects. When enabled while multiple items are open, only the first open item in document order stays open.',
          '',
          '**Markup contract:**',
          '- Place `<details>` elements as **direct children** of `<ngui-accordion>`. Nested `<details>` inside wrappers or other items are ignored.',
          '- Use plain-text `<summary>` labels. Do not place headings inside `<summary>`, since assistive technologies expose `<summary>` as a button and drop nested heading semantics.',
          '- Omit author `name` attributes on `<details>` — let `<ngui-accordion exclusive>` manage grouping names.',
          '- Observe `:state(open)` on `<ngui-accordion>`, which matches when any direct item is open after native `toggle` events settle.',
          '- Every item stays independently collapsible, so even in `exclusive` mode users can close the active item to leave the group empty.',
          '',
          '**Moving items between accordions:** Managed `name` attributes update in a mutation observer after a DOM move. If you move a closed `<details>` out of an exclusive accordion and open it synchronously, the browser can still close the previously open item in the source accordion. To open the moved item safely, wait until after the move’s mutation observer runs (for example, `destination.append(item); await Promise.resolve(); item.open = true;`).',
          '',
          '**Keyboard navigation:** Uses native document `Tab` order across summaries and toggles each summary with `Enter` or `Space`. No arrow-key interception or roving `tabindex` is added.',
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
          'Default (independent) mode with no library or author CSS. Multiple items can stay open together, each summary remains in normal keyboard order, and closing all items clears `:state(open)`.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const host = canvasElement.querySelector('ngui-accordion');
    const items = Array.from(host?.querySelectorAll(':scope > details') ?? []);
    const [first, second, third] = items;

    const firstSummary = first.querySelector(':scope > summary');
    const secondSummary = second.querySelector(':scope > summary');
    const thirdSummary = third.querySelector(':scope > summary');

    expect(host?.hasAttribute('exclusive')).toBe(false);
    expect(first.open).toBe(true);
    expect(second.open).toBe(false);
    expect(third.open).toBe(false);
    expect(first.hasAttribute('name')).toBe(false);
    expect(host?.matches(':state(open)')).toBe(true);

    // Every summary is reachable in normal Tab order. Storybook's synthetic
    // keyboard helper does not activate native <summary> elements; real
    // Enter/Space activation is verified in Chrome Canary (tests/browser/accordion.test.ts).
    firstSummary?.focus();
    expect(firstSummary).toHaveFocus();
    await userEvent.tab();
    expect(secondSummary).toHaveFocus();
    await userEvent.click(secondSummary);
    await waitFor(() => {
      expect(second.open).toBe(true);
    });
    expect(first.open).toBe(true);

    await userEvent.tab();
    expect(thirdSummary).toHaveFocus();
    await userEvent.click(thirdSummary);
    await waitFor(() => {
      expect(third.open).toBe(true);
    });
    expect(first.open).toBe(true);
    expect(second.open).toBe(true);
    expect(host?.matches(':state(open)')).toBe(true);

    // All items can be closed, clearing :state(open).
    for (const summary of [firstSummary, secondSummary, thirdSummary]) {
      await userEvent.click(summary);
    }
    await waitFor(() => {
      expect(items.every((item) => !item.open)).toBe(true);
      expect(host?.matches(':state(open)')).toBe(false);
    });
    expect(canvas.getByText('Installation')).toBeVisible();
  },
};

export const Exclusive = {
  args: {
    exclusive: true,
  },
  parameters: {
    docs: {
      description: {
        story:
          'Exclusive mode (`exclusive` attribute) with no author CSS. Opening another item closes its open sibling via a unique per-instance native `name`, and clicking the open summary collapses it so no item remains open.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector('ngui-accordion');
    const items = Array.from(host?.querySelectorAll(':scope > details') ?? []);
    const [first, second, third] = items;

    const firstSummary = first.querySelector(':scope > summary');
    const secondSummary = second.querySelector(':scope > summary');
    const thirdSummary = third.querySelector(':scope > summary');

    expect(host?.hasAttribute('exclusive')).toBe(true);
    expect(first.open).toBe(true);
    expect(second.open).toBe(false);
    expect(third.open).toBe(false);

    const groupName = first.getAttribute('name');
    expect(groupName).toBeTruthy();
    expect(second.getAttribute('name')).toBe(groupName);
    expect(third.getAttribute('name')).toBe(groupName);
    expect(host?.matches(':state(open)')).toBe(true);

    // Move through every summary via Tab. Storybook's synthetic keyboard
    // helper does not activate native <summary> elements; real Enter/Space
    // activation is verified in Chrome Canary (tests/browser/accordion.test.ts).
    firstSummary?.focus();
    expect(firstSummary).toHaveFocus();
    await userEvent.tab();
    expect(secondSummary).toHaveFocus();
    await userEvent.click(secondSummary);
    await waitFor(() => {
      expect(second.open).toBe(true);
      expect(first.open).toBe(false);
    });

    await userEvent.tab();
    expect(thirdSummary).toHaveFocus();
    await userEvent.click(thirdSummary);
    await waitFor(() => {
      expect(third.open).toBe(true);
      expect(second.open).toBe(false);
    });

    // Collapse the final open item to leave the group empty.
    await userEvent.click(thirdSummary);
    await waitFor(() => {
      expect(items.every((item) => !item.open)).toBe(true);
      expect(host?.matches(':state(open)')).toBe(false);
    });
  },
};

export const AdjacentModes = {
  render: () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'accordion-adjacent-demo';

    const style = document.createElement('style');
    style.textContent = `
      .accordion-adjacent-demo {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
        gap: 1.5rem;
        font-family: system-ui, sans-serif;
      }
      .accordion-adjacent-demo h3 {
        margin-block: 0 0.5rem;
        font-size: 1rem;
      }
    `;

    const defaultHost = createAccordionElement({
      exclusive: false,
      items: [
        {
          summary: 'Default: First item',
          body: 'Stays open alongside other items in default mode.',
          open: true,
        },
        {
          summary: 'Default: Second item',
          body: 'Opening this leaves both the first item and the exclusive group unchanged.',
        },
        {
          summary: 'Default: Third item',
          body: 'Every item can be closed independently.',
        },
      ],
    });
    defaultHost.setAttribute('data-group', 'default');

    const exclusiveHost = createAccordionElement({
      exclusive: true,
      items: [
        {
          summary: 'Exclusive: First item',
          body: 'Closes automatically when another item in this group opens.',
          open: true,
        },
        {
          summary: 'Exclusive: Second item',
          body: 'Opening this closes the first item here while leaving the default group unchanged.',
        },
        {
          summary: 'Exclusive: Third item',
          body: 'Activating this summary again collapses it to leave the group empty.',
        },
      ],
    });
    exclusiveHost.setAttribute('data-group', 'exclusive');

    wrapper.append(
      style,
      createLabeledGroup('Default mode (independent)', defaultHost),
      createLabeledGroup('Exclusive mode (one open)', exclusiveHost),
    );
    return wrapper;
  },
  parameters: {
    docs: {
      description: {
        story:
          'Places a default (independent) `<ngui-accordion>` beside an `exclusive` `<ngui-accordion>`. Each summary remains keyboard accessible, changing either group leaves the other unchanged, and all items in both groups can close.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const defaultHost = canvasElement.querySelector('ngui-accordion[data-group="default"]');
    const exclusiveHost = canvasElement.querySelector('ngui-accordion[data-group="exclusive"]');
    const defaultItems = Array.from(defaultHost?.querySelectorAll(':scope > details') ?? []);
    const exclusiveItems = Array.from(exclusiveHost?.querySelectorAll(':scope > details') ?? []);

    const [d1, d2, d3] = defaultItems;
    const [e1, e2, e3] = exclusiveItems;

    expect(d1.open).toBe(true);
    expect(e1.open).toBe(true);

    // Tab traverses every summary across both groups in document order.
    const d1Summary = d1.querySelector(':scope > summary');
    const d2Summary = d2.querySelector(':scope > summary');
    const d3Summary = d3.querySelector(':scope > summary');
    const e1Summary = e1.querySelector(':scope > summary');
    const e2Summary = e2.querySelector(':scope > summary');
    const e3Summary = e3.querySelector(':scope > summary');

    d1Summary?.focus();
    expect(d1Summary).toHaveFocus();
    await userEvent.tab();
    expect(d2Summary).toHaveFocus();
    await userEvent.click(d2Summary);
    await waitFor(() => {
      expect(d2.open).toBe(true);
    });
    // Default group keeps both open; exclusive group is unchanged.
    expect(d1.open).toBe(true);
    expect(e1.open).toBe(true);
    expect(e2.open).toBe(false);

    await userEvent.tab();
    expect(d3Summary).toHaveFocus();
    await userEvent.tab();
    expect(e1Summary).toHaveFocus();
    await userEvent.tab();
    expect(e2Summary).toHaveFocus();
    await userEvent.click(e2Summary);
    await waitFor(() => {
      expect(e2.open).toBe(true);
      expect(e1.open).toBe(false);
    });
    // Exclusive change leaves the default group unchanged.
    expect(d1.open).toBe(true);
    expect(d2.open).toBe(true);
    expect(d3.open).toBe(false);

    await userEvent.tab();
    expect(e3Summary).toHaveFocus();

    // All items in both groups can close.
    await userEvent.click(d1Summary);
    await userEvent.click(d2Summary);
    await userEvent.click(e2Summary);

    await waitFor(() => {
      expect(defaultItems.every((item) => !item.open)).toBe(true);
      expect(exclusiveItems.every((item) => !item.open)).toBe(true);
      expect(defaultHost?.matches(':state(open)')).toBe(false);
      expect(exclusiveHost?.matches(':state(open)')).toBe(false);
    });
  },
};

export const AdjacentExclusiveGroups = {
  render: () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'accordion-exclusive-pair';

    const style = document.createElement('style');
    style.textContent = `
      .accordion-exclusive-pair {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
        gap: 1.5rem;
        font-family: system-ui, sans-serif;
      }
      .accordion-exclusive-pair h3 {
        margin-block: 0 0.5rem;
        font-size: 1rem;
      }
    `;

    const groupA = createAccordionElement({
      exclusive: true,
      items: [
        {
          summary: 'Group A: Shipping',
          body: 'Standard and expedited delivery options.',
          open: true,
        },
        {
          summary: 'Group A: Returns',
          body: '30-day return window for unused items.',
        },
      ],
    });
    groupA.setAttribute('data-group', 'a');

    const groupB = createAccordionElement({
      exclusive: true,
      items: [
        {
          summary: 'Group B: Warranty',
          body: 'Two-year hardware coverage included.',
          open: true,
        },
        {
          summary: 'Group B: Support',
          body: 'Email and documentation links for troubleshooting.',
        },
      ],
    });
    groupB.setAttribute('data-group', 'b');

    wrapper.append(
      style,
      createLabeledGroup('Exclusive group A', groupA),
      createLabeledGroup('Exclusive group B', groupB),
    );
    return wrapper;
  },
  parameters: {
    docs: {
      description: {
        story:
          'Two adjacent `exclusive` `<ngui-accordion>` hosts generate distinct native `name` values so opening or closing items in one group never affects the other, and either group can collapse completely.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const groupA = canvasElement.querySelector('ngui-accordion[data-group="a"]');
    const groupB = canvasElement.querySelector('ngui-accordion[data-group="b"]');
    const [a1, a2] = Array.from(groupA?.querySelectorAll(':scope > details') ?? []);
    const [b1, b2] = Array.from(groupB?.querySelectorAll(':scope > details') ?? []);

    const nameA = a1.getAttribute('name');
    const nameB = b1.getAttribute('name');
    expect(nameA).toBeTruthy();
    expect(nameB).toBeTruthy();
    expect(nameA).not.toBe(nameB);

    const a2Summary = a2.querySelector(':scope > summary');
    const b1Summary = b1.querySelector(':scope > summary');
    const b2Summary = b2.querySelector(':scope > summary');

    // Open A2: closes A1, leaves Group B unchanged.
    a2Summary?.focus();
    expect(a2Summary).toHaveFocus();
    await userEvent.click(a2Summary);
    await waitFor(() => {
      expect(a2.open).toBe(true);
      expect(a1.open).toBe(false);
    });
    expect(b1.open).toBe(true);
    expect(b2.open).toBe(false);

    // Collapse A2 to leave Group A empty while Group B remains open.
    await userEvent.click(a2Summary);
    await waitFor(() => {
      expect(a2.open).toBe(false);
      expect(groupA?.matches(':state(open)')).toBe(false);
    });
    expect(b1.open).toBe(true);
    expect(groupB?.matches(':state(open)')).toBe(true);

    // Tab reaches Group B summaries and allows collapsing Group B too.
    await userEvent.tab();
    expect(b1Summary).toHaveFocus();
    await userEvent.click(b1Summary);
    await waitFor(() => {
      expect(b1.open).toBe(false);
      expect(b2.open).toBe(false);
      expect(groupB?.matches(':state(open)')).toBe(false);
    });
    await userEvent.tab();
    expect(b2Summary).toHaveFocus();
  },
};

export const AuthorStyled = {
  render: () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'accordion-author-demo';

    // Scoped consumer-owned styling using :state(open), details[open],
    // summary:focus-visible, an inline marker beside the label, and
    // ::details-content transition gated on prefers-reduced-motion.
    const style = document.createElement('style');
    style.textContent = `
      .accordion-author-demo {
        display: grid;
        gap: 0.75rem;
        max-inline-size: 34rem;
        font-family: system-ui, sans-serif;
      }
      .accordion-author-demo .controls {
        display: flex;
        align-items: center;
        gap: 0.75rem;
      }
      .accordion-author-demo .mode-toggle {
        border: 2px solid #334155;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        padding: 0.4rem 0.75rem;
        font: inherit;
        cursor: pointer;
      }
      .accordion-author-demo .mode-toggle[aria-pressed="true"] {
        border-color: #0f766e;
        background: #0f766e;
        color: #ffffff;
      }
      .accordion-author-demo ngui-accordion {
        display: grid;
        gap: 0.5rem;
        padding: 0.75rem;
        border: 2px solid #cbd5e1;
        border-radius: 8px;
      }
      .accordion-author-demo ngui-accordion:state(open) {
        border-color: #0f766e;
      }
      .accordion-author-demo details {
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        background: #f8fafc;
      }
      .accordion-author-demo summary {
        list-style: none;
        display: flex;
        align-items: center;
        gap: 0.5ch;
        padding: 0.65rem 0.85rem;
        font-weight: 600;
        color: #0f172a;
        cursor: pointer;
      }
      .accordion-author-demo summary::-webkit-details-marker {
        display: none;
      }
      .accordion-author-demo summary::before {
        content: "";
        inline-size: 0.55em;
        block-size: 0.55em;
        flex-shrink: 0;
        border-inline-end: 2px solid currentColor;
        border-block-end: 2px solid currentColor;
        rotate: -45deg;
      }
      .accordion-author-demo summary:dir(rtl)::before {
        rotate: 135deg;
      }
      .accordion-author-demo details[open] > summary::before {
        rotate: 45deg;
      }
      .accordion-author-demo details::details-content {
        interpolate-size: allow-keywords;
        overflow: clip;
        contain: layout;
        padding-inline: 0.85rem;
      }
      .accordion-author-demo details:not([open])::details-content {
        block-size: 0;
      }
      .accordion-author-demo details[open]::details-content {
        padding-block-end: 0.75rem;
      }
      .accordion-author-demo details p {
        margin: 0;
        color: #334155;
      }
      .accordion-author-demo :is(summary, button):focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
      @media (prefers-reduced-motion: no-preference) {
        .accordion-author-demo summary::before {
          transition: rotate 0.2s;
        }
        .accordion-author-demo details::details-content {
          transition: block-size, content-visibility, display;
          transition-duration: 0.25s;
          transition-timing-function: ease-in-out;
          transition-behavior: allow-discrete;
        }
      }
    `;

    const controls = document.createElement('div');
    controls.className = 'controls';
    const modeToggle = document.createElement('button');
    modeToggle.type = 'button';
    modeToggle.className = 'mode-toggle';
    modeToggle.setAttribute('aria-pressed', 'false');
    modeToggle.textContent = 'Exclusive mode';

    const status = document.createElement('output');

    const host = createAccordionElement({
      exclusive: false,
      items: [
        {
          summary: 'State selector',
          body: 'The outer border changes when :state(open) matches.',
          open: true,
        },
        {
          summary: 'Mode switching',
          body: 'Enabling exclusive mode keeps only the first open item in document order.',
          open: true,
        },
        {
          summary: 'Disclosure content',
          body: 'Closed content stays searchable while animating through ::details-content.',
        },
      ],
    });

    const updateStatus = () => {
      const openCount = host.querySelectorAll(':scope > details[open]').length;
      status.textContent = `Mode: ${host.exclusive ? 'exclusive' : 'default'} (${openCount} open)`;
    };

    modeToggle.addEventListener('click', () => {
      host.exclusive = !host.exclusive;
      modeToggle.setAttribute('aria-pressed', String(host.exclusive));
      updateStatus();
    });

    host.addEventListener('toggle', updateStatus, { capture: true });
    updateStatus();

    controls.append(modeToggle, status);
    wrapper.append(style, controls, host);
    return wrapper;
  },
  parameters: {
    docs: {
      description: {
        story:
          'Demonstrates consumer-owned CSS using `:state(open)`, `details[open]`, `summary:focus-visible`, a custom marker positioned directly before the label text, and `::details-content` transitions gated behind `prefers-reduced-motion: no-preference`. Toggle **Exclusive mode** with multiple items open to observe collapsing to the first open item.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const modeToggle = canvas.getByRole('button', { name: 'Exclusive mode' });
    const host = canvasElement.querySelector('ngui-accordion');
    const [first, second, third] = Array.from(host?.querySelectorAll(':scope > details') ?? []);
    const status = canvasElement.querySelector('output');

    expect(first.open).toBe(true);
    expect(second.open).toBe(true);
    expect(third.open).toBe(false);
    expect(status?.textContent).toBe('Mode: default (2 open)');

    // Enabling exclusive mode keeps only the first open item in document order.
    await userEvent.click(modeToggle);
    await waitFor(() => {
      expect(host?.exclusive).toBe(true);
      expect(first.open).toBe(true);
      expect(second.open).toBe(false);
      expect(status?.textContent).toBe('Mode: exclusive (1 open)');
    });

    // Removing exclusive mode allows multiple items to open again.
    await userEvent.click(modeToggle);
    await waitFor(() => {
      expect(host?.exclusive).toBe(false);
      expect(status?.textContent).toBe('Mode: default (1 open)');
    });
    await userEvent.click(third.querySelector(':scope > summary'));
    await waitFor(() => {
      expect(first.open).toBe(true);
      expect(third.open).toBe(true);
      expect(status?.textContent).toBe('Mode: default (2 open)');
    });
  },
};
