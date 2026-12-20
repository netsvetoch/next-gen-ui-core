import { expect, userEvent, within } from 'storybook/test';

import { defineAll } from '../index.js';

defineAll();

let instanceCounter = 0;

/**
 * Generates unique per-instance IDs so multiple stories rendered together in
 * Storybook Docs never collide on `id` or `label[for]`.
 * @param {string} prefix
 */
function nextId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

const checkboxGroupDemoCss = `
  .checkbox-group-demo {
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .checkbox-group-demo fieldset {
    margin: 0;
    padding: 0.75rem 1rem 1rem;
    border: 1px solid #94a3b8;
    border-radius: 6px;
  }
  .checkbox-group-demo legend {
    padding-inline: 0.25rem;
    color: #0f172a;
    font-weight: 700;
  }
  .checkbox-group-demo__members {
    display: grid;
    gap: 0.65rem;
    margin-block-start: 0.75rem;
    padding-inline-start: 1.5rem;
  }
  .checkbox-group-demo__members > fieldset {
    margin-block-start: 0.25rem;
    border-color: #cbd5e1;
  }
  .checkbox-group-demo-field {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: #0f172a;
    font-family: system-ui, sans-serif;
    cursor: pointer;
  }
  .checkbox-group-demo ngui-checkbox {
    position: relative;
    display: inline-grid;
    place-items: center;
    flex: none;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    vertical-align: middle;
  }
  .checkbox-group-demo ngui-checkbox > input {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    border: 2px solid #475569;
    border-radius: 4px;
    background: #ffffff;
    cursor: pointer;
  }
  .checkbox-group-demo ngui-checkbox > input:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .checkbox-group-demo ngui-checkbox:state(checked) > input {
    border-color: #0f766e;
    background: #0f766e;
  }
  .checkbox-group-demo ngui-checkbox:state(indeterminate) > input {
    border-color: #0f766e;
    background: #ffffff;
  }
  .checkbox-group-demo ngui-checkbox > .checkbox-indicator {
    position: relative;
    z-index: 1;
    inline-size: 0.65rem;
    block-size: 0.65rem;
    pointer-events: none;
    opacity: 0;
  }
  .checkbox-group-demo ngui-checkbox:state(checked) > .checkbox-indicator {
    inline-size: 0.35rem;
    block-size: 0.7rem;
    border: solid #ffffff;
    border-width: 0 2px 2px 0;
    opacity: 1;
    transform: translateY(-0.08rem) rotate(45deg);
  }
  .checkbox-group-demo ngui-checkbox:state(indeterminate) > .checkbox-indicator {
    inline-size: 0.7rem;
    block-size: 0.16rem;
    border: 0;
    border-radius: 999px;
    background: #0f766e;
    opacity: 1;
    transform: none;
  }
`;

function createDemoStyle() {
  const style = document.createElement('style');
  style.textContent = checkboxGroupDemoCss;
  return style;
}

/**
 * @param {{
 *   id: string,
 *   label: string,
 *   value?: string,
 *   checked?: boolean,
 *   parent?: boolean,
 * }} options
 */
function createField({ id, label, value, checked = false, parent = false }) {
  const field = document.createElement('div');
  field.className = 'checkbox-group-demo-field';

  const host = document.createElement('ngui-checkbox');
  if (parent) host.setAttribute('parent', '');

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = id;
  if (value !== undefined) input.value = value;
  input.checked = checked;

  const indicator = document.createElement('span');
  indicator.className = 'checkbox-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  host.append(input, indicator);

  const labelElement = document.createElement('label');
  labelElement.htmlFor = id;
  labelElement.textContent = label;

  field.append(host, labelElement);
  return { field, host, input, label: labelElement };
}

/**
 * @param {{
 *   dataGroup: string,
 *   legendText: string,
 *   parent: ReturnType<typeof createField>,
 *   members: Element[],
 * }} options
 */
