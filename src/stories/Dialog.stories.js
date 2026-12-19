import { expect, userEvent, waitFor, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

let instanceCounter = 0;

/**
 * Generates unique per-instance IDs so multiple stories rendered together in
 * Storybook Docs never collide on `commandfor` or `aria-labelledby`.
 * @param {string} prefix
 */
function nextId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

/**
 * @param {{
 *   openerLabel?: string,
 *   title?: string,
 *   ariaLabel?: string,
 *   fieldLabel?: string,
 *   closeLabel?: string,
 *   preventCancel?: boolean,
 * }} args
 */
function renderDialog({
  openerLabel = 'Open settings',
  title = 'Settings',
  ariaLabel = '',
  fieldLabel = 'Display name',
  closeLabel = 'Done',
  preventCancel = false,
}) {
  const dialogId = nextId('ngui-dialog');
  const titleId = nextId('ngui-dialog-title');

  const host = document.createElement('ngui-dialog');

  const opener = document.createElement('button');
  opener.type = 'button';
  opener.setAttribute('commandfor', dialogId);
  opener.setAttribute('command', 'show-modal');
  opener.textContent = openerLabel;

  const dialog = document.createElement('dialog');
  dialog.id = dialogId;

  if (title) {
    dialog.setAttribute('aria-labelledby', titleId);
    const heading = document.createElement('h2');
    heading.id = titleId;
    heading.textContent = title;
    dialog.appendChild(heading);
  } else if (ariaLabel) {
    dialog.setAttribute('aria-label', ariaLabel);
  }

  const label = document.createElement('label');
  label.textContent = `${fieldLabel} `;
  const input = document.createElement('input');
  input.type = 'text';
  input.autofocus = true;
  label.appendChild(input);

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.setAttribute('commandfor', dialogId);
  closeButton.setAttribute('command', 'close');
  closeButton.textContent = closeLabel;

  if (preventCancel) {
    const notice = document.createElement('p');
    notice.id = nextId('ngui-dialog-notice');
    notice.hidden = true;
    notice.textContent = 'Escape dismissal was prevented. Use the Close button to exit.';
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      notice.hidden = false;
      closeButton.setAttribute('aria-describedby', notice.id);
    });
    dialog.append(label, ' ', closeButton, notice);
  } else {
    dialog.append(label, ' ', closeButton);
  }

  host.append(opener, dialog);
  return host;
}

export default {
  title: 'Primitives/Dialog',
  tags: ['autodocs'],
  render: renderDialog,
  argTypes: {
    openerLabel: { control: 'text' },
    title: { control: 'text' },
    ariaLabel: { control: 'text' },
    fieldLabel: { control: 'text' },
    closeLabel: { control: 'text' },
    preventCancel: { control: 'boolean' },
  },
  args: {
    openerLabel: 'Open settings',
    title: 'Settings',
    ariaLabel: '',
    fieldLabel: 'Display name',
    closeLabel: 'Done',
    preventCancel: false,
  },
  parameters: {
    docs: {
      description: {
        component: [
          'Headless autonomous custom element wrapping a direct native `<dialog>` child. It synchronizes the read-only `open` property and `:state(open)` from native `toggle` and `close` events while leaving modal inertness, autofocus, Escape cancellation, and focus return to the browser. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- **IDs:** Give `<dialog>` a unique `id` in the document (and its title heading a unique `id` when using `aria-labelledby`).',
          '- **Accessible name:** Set `aria-labelledby` pointing at the dialog heading ID, or `aria-label` when there is no visible heading. Do not add `role="dialog"` or `aria-modal` to a native modal `<dialog>`.',
          '- **Opener control:** Use `<button type="button" commandfor="<dialog-id>" command="show-modal">` inside `<ngui-dialog>`.',
          '- **Close control:** Use `<button type="button" commandfor="<dialog-id>" command="close">` inside the `<dialog>`.',
          '- **Initial focus:** Place `autofocus` on the primary field or safe action inside the dialog.',
        ].join('\n'),
      },
    },
  },
};

export const Unstyled = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opener = canvas.getByRole('button', { name: 'Open settings' });
    const host = canvasElement.querySelector('ngui-dialog');

    opener.focus();
    await userEvent.keyboard('{Enter}');

    const dialog = await canvas.findByRole('dialog', { name: 'Settings' });
    await waitFor(() => {
      expect(host?.matches(':state(open)')).toBe(true);
    });

    const input = canvas.getByRole('textbox', { name: 'Display name' });
    expect(input).toHaveFocus();
    expect(dialog).toBeVisible();

    const closeButton = canvas.getByRole('button', { name: 'Done' });
    await userEvent.click(closeButton);

    await waitFor(() => {
      expect(host?.matches(':state(open)')).toBe(false);
    });
    expect(opener).toHaveFocus();
  },
};

