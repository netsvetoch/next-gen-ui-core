import { expect, userEvent, waitFor, within } from 'storybook/test';

import { defineAll } from '../index.js';
import positioningCss from '../positioning.css?raw';

defineAll();

let instanceCounter = 0;

/**
 * Generates unique per-instance IDs so multiple stories rendered together in
 * Storybook Docs never collide on `interestfor`, `commandfor`, or `id`.
 * @param {string} prefix
 */
function nextId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

/**
 * @param {{
 *   triggerLabel?: string,
 *   hintText?: string,
 * }} args
 */
function renderTooltip({
  triggerLabel = 'Save draft',
  hintText = 'Saves your current changes locally without publishing.',
}) {
  const hintId = nextId('ngui-tooltip');
  const host = document.createElement('ngui-tooltip');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.setAttribute('interestfor', hintId);
  trigger.textContent = triggerLabel;

  const surface = document.createElement('div');
  surface.id = hintId;
  surface.setAttribute('popover', 'hint');
  surface.textContent = hintText;

  host.append(trigger, surface);
  return host;
}

export default {
  title: 'Primitives/Tooltip',
  tags: ['autodocs'],
  render: renderTooltip,
  argTypes: {
    triggerLabel: { control: 'text' },
    hintText: { control: 'text' },
  },
  args: {
    triggerLabel: 'Save draft',
    hintText: 'Saves your current changes locally without publishing.',
  },
  parameters: {
    docs: {
      description: {
        component: [
          'Headless autonomous custom element synchronizing read-only `open`, `:state(open)`, `role="tooltip"`, and a deduplicated `aria-describedby` reference around a direct native `popover="hint"` surface and a named `button[type="button"]` or `a[href]` trigger using `interestfor`.',
          '',
          '**Text-only hint contract:**',
          '- Keep tooltip hints strictly supplemental **text only** — do not place links, buttons, headings, or other interactive content inside `popover="hint"`.',
          '- Give the hint surface a unique `id` and reference it from the trigger with `interestfor="<hint-id>"`.',
          '- Provide an accessible name on the trigger itself; `<ngui-tooltip>` preserves the name, keeps existing `aria-describedby` tokens intact, and merges the hint ID once before interaction.',
          '- Native interest invokers open the hint on hover or keyboard focus without moving focus, keep it hoverable, dismiss on loss of interest or `Escape`, and coexist with an open parent `popover="auto"`.',
          '',
          '**No CSS is required.** Without any stylesheet, hints stay fully operable and use default user-agent centering.',
          '',
          '**Opt-in anchor positioning (`./positioning.css`):**',
          '- Load `positioning.css` only when you want implicit anchor placement relative to the `interestfor` trigger.',
          '- Scoped with `:where(ngui-tooltip > [popover="hint" i])` (specificity `0,0,0`) so author rules override it without `!important` and unrelated native hints stay untouched.',
          '- Places hints at `position-area: block-start` and flips with `position-try-fallbacks: flip-block` near the viewport edge.',
          '- Resets UA centering (`inset: auto; margin: 0`) only inside `@supports (position-area: block-end) and (position-try-fallbacks: flip-block)`.',
          '',
          '```html',
          '<link rel="stylesheet" href="/dist/positioning.css" />',
          '```',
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
          'Text-only hint with `positioning.css` omitted. Wires `role="tooltip"` and `aria-describedby` before interaction and leaves keyboard focus on the trigger.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'Save draft' });
    const host = canvasElement.querySelector('ngui-tooltip');
    const surface = host?.querySelector('[popover="hint"]');

    expect(surface).not.toBeNull();
    expect(surface).toHaveAttribute('role', 'tooltip');
    expect(trigger).toHaveAttribute('aria-describedby', surface?.id);
    expect(host?.matches(':state(open)')).toBe(false);

    // Ensure focus stays on the trigger and the hint introduces no extra tab stop.
    await userEvent.tab();
    expect(trigger).toHaveFocus();
    expect(surface?.textContent).toBe('Saves your current changes locally without publishing.');
    expect(surface?.querySelector('a, button, input, select, textarea')).toBeNull();
  },
};

export const PreservedDescriptionAndLink = {
  render: () => {
    const wrapper = document.createElement('div');
    const helpId = nextId('ngui-tooltip-help');
    const hintId = nextId('ngui-tooltip-link-hint');

    const help = document.createElement('p');
    help.id = helpId;
    help.textContent = 'Opens the documentation section in this page.';

    const host = document.createElement('ngui-tooltip');
    const link = document.createElement('a');
    link.href = '#tooltip-docs-target';
    link.setAttribute('aria-label', 'API Reference');
    link.setAttribute('aria-describedby', helpId);
    link.setAttribute('interestfor', hintId);
    link.textContent = 'Reference';

    const surface = document.createElement('div');
    surface.id = hintId;
    surface.setAttribute('popover', 'hint');
    surface.textContent = 'Covers element registration and lifecycle callbacks.';

    const trail = document.createElement('button');
    trail.type = 'button';
    trail.textContent = 'Next control';

    host.append(link, surface);
    wrapper.append(help, host, ' ', trail);
    return wrapper;
  },
  parameters: {
    docs: {
      description: {
        story:
          'Demonstrates a text-only hint on an `a[href]` trigger that already has an `aria-label` and an `aria-describedby` reference. The existing name and description remain intact, the hint ID is appended once, and no extra tab stop is inserted.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: 'API Reference' });
    const trail = canvas.getByRole('button', { name: 'Next control' });
    const host = canvasElement.querySelector('ngui-tooltip');
    const surface = host?.querySelector('[popover="hint"]');
    const help = canvasElement.querySelector('p');

    expect(link).toHaveAttribute('aria-label', 'API Reference');
    expect(surface).toHaveAttribute('role', 'tooltip');
    expect(link.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([help?.id, surface?.id]);

    link.focus();
    expect(link).toHaveFocus();
    await userEvent.tab();
    expect(trail).toHaveFocus();
  },
};

export const AuthorStyled = {
  render: (args) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'tooltip-author-demo';

    // Scoped consumer-owned styling demonstrating :state(open), :popover-open,
    // and :focus-visible without global CSS or positioning.css.
    const style = document.createElement('style');
    style.textContent = `
      .tooltip-author-demo {
        display: inline-flex;
        align-items: center;
        gap: 0.75rem;
        font-family: system-ui, sans-serif;
      }
      .tooltip-author-demo ngui-tooltip > button {
        border: 2px solid #334155;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        padding: 0.5rem 0.9rem;
        font: inherit;
        cursor: pointer;
      }
      .tooltip-author-demo ngui-tooltip:state(open) > button {
        border-color: #0f766e;
        background: #0f766e;
        color: #ffffff;
      }
      .tooltip-author-demo [popover="hint"]:popover-open {
        max-width: 18rem;
        padding: 0.45rem 0.7rem;
        border: 1px solid #0f172a;
        border-radius: 6px;
        background: #0f172a;
        color: #f8fafc;
        font-size: 0.875rem;
      }
      .tooltip-author-demo button:focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
    `;

    const host = renderTooltip(args);
    const surface = host.querySelector('[popover="hint"]');
    const status = document.createElement('output');
    status.textContent = 'State: closed';

    surface?.addEventListener('toggle', () => {
      status.textContent = `State: ${surface.matches(':popover-open') ? 'open' : 'closed'}`;
    });

    wrapper.append(style, host, status);
    return wrapper;
  },
  args: {
    triggerLabel: 'Archive item',
    hintText: 'Moves the item out of your active list without deleting it.',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'Archive item' });
    const host = canvasElement.querySelector('ngui-tooltip');
    const surface = host?.querySelector('[popover="hint"]');
    const status = canvasElement.querySelector('output');

    expect(status?.textContent).toBe('State: closed');
    surface?.showPopover();

    await waitFor(() => {
      expect(status?.textContent).toBe('State: open');
      expect(host?.matches(':state(open)')).toBe(true);
    });

    surface?.hidePopover();
    await waitFor(() => {
      expect(status?.textContent).toBe('State: closed');
      expect(host?.matches(':state(open)')).toBe(false);
    });
    expect(trigger).toHaveAttribute('aria-describedby', surface?.id);
  },
};

export const InsidePopover = {
  render: () => {
    const popoverId = nextId('ngui-parent-popover');
    const hintId = nextId('ngui-nested-hint');

    const popoverHost = document.createElement('ngui-popover');

    const popTrigger = document.createElement('button');
    popTrigger.type = 'button';
    popTrigger.setAttribute('commandfor', popoverId);
    popTrigger.setAttribute('command', 'toggle-popover');
    popTrigger.textContent = 'Open menu';

    const popSurface = document.createElement('div');
    popSurface.id = popoverId;
    popSurface.setAttribute('popover', 'auto');

    const tooltipHost = document.createElement('ngui-tooltip');
    const tipTrigger = document.createElement('button');
    tipTrigger.type = 'button';
    tipTrigger.setAttribute('interestfor', hintId);
    tipTrigger.textContent = 'Export CSV';

    const tipSurface = document.createElement('div');
    tipSurface.id = hintId;
    tipSurface.setAttribute('popover', 'hint');
    tipSurface.textContent = 'Downloads all currently visible rows as UTF-8 CSV.';

    tooltipHost.append(tipTrigger, tipSurface);
    popSurface.append(tooltipHost);
    popoverHost.append(popTrigger, popSurface);
    return popoverHost;
  },
  parameters: {
    docs: {
      description: {
        story:
          'A text-only `popover="hint"` inside an open `popover="auto"` opens without dismissing the containing popover.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const popTrigger = canvas.getByRole('button', { name: 'Open menu' });
    const popoverHost = canvasElement.querySelector('ngui-popover');
    const popSurface = popoverHost?.querySelector('[popover="auto"]');
    const tooltipHost = popoverHost?.querySelector('ngui-tooltip');
    const tipSurface = tooltipHost?.querySelector('[popover="hint"]');

    await userEvent.click(popTrigger);
    await waitFor(() => {
      expect(popSurface?.matches(':popover-open')).toBe(true);
      expect(popoverHost?.matches(':state(open)')).toBe(true);
    });

    const tipTrigger = canvas.getByRole('button', { name: 'Export CSV' });
    tipTrigger.focus();
    tipSurface?.showPopover({ source: tipTrigger });
    await waitFor(() => {
      expect(tipSurface?.matches(':popover-open')).toBe(true);
      expect(tooltipHost?.matches(':state(open)')).toBe(true);
    });

    expect(popSurface?.matches(':popover-open')).toBe(true);
    expect(popoverHost?.matches(':state(open)')).toBe(true);
    expect(tipTrigger).toHaveFocus();
  },
};

export const OptInPositioning = {
  render: () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'tooltip-positioning-demo';

    // Load positioning.css inside this story's own DOM. `docs.story.inline: false`
    // isolates the story in an iframe inside Docs so the stylesheet never leaks
    // to Unstyled, PreservedDescriptionAndLink, or AuthorStyled.
    const optInStyle = document.createElement('style');
    optInStyle.setAttribute('data-ngui-positioning', '');
    optInStyle.textContent = positioningCss;

    const demoStyle = document.createElement('style');
    demoStyle.textContent = `
      .tooltip-positioning-demo {
        min-height: 240px;
        font-family: system-ui, sans-serif;
      }
      .tooltip-positioning-demo .top-anchor {
        position: fixed;
        top: 12px;
        left: 12px;
      }
      .tooltip-positioning-demo .bottom-anchor {
        position: fixed;
        bottom: 12px;
        left: 12px;
      }
      .tooltip-positioning-demo .unrelated-anchor {
        position: fixed;
        top: 12px;
        right: 12px;
      }
      .tooltip-positioning-demo [popover="hint"] {
        min-block-size: 56px;
        max-inline-size: 220px;
        padding: 0.5rem 0.75rem;
        border: 1px solid #0f172a;
        border-radius: 6px;
        background: #0f172a;
        color: #f8fafc;
        font-size: 0.875rem;
      }
      .tooltip-positioning-demo button {
        padding: 0.4rem 0.75rem;
        border: 2px solid #334155;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        font: inherit;
        cursor: pointer;
      }
      .tooltip-positioning-demo button:focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
      .tooltip-positioning-demo ngui-tooltip:state(open) > button {
        border-color: #0f766e;
        background: #0f766e;
        color: #ffffff;
      }
    `;

    const bottomId = nextId('tip-pos-bottom');
    const bottomHost = document.createElement('ngui-tooltip');
    bottomHost.className = 'bottom-anchor';
    const bottomTrigger = document.createElement('button');
    bottomTrigger.type = 'button';
    bottomTrigger.setAttribute('interestfor', bottomId);
    bottomTrigger.textContent = 'Bottom trigger';
    const bottomSurface = document.createElement('div');
    bottomSurface.id = bottomId;
    bottomSurface.setAttribute('popover', 'hint');
    bottomSurface.textContent = 'Opens above its implicit anchor.';
    bottomHost.append(bottomTrigger, bottomSurface);

    const topId = nextId('tip-pos-top');
    const topHost = document.createElement('ngui-tooltip');
    topHost.className = 'top-anchor';
    const topTrigger = document.createElement('button');
    topTrigger.type = 'button';
    topTrigger.setAttribute('interestfor', topId);
    topTrigger.textContent = 'Top trigger';
    const topSurface = document.createElement('div');
    topSurface.id = topId;
    topSurface.setAttribute('popover', 'hint');
    topSurface.textContent = 'Flips below near the top edge.';
    topHost.append(topTrigger, topSurface);

    const unrelatedId = nextId('tip-pos-unrelated');
    const unrelatedTrigger = document.createElement('button');
    unrelatedTrigger.type = 'button';
    unrelatedTrigger.className = 'unrelated-anchor';
    unrelatedTrigger.setAttribute('interestfor', unrelatedId);
    unrelatedTrigger.textContent = 'Unrelated hint';
    const unrelatedSurface = document.createElement('div');
    unrelatedSurface.id = unrelatedId;
    unrelatedSurface.setAttribute('popover', 'hint');
    unrelatedSurface.textContent = 'Stays centered (UA placement).';

    wrapper.append(
      optInStyle,
      demoStyle,
      bottomHost,
      topHost,
      unrelatedTrigger,
      unrelatedSurface,
    );
    return wrapper;
  },
  parameters: {
    docs: {
      story: {
        inline: false,
        iframeHeight: 280,
      },
      description: {
        story:
          'Demonstrates opting into `./positioning.css` in an isolated Docs iframe. Focus or hover **Bottom trigger** to see `block-start` placement above its implicit anchor, **Top trigger** to see `flip-block` flipping below near the top viewport edge, and **Unrelated hint** to confirm native hint popovers outside `<ngui-tooltip>` keep user-agent centering.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bottomTrigger = canvas.getByRole('button', { name: 'Bottom trigger' });
    const topTrigger = canvas.getByRole('button', { name: 'Top trigger' });
    const unrelatedTrigger = canvas.getByRole('button', { name: 'Unrelated hint' });

    const bottomHost = bottomTrigger.closest('ngui-tooltip');
    const topHost = topTrigger.closest('ngui-tooltip');
    const bottomSurface = bottomHost?.querySelector('[popover="hint"]');
    const topSurface = topHost?.querySelector('[popover="hint"]');
    const unrelatedId = unrelatedTrigger.getAttribute('interestfor');
    const unrelatedSurface = unrelatedId
      ? canvasElement.ownerDocument.getElementById(unrelatedId)
      : null;

    if (!bottomSurface || !topSurface || !unrelatedSurface) {
      throw new Error('Expected all hint surfaces in OptInPositioning story.');
    }

    // Open using the trigger as the implicit anchor source so placement runs
    // consistently in both Storybook's Chromium and Chrome Canary.
    bottomTrigger.focus();
    bottomSurface.showPopover({ source: bottomTrigger });
    await waitFor(() => {
      expect(bottomSurface.matches(':popover-open')).toBe(true);
      expect(bottomHost?.matches(':state(open)')).toBe(true);
    });
    expect(bottomTrigger).toHaveFocus();
    const bottomTriggerRect = bottomTrigger.getBoundingClientRect();
    const bottomSurfaceRect = bottomSurface.getBoundingClientRect();
    expect(bottomSurfaceRect.bottom).toBeLessThanOrEqual(bottomTriggerRect.top + 4);
    expect(bottomSurfaceRect.top).toBeGreaterThanOrEqual(-1);
    bottomSurface.hidePopover();

    // Top trigger flips below its implicit anchor near the top edge.
    topTrigger.focus();
    topSurface.showPopover({ source: topTrigger });
    await waitFor(() => {
      expect(topSurface.matches(':popover-open')).toBe(true);
      expect(topHost?.matches(':state(open)')).toBe(true);
    });
    expect(topTrigger).toHaveFocus();
    const topTriggerRect = topTrigger.getBoundingClientRect();
    const topSurfaceRect = topSurface.getBoundingClientRect();
    expect(topSurfaceRect.top).toBeGreaterThanOrEqual(topTriggerRect.bottom - 4);
    topSurface.hidePopover();

    // Unrelated native hint keeps default UA centering.
    unrelatedSurface.showPopover({ source: unrelatedTrigger });
    await waitFor(() => {
      expect(unrelatedSurface.matches(':popover-open')).toBe(true);
    });
    const unrelatedRect = unrelatedSurface.getBoundingClientRect();
    const centerX = unrelatedRect.left + unrelatedRect.width / 2;
    const centerY = unrelatedRect.top + unrelatedRect.height / 2;
    expect(Math.abs(centerX - window.innerWidth / 2)).toBeLessThanOrEqual(24);
    expect(Math.abs(centerY - window.innerHeight / 2)).toBeLessThanOrEqual(24);
  },
};