function createGroup({ dataGroup, legendText, parent, members }) {
  const fieldset = document.createElement('fieldset');
  fieldset.dataset.group = dataGroup;

  const legend = document.createElement('legend');
  legend.textContent = legendText;

  const group = document.createElement('ngui-checkbox-group');
  group.dataset.group = dataGroup;

  const memberStack = document.createElement('div');
  memberStack.className = 'checkbox-group-demo__members';
  memberStack.append(...members);

  group.append(parent.field, memberStack);
  fieldset.append(legend, group);
  return { fieldset, group };
}

function renderCheckboxGroupDemo() {
  const wrapper = document.createElement('div');
  wrapper.className = 'checkbox-group-demo';
  wrapper.append(createDemoStyle());

  const outerParent = createField({
    id: nextId('checkbox-group-outer-parent'),
    label: 'Select all notifications',
    parent: true,
  });
  const email = createField({
    id: nextId('checkbox-group-email'),
    label: 'Email',
    value: 'email',
    checked: true,
  });
  const sms = createField({
    id: nextId('checkbox-group-sms'),
    label: 'SMS',
    value: 'sms',
  });

  const nestedParent = createField({
    id: nextId('checkbox-group-nested-parent'),
    label: 'Select all project updates',
    parent: true,
  });
  const comments = createField({
    id: nextId('checkbox-group-comments'),
    label: 'Comments',
    value: 'comments',
    checked: true,
  });
  const mentions = createField({
    id: nextId('checkbox-group-mentions'),
    label: 'Mentions',
    value: 'mentions',
    checked: true,
  });

  const nested = createGroup({
    dataGroup: 'nested',
    legendText: 'Project updates',
    parent: nestedParent,
    members: [comments.field, mentions.field],
  });

  const outer = createGroup({
    dataGroup: 'outer',
    legendText: 'Notification preferences',
    parent: outerParent,
    members: [email.field, sms.field, nested.fieldset],
  });

  wrapper.append(outer.fieldset);
  return wrapper;
}

export default {
  title: 'Primitives/Checkbox Group',
  tags: ['autodocs'],
  render: renderCheckboxGroupDemo,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element that coordinates descendant `<ngui-checkbox>` elements as one live, scriptable value. It supports an optional `parent` checkbox, nested groups, and group-level disabling while each checkbox stays a native input. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Wrap the checkboxes belonging to one value in `<ngui-checkbox-group>`. Give the group an accessible name with a surrounding `<fieldset>` and `<legend>`, or with `role="group"` and `aria-label` / `aria-labelledby`.',
          '- Add the boolean `parent` attribute to one `<ngui-checkbox>` in the group to make it a parent checkbox. It is checked when all enabled, non-read-only members are checked, unchecked when none are, and mixed otherwise; activating it toggles every such member and leaves disabled and read-only members unchanged.',
          '- Nest another `<ngui-checkbox-group>` for a separate value and parent checkbox. Each group ignores checkboxes that belong to a nested group.',
          '- Set `value` from script to an array of member input values to check exactly those members without dispatching events. Read `value` to get the checked member values in document order.',
          '- A member input without a `value` attribute reports the native default `on`. Values are not deduplicated, and setting `value` checks every member that shares a listed value, so give members distinct `value` attributes when individual selection matters.',
          '- The group settles its parent and members in a capture-phase `change` listener, so `change` listeners on the group or a member checkbox read the updated state. Capture-phase `change` listeners on ancestors outside the group run first and can read the state before the group updates it.',
          '- Add the boolean `disabled` attribute to the group to disable its parent and members while restoring each input’s authored disabled state when removed.',
          '- Style the parent’s mixed state through `ngui-checkbox:state(indeterminate)` and draw the indicator in author CSS (shown in this story).',
        ].join('\n'),
      },
    },
  },
};

