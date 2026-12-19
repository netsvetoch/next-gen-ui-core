import { expect, userEvent, waitFor, within } from 'storybook/test';

import { defineAll } from '../index.js';
import positioningCss from '../positioning.css?raw';

defineAll();

let instanceCounter = 0;

/**
 * Generates unique per-instance IDs so multiple stories rendered together in
 * Storybook Docs never collide on `commandfor` or `id`.
 * @param {string} prefix
 */
function nextId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

/**
 * @param {{
 *   triggerLabel?: string,
 *   content?: string,
 * }} args
 */
function renderPopover({ triggerLabel = 'Actions', content = 'Popover details' }) {
  const popoverId = nextId('ngui-popover');
  const host = document.createElement('ngui-popover');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.setAttribute('commandfor', popoverId);
  trigger.setAttribute('command', 'toggle-popover');
  trigger.textContent = triggerLabel;

  const surface = document.createElement('div');
  surface.id = popoverId;
  surface.setAttribute('popover', 'auto');

  const paragraph = document.createElement('p');
  paragraph.textContent = content;

  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = 'Apply';

  surface.append(paragraph, action);
  host.append(trigger, surface);
  return host;
}

export default {
  title: 'Primitives/Popover',
  tags: ['autodocs'],
  render: renderPopover,
  argTypes: {
    triggerLabel: { control: 'text' },
    content: { control: 'text' },
  },
  args: {
    triggerLabel: 'Actions',
    content: 'Popover details',
  },
  parameters: {
    docs: {
      description: {
        component: [
          'Headless autonomous custom element synchronizing read-only `open`, `:state(open)`, and the paired trigger\'s `aria-expanded` around a direct native `popover="auto"` surface and `<button type="button" command="toggle-popover">`.',
          '',
          '**No CSS is required.** Without any stylesheet, the controls remain fully operable and the browser places the popover using default user-agent centering.',
          '',
          '**Opt-in anchor positioning (`./positioning.css`):**',
          '- Import or link `positioning.css` only when you want implicit anchor placement relative to the invoker.',
          '- Scoped with `:where(...)` (specificity `0,0,0`) to direct `<ngui-popover>` auto surfaces and `<ngui-tooltip>` hint surfaces, leaving unrelated native popovers untouched.',
          '- Uses `position-area: block-end span-inline-end` with `position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline` for popovers and `position-area: block-start` with `flip-block` for hints.',
          '- Resets UA centering (`inset: auto; margin: 0`) only inside `@supports (position-area: block-end) and (position-try-fallbacks: flip-block)` so unsupported browsers keep centered placement.',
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
          'Works with `positioning.css` omitted. The trigger toggles the native `popover="auto"` surface, keeps `aria-expanded` and `:state(open)` in sync, and leaves placement to the browser.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'Actions' });
    const host = canvasElement.querySelector('ngui-popover');
    const surface = host?.querySelector('[popover="auto"]');

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);

    await waitFor(() => {
      expect(host?.matches(':state(open)')).toBe(true);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });
    expect(surface?.matches(':popover-open')).toBe(true);

    await userEvent.click(trigger);
    await waitFor(() => {
      expect(host?.matches(':state(open)')).toBe(false);
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
  },
};

export const AuthorStyled = {
  render: (args) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'popover-author-demo';

    // Scoped consumer-owned styling demonstrating :state(open), :popover-open,
    // and :focus-visible without global CSS or positioning.css.
    const style = document.createElement('style');
    style.textContent = `
      .popover-author-demo {
        display: inline-flex;
        align-items: center;
        gap: 0.75rem;
        font-family: system-ui, sans-serif;
      }
      .popover-author-demo ngui-popover > button {
        border: 2px solid #334155;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        padding: 0.5rem 0.9rem;
        font: inherit;
        cursor: pointer;
      }
      .popover-author-demo ngui-popover:state(open) > button {
        border-color: #0f766e;
        background: #0f766e;
        color: #ffffff;
      }
      .popover-author-demo [popover]:popover-open {
        display: grid;
        gap: 0.5rem;
        padding: 1rem;
        border: 2px solid #0f172a;
        border-radius: 8px;
        background: #ffffff;
        color: #0f172a;
      }
      .popover-author-demo button:focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
    `;

    const host = renderPopover(args);
    const surface = host.querySelector('[popover="auto"]');
    const status = document.createElement('output');
    status.textContent = 'State: closed';

    surface?.addEventListener('toggle', () => {
      status.textContent = `State: ${surface.matches(':popover-open') ? 'open' : 'closed'}`;
    });

    wrapper.append(style, host, status);
    return wrapper;
  },
  args: {
    triggerLabel: 'More options',
    content: 'Author-styled surface without positioning.css.',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'More options' });
    const status = canvasElement.querySelector('output');

    expect(status?.textContent).toBe('State: closed');
    await userEvent.click(trigger);

    await waitFor(() => {
      expect(status?.textContent).toBe('State: open');
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    await userEvent.click(trigger);
    await waitFor(() => {
      expect(status?.textContent).toBe('State: closed');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
  },
};

export const OptInPositioning = {
  render: () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'popover-positioning-demo';

    // Load the library's optional positioning.css inside this story's own DOM.
    // `docs.story.inline: false` isolates the story in an iframe inside Docs so
    // the stylesheet never leaks to Unstyled or AuthorStyled.
    const optInStyle = document.createElement('style');
    optInStyle.setAttribute('data-ngui-positioning', '');
    optInStyle.textContent = positioningCss;

    const demoStyle = document.createElement('style');
    demoStyle.textContent = `
      .popover-positioning-demo {
        min-height: 240px;
        font-family: system-ui, sans-serif;
      }
      .popover-positioning-demo .top-anchor {
        position: fixed;
        top: 12px;
        left: 12px;
      }
      .popover-positioning-demo .bottom-anchor {
        position: fixed;
        bottom: 12px;
        left: 12px;
      }
      .popover-positioning-demo .unrelated-anchor {
        position: fixed;
        top: 12px;
        right: 12px;
      }
      .popover-positioning-demo [popover] {
        min-block-size: 96px;
        padding: 0.75rem 1rem;
        border: 2px solid #0f172a;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
      }
      .popover-positioning-demo button {
        padding: 0.4rem 0.75rem;
        border: 2px solid #334155;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        font: inherit;
        cursor: pointer;
      }
      .popover-positioning-demo button:focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
      .popover-positioning-demo ngui-popover:state(open) > button {
        border-color: #0f766e;
        background: #0f766e;
        color: #ffffff;
      }
    `;

    const topId = nextId('pos-top');
    const topHost = document.createElement('ngui-popover');
    topHost.className = 'top-anchor';
    const topTrigger = document.createElement('button');
    topTrigger.type = 'button';
    topTrigger.setAttribute('commandfor', topId);
    topTrigger.setAttribute('command', 'toggle-popover');
    topTrigger.textContent = 'Top trigger';
    const topSurface = document.createElement('div');
    topSurface.id = topId;
    topSurface.setAttribute('popover', 'auto');
    topSurface.textContent = 'Opens below its implicit anchor.';
    topHost.append(topTrigger, topSurface);

    const bottomId = nextId('pos-bottom');
    const bottomHost = document.createElement('ngui-popover');
    bottomHost.className = 'bottom-anchor';
    const bottomTrigger = document.createElement('button');
    bottomTrigger.type = 'button';
    bottomTrigger.setAttribute('commandfor', bottomId);
    bottomTrigger.setAttribute('command', 'toggle-popover');
    bottomTrigger.textContent = 'Bottom trigger';
    const bottomSurface = document.createElement('div');
    bottomSurface.id = bottomId;
    bottomSurface.setAttribute('popover', 'auto');
    bottomSurface.textContent = 'Flips above near the bottom edge.';
    bottomHost.append(bottomTrigger, bottomSurface);

    const unrelatedId = nextId('pos-unrelated');
    const unrelatedTrigger = document.createElement('button');
    unrelatedTrigger.type = 'button';
    unrelatedTrigger.className = 'unrelated-anchor';
    unrelatedTrigger.setAttribute('popovertarget', unrelatedId);
    unrelatedTrigger.textContent = 'Unrelated popover';
    const unrelatedSurface = document.createElement('div');
    unrelatedSurface.id = unrelatedId;
    unrelatedSurface.setAttribute('popover', 'auto');
    unrelatedSurface.textContent = 'Stays centered (UA placement).';

    wrapper.append(optInStyle, demoStyle, topHost, bottomHost, unrelatedTrigger, unrelatedSurface);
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
          'Demonstrates opting into `./positioning.css` in an isolated Docs iframe so the stylesheet does not leak to other stories. Open **Top trigger** to see placement below its implicit anchor, **Bottom trigger** to see flipping above near the viewport edge, and **Unrelated popover** to confirm native popovers outside `<ngui-popover>` retain user-agent centering.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const topTrigger = canvas.getByRole('button', { name: 'Top trigger' });
    const bottomTrigger = canvas.getByRole('button', { name: 'Bottom trigger' });
    const unrelatedTrigger = canvas.getByRole('button', { name: 'Unrelated popover' });

    const topHost = topTrigger.closest('ngui-popover');
    const bottomHost = bottomTrigger.closest('ngui-popover');
    const topSurface = topHost?.querySelector('[popover="auto"]');
    const bottomSurface = bottomHost?.querySelector('[popover="auto"]');
    const unrelatedId = unrelatedTrigger.getAttribute('popovertarget');
    const unrelatedSurface = unrelatedId ? canvasElement.ownerDocument.getElementById(unrelatedId) : null;

    if (!topSurface || !bottomSurface || !unrelatedSurface) {
      throw new Error('Expected all popover surfaces in OptInPositioning story.');
    }

    // Bottom trigger flips above its anchor near the bottom viewport edge.
    await userEvent.click(bottomTrigger);
    await waitFor(() => {
      expect(bottomSurface.matches(':popover-open')).toBe(true);
      expect(bottomHost?.matches(':state(open)')).toBe(true);
    });
    const bottomTriggerRect = bottomTrigger.getBoundingClientRect();
    const bottomSurfaceRect = bottomSurface.getBoundingClientRect();
    expect(bottomSurfaceRect.bottom).toBeLessThanOrEqual(bottomTriggerRect.top + 4);
    expect(bottomSurfaceRect.top).toBeGreaterThanOrEqual(-1);

    // Top trigger opens below its anchor.
    await userEvent.click(topTrigger);
    await waitFor(() => {
      expect(topSurface.matches(':popover-open')).toBe(true);
      expect(topHost?.matches(':state(open)')).toBe(true);
    });
    const topTriggerRect = topTrigger.getBoundingClientRect();
    const topSurfaceRect = topSurface.getBoundingClientRect();
    expect(topSurfaceRect.top).toBeGreaterThanOrEqual(topTriggerRect.bottom - 4);

    // Unrelated native popover keeps default UA centering.
    await userEvent.click(unrelatedTrigger);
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