export const AriaLabel = {
  args: {
    openerLabel: 'Quick note',
    title: '',
    ariaLabel: 'Quick note',
    fieldLabel: 'Note',
    closeLabel: 'Close',
  },
  parameters: {
    docs: {
      description: {
        story:
          'When a dialog has no visible heading element, provide its accessible name directly with `aria-label` on `<dialog>` while still linking the opener and close buttons via unique `id` and `commandfor`.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opener = canvas.getByRole('button', { name: 'Quick note' });

    await userEvent.click(opener);
    const dialog = await canvas.findByRole('dialog', { name: 'Quick note' });
    expect(dialog).toBeVisible();

    const closeButton = canvas.getByRole('button', { name: 'Close' });
    await userEvent.click(closeButton);
    await waitFor(() => {
      expect(dialog).not.toBeVisible();
    });
    expect(opener).toHaveFocus();
  },
};

export const AuthorStyled = {
  render: (args) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'dialog-author-demo';

    // Scoped consumer-owned styling demonstrating :state(open), dialog[open],
    // dialog:modal, dialog::backdrop, and :focus-visible without global CSS.
    const style = document.createElement('style');
    style.textContent = `
      .dialog-author-demo {
        display: inline-flex;
        align-items: center;
        gap: 0.75rem;
        font-family: system-ui, sans-serif;
      }
      .dialog-author-demo ngui-dialog > button {
        border: 2px solid #334155;
        border-radius: 6px;
        background: #ffffff;
        color: #0f172a;
        padding: 0.5rem 0.9rem;
        font: inherit;
        cursor: pointer;
      }
      .dialog-author-demo ngui-dialog:state(open) > button {
        border-color: #0f766e;
        background: #0f766e;
        color: #ffffff;
      }
      .dialog-author-demo dialog[open] {
        display: grid;
        gap: 0.75rem;
        min-width: 18rem;
        padding: 1.25rem;
        border: 2px solid #0f172a;
        border-radius: 8px;
        background: #ffffff;
        color: #0f172a;
      }
      .dialog-author-demo dialog:modal {
        overscroll-behavior: contain;
      }
      .dialog-author-demo dialog::backdrop {
        overflow: hidden;
        overscroll-behavior: contain;
        background: rgb(15 23 42 / 0.45);
      }
      .dialog-author-demo dialog h2 {
        margin: 0;
        font-size: 1.125rem;
      }
      .dialog-author-demo dialog button {
        justify-self: start;
        border: 2px solid #0f766e;
        border-radius: 6px;
        background: #0f766e;
        color: #ffffff;
        padding: 0.4rem 0.85rem;
        font: inherit;
        cursor: pointer;
      }
      .dialog-author-demo :is(button, input):focus-visible {
        outline: 3px solid #be123c;
        outline-offset: 2px;
      }
    `;

    const host = renderDialog(args);
    const dialog = host.querySelector('dialog');
    const status = document.createElement('output');
    status.textContent = 'State: closed';

    const updateStatus = () => {
      status.textContent = `State: ${dialog?.open ? 'open' : 'closed'}`;
    };
    dialog?.addEventListener('toggle', updateStatus);
    dialog?.addEventListener('close', updateStatus);

    wrapper.append(style, host, status);
    return wrapper;
  },
  args: {
    openerLabel: 'Edit profile',
    title: 'Edit profile',
    fieldLabel: 'Full name',
    closeLabel: 'Save and close',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opener = canvas.getByRole('button', { name: 'Edit profile' });
    const status = canvasElement.querySelector('output');

    expect(status?.textContent).toBe('State: closed');
    await userEvent.click(opener);

    const dialog = await canvas.findByRole('dialog', { name: 'Edit profile' });
    await waitFor(() => {
      expect(status?.textContent).toBe('State: open');
    });
    expect(dialog).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Save and close' }));
    await waitFor(() => {
      expect(status?.textContent).toBe('State: closed');
    });
    expect(opener).toHaveFocus();
  },
};

export const PreventedCancel = {
  args: {
    openerLabel: 'Unsaved changes',
    title: 'Unsaved changes',
    fieldLabel: 'Draft title',
    closeLabel: 'Close',
    preventCancel: true,
  },
  parameters: {
    docs: {
      description: {
        story:
          'Demonstrates preventing the native `cancel` event when the user presses Escape. The dialog stays modal with focus inside and the host remains open until explicitly dismissed via `command="close"`.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const opener = canvas.getByRole('button', { name: 'Unsaved changes' });
    const host = canvasElement.querySelector('ngui-dialog');

    opener.focus();
    await userEvent.keyboard('{Enter}');

    const dialog = await canvas.findByRole('dialog', { name: 'Unsaved changes' });
    await waitFor(() => {
      expect(host?.matches(':state(open)')).toBe(true);
    });

    // Storybook's synthetic keyboard helper does not trigger native browser
    // close-watchers; invoke requestClose() to exercise the real cancel event
    // path. Real Escape dismissal prevention is tested in Canary via CDP.
    dialog.requestClose();
    await waitFor(() => {
      expect(
        canvas.getByText('Escape dismissal was prevented. Use the Close button to exit.'),
      ).toBeVisible();
    });
    expect(dialog).toBeVisible();
    expect(host?.matches(':state(open)')).toBe(true);

    await userEvent.click(canvas.getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(host?.matches(':state(open)')).toBe(false);
    });
    expect(opener).toHaveFocus();
  },
};