export const NestedGroups = {
  parameters: {
    docs: {
      description: {
        story:
          'A labeled outer group with a mixed parent checkbox and a nested labeled group. The play check verifies Tab and Space keyboard behavior, the outer group value excluding nested members, and the parent’s screen-reader-visible mixed state through the accessibility tree mapping of the native indeterminate property.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const outerFieldset = canvas.getByRole('group', { name: 'Notification preferences' });
    const nestedFieldset = canvas.getByRole('group', { name: 'Project updates' });
    expect(outerFieldset).toBeVisible();
    expect(nestedFieldset).toBeVisible();

    const outerGroup = canvasElement.querySelector('ngui-checkbox-group[data-group="outer"]');
    const nestedGroup = canvasElement.querySelector('ngui-checkbox-group[data-group="nested"]');
    if (!outerGroup || !nestedGroup) {
      throw new Error('The checkbox group demo is missing a group.');
    }

    const outerParent = /** @type {HTMLInputElement} */ (
      canvas.getByRole('checkbox', { name: 'Select all notifications' })
    );
    const email = /** @type {HTMLInputElement} */ (
      canvas.getByRole('checkbox', { name: 'Email' })
    );
    const sms = /** @type {HTMLInputElement} */ (canvas.getByRole('checkbox', { name: 'SMS' }));
    const nestedParent = /** @type {HTMLInputElement} */ (
      canvas.getByRole('checkbox', { name: 'Select all project updates' })
    );
    const comments = /** @type {HTMLInputElement} */ (
      canvas.getByRole('checkbox', { name: 'Comments' })
    );
    const mentions = /** @type {HTMLInputElement} */ (
      canvas.getByRole('checkbox', { name: 'Mentions' })
    );
    const outerParentHost = outerParent.closest('ngui-checkbox');

    expect(outerParent).toHaveAccessibleName('Select all notifications');
    expect(outerParent).toBePartiallyChecked();
    expect(outerParent).not.toBeChecked();
    expect(outerParent.indeterminate).toBe(true);
    expect(outerParentHost?.matches(':state(indeterminate)')).toBe(true);
    expect(outerParentHost?.matches(':state(checked)')).toBe(false);

    expect(email).toBeChecked();
    expect(sms).not.toBeChecked();
    expect(nestedParent).toBeChecked();
    expect(comments).toBeChecked();
    expect(mentions).toBeChecked();
    expect(outerGroup).toHaveProperty('value', ['email']);
    expect(nestedGroup).toHaveProperty('value', ['comments', 'mentions']);

    outerParent.focus();
    expect(outerParent).toHaveFocus();

    await userEvent.tab();
    expect(email).toHaveFocus();

    await userEvent.keyboard(' ');
    expect(email).not.toBeChecked();
    expect(sms).not.toBeChecked();
    expect(outerParent).not.toBePartiallyChecked();
    expect(outerParent).not.toBeChecked();

    await userEvent.keyboard(' ');
    expect(email).toBeChecked();
    expect(outerParent).toBePartiallyChecked();
    expect(outerParent).toHaveAccessibleName('Select all notifications');
    expect(outerParentHost?.matches(':state(indeterminate)')).toBe(true);

    await userEvent.tab();
    expect(sms).toHaveFocus();
    await userEvent.tab();
    expect(nestedParent).toHaveFocus();

    await userEvent.keyboard(' ');
    expect(nestedParent).not.toBeChecked();
    expect(comments).not.toBeChecked();
    expect(mentions).not.toBeChecked();
    // The nested group isolated its changes from the outer parent and value.
    expect(outerParent).toBePartiallyChecked();
    expect(outerParentHost?.matches(':state(indeterminate)')).toBe(true);
    expect(outerGroup).toHaveProperty('value', ['email']);
    expect(nestedGroup).toHaveProperty('value', []);

    await userEvent.tab();
    expect(comments).toHaveFocus();
    await userEvent.tab();
    expect(mentions).toHaveFocus();

    await userEvent.keyboard(' ');
    expect(mentions).toBeChecked();
    expect(nestedParent).toBePartiallyChecked();
    expect(nestedParent.indeterminate).toBe(true);
    expect(nestedGroup).toHaveProperty('value', ['mentions']);
    expect(outerGroup).toHaveProperty('value', ['email']);
  },
};
