import { expect, userEvent, within } from 'storybook/test';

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

const radioGroupDemoCss = `
  .radio-group-demo {
    color: #0f172a;
    font-family: system-ui, sans-serif;
  }
  .radio-group-demo__fieldset {
    margin: 0;
    padding: 0.85rem 1rem 1rem;
    border: 1px solid #94a3b8;
    border-radius: 6px;
    background: #ffffff;
  }
  .radio-group-demo__legend {
    padding-inline: 0.25rem;
    color: #0f172a;
    font-weight: 700;
  }
  .radio-group-demo ngui-radio-group {
    display: grid;
    gap: 0.65rem;
    margin-block-start: 0.75rem;
  }
  .radio-group-demo__choice {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: #0f172a;
    font-family: system-ui, sans-serif;
    cursor: pointer;
  }
  .radio-group-demo__choice input {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    display: inline-grid;
    place-content: center;
    flex: none;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    margin: 0;
    border: 2px solid #475569;
    border-radius: 50%;
    background: #ffffff;
    cursor: pointer;
  }
  .radio-group-demo__choice input::after {
    content: "";
    inline-size: 0.55rem;
    block-size: 0.55rem;
    border-radius: 50%;
    background: #0f766e;
    transform: scale(0);
    transition: transform 120ms ease;
  }
  @media (prefers-reduced-motion: reduce) {
    .radio-group-demo__choice input::after {
      transition: none;
    }
  }
  .radio-group-demo__choice input:checked {
    border-color: #0f766e;
  }
  .radio-group-demo__choice input:checked::after {
    transform: scale(1);
  }
  .radio-group-demo__choice input:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .radio-group-demo ngui-radio-group:state(readonly) input {
    cursor: not-allowed;
    box-shadow: 0 0 0 2px #cbd5e1;
  }
  .radio-group-demo__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-block-start: 0.85rem;
  }
  .radio-group-demo__button {
    appearance: none;
    border: 2px solid #334155;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    padding: 0.5rem 0.9rem;
    font: inherit;
    cursor: pointer;
  }
  .radio-group-demo__button--primary {
    border-color: #0f766e;
    background: #0f766e;
    color: #ffffff;
  }
  .radio-group-demo__button:focus-visible {
    outline: 3px solid #be123c;
    outline-offset: 2px;
  }
  .radio-group-demo__status {
    margin: 0;
    color: #475569;
    font-size: 0.875rem;
  }
`;

function createDemoStyle() {
  const style = document.createElement('style');
  style.textContent = radioGroupDemoCss;
  return style;
}

/**
 * @param {{
 *   id: string,
 *   label: string,
 *   value: string,
 *   checked?: boolean,
 *   disabled?: boolean,
 *   required?: boolean,
 * }} options
 */
function createChoice({
  id,
  label,
  value,
  checked = false,
  disabled = false,
  required = false,
}) {
  const choice = document.createElement('label');
  choice.className = 'radio-group-demo__choice';

  const input = document.createElement('input');
  input.type = 'radio';
  input.id = id;
  input.value = value;
  input.checked = checked;
  if (disabled) input.disabled = true;
  if (required) input.required = true;

  const text = document.createElement('span');
  text.textContent = label;

  choice.append(input, text);
  return { choice, input, label };
}

/**
 * @param {{ label: string, choices: ReturnType<typeof createChoice>[], readonly?: boolean }} options
 */
function createGroup({ label, choices, readonly = false }) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'radio-group-demo__fieldset';

  const legend = document.createElement('legend');
  legend.className = 'radio-group-demo__legend';
  legend.id = nextId('radio-group-legend');
  legend.textContent = label;

  const group = document.createElement('ngui-radio-group');
  group.setAttribute('aria-labelledby', legend.id);
  if (readonly) group.setAttribute('readonly', '');
  group.append(...choices.map(({ choice }) => choice));

  fieldset.append(legend, group);
  return { fieldset, group, legend, inputs: choices.map(({ input }) => input) };
}

/**
 * @param {string} label
 * @param {boolean} primary
 */
function createButton(label, primary = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = primary
    ? 'radio-group-demo__button radio-group-demo__button--primary'
    : 'radio-group-demo__button';
  button.textContent = label;
  return button;
}

function renderLabeledGroup() {
  const wrapper = document.createElement('div');
  wrapper.className = 'radio-group-demo';

  const choices = [
    createChoice({
      id: nextId('radio-group-standard'),
      label: 'Standard (3–5 days)',
      value: 'standard',
    }),
    createChoice({
      id: nextId('radio-group-express'),
      label: 'Express (1–2 days)',
      value: 'express',
      checked: true,
    }),
    createChoice({
      id: nextId('radio-group-pickup'),
      label: 'Store pickup',
      value: 'pickup',
    }),
  ];
  const { fieldset, group } = createGroup({ label: 'Delivery speed', choices });

  const status = document.createElement('output');
  status.className = 'radio-group-demo__status';
  let changes = 0;
  const updateStatus = () => {
    const selected = choices.find(({ input }) => input.checked)?.label ?? 'None';
    status.textContent = `Selected: ${selected} (${changes} ${
      changes === 1 ? 'change' : 'changes'
    })`;
  };
  updateStatus();
  group.addEventListener('change', () => {
    changes += 1;
    updateStatus();
  });

  const actions = document.createElement('div');
  actions.className = 'radio-group-demo__actions';
  actions.append(createButton('Continue', true), status);

  wrapper.append(createDemoStyle(), fieldset, actions);
  return wrapper;
}

function renderRequiredInForm() {
  const form = document.createElement('form');
  form.className = 'radio-group-demo';

  const choices = [
    createChoice({
      id: nextId('radio-group-email'),
      label: 'Email',
      value: 'email',
      required: true,
    }),
    createChoice({
      id: nextId('radio-group-phone'),
      label: 'Phone',
      value: 'phone',
      required: true,
    }),
    createChoice({
      id: nextId('radio-group-sms'),
      label: 'SMS',
      value: 'sms',
      required: true,
    }),
  ];
  const { fieldset, group } = createGroup({ label: 'Preferred contact method', choices });

  const status = document.createElement('output');
  status.className = 'radio-group-demo__status';
  let submissions = 0;
  let invalidAttempted = false;

  const updateStatus = () => {
    const selected = choices.find(({ input }) => input.checked)?.label;
    if (submissions > 0 && selected) {
      status.textContent = `Submitted: ${selected} (${submissions} ${
        submissions === 1 ? 'submission' : 'submissions'
      })`;
    } else if (invalidAttempted) {
      status.textContent = 'Contact method is required.';
    } else if (selected) {
      status.textContent = `Selected: ${selected}. Ready to submit.`;
    } else {
      status.textContent = 'No method selected.';
    }
  };
  updateStatus();

  group.addEventListener('change', () => {
    invalidAttempted = false;
    updateStatus();
  });
  form.addEventListener('invalid', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === 'radio') {
      invalidAttempted = true;
      updateStatus();
    }
  }, true);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions += 1;
    invalidAttempted = false;
    updateStatus();
  });

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'radio-group-demo__button radio-group-demo__button--primary';
  submit.textContent = 'Submit request';

  const actions = document.createElement('div');
  actions.className = 'radio-group-demo__actions';
  actions.append(submit, status);

  form.append(createDemoStyle(), fieldset, actions);
  return form;
}

function renderReadOnlyGroup() {
  const wrapper = document.createElement('div');
  wrapper.className = 'radio-group-demo';

  const choices = [
    createChoice({
      id: nextId('radio-group-starter'),
      label: 'Starter',
      value: 'starter',
    }),
    createChoice({
      id: nextId('radio-group-pro'),
      label: 'Pro',
      value: 'pro',
      checked: true,
    }),
    createChoice({
      id: nextId('radio-group-enterprise'),
      label: 'Enterprise',
      value: 'enterprise',
    }),
  ];
  const { fieldset, group } = createGroup({
    label: 'Subscription plan',
    choices,
    readonly: true,
  });

  const status = document.createElement('p');
  status.className = 'radio-group-demo__status';
  status.textContent = 'Read-only: arrow keys move focus while Pro stays selected.';

  const actions = document.createElement('div');
  actions.className = 'radio-group-demo__actions';
  actions.append(createButton('Continue'), status);

  wrapper.append(createDemoStyle(), fieldset, actions);
  return wrapper;
}

export default {
  title: 'Primitives/Radio Group',
  tags: ['autodocs'],
  render: renderLabeledGroup,
  parameters: {
    a11y: {
      test: 'error',
    },
    docs: {
      description: {
        component: [
          'Headless autonomous custom element that coordinates descendant native `<input type="radio">` elements as one named, scriptable radio group with group-level `disabled` and `readonly` states while keeping native arrow-key selection, single tab stop, form submission and validation. No library stylesheet is required.',
          '',
          '**Markup contract:**',
          '- Wrap the radio buttons belonging to one value in `<ngui-radio-group>`. The host exposes the `radiogroup` role through `ElementInternals` without adding a `role` attribute, and takes its accessible name from author `aria-label` or `aria-labelledby`.',
          '- Each descendant `input[type="radio"]` not inside a nested `<ngui-radio-group>` is a member. Give each radio an accessible name with a wrapping `<label>` or a sibling `<label for="…">`.',
          '- If no member has a `name`, the host assigns one unique name per group and releases it when a member leaves. Author-provided names, including mixed names, are left untouched and native grouping wins.',
          '- Read `value` to get the checked member’s value or `null`. Set `value` from script to check the matching member silently; `null` or an unknown value clears the selection. User selection fires one native `change` event.',
          '- Add the boolean `disabled` attribute to disable every member while restoring each input’s authored disabled state when removed.',
          '- Add the boolean `readonly` attribute to keep the selection locked under pointer and keyboard input while still reporting read-only to assistive technology and letting arrow keys move focus among enabled members. `:state(readonly)` matches while it applies.',
          '- Keep the group required by putting `required` on the radio inputs. Native constraint validation then blocks form submission until one member is checked.',
        ].join('\n'),
      },
    },
  },
};

export const LabeledGroup = {
  render: renderLabeledGroup,
  parameters: {
    docs: {
      description: {
        story:
          'A group labeled through a visible `<legend>` and `aria-labelledby`. The play check enters the group from **Continue** with Shift+Tab to confirm the single tab stop lands on the checked member, selects the next radio with ArrowDown, and tabs back out.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvasElement.querySelector('ngui-radio-group');
    expect(canvas.getByRole('group', { name: 'Delivery speed' })).toBeVisible();

    const standard = canvas.getByRole('radio', { name: 'Standard (3–5 days)' });
    const express = canvas.getByRole('radio', { name: 'Express (1–2 days)' });
    const pickup = canvas.getByRole('radio', { name: 'Store pickup' });
    const continueButton = canvas.getByRole('button', { name: 'Continue' });
    const status = canvasElement.querySelector('output');

    expect(standard).not.toBeChecked();
    expect(express).toBeChecked();
    expect(pickup).not.toBeChecked();
    expect(group).toHaveProperty('value', 'express');
    expect(status?.textContent).toBe('Selected: Express (1–2 days) (0 changes)');

    continueButton.focus();
    expect(continueButton).toHaveFocus();

    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(express).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}');
    expect(pickup).toHaveFocus();
    expect(pickup).toBeChecked();
    expect(express).not.toBeChecked();
    expect(group).toHaveProperty('value', 'pickup');
    expect(status?.textContent).toBe('Selected: Store pickup (1 change)');

    await userEvent.keyboard('{Tab}');
    expect(continueButton).toHaveFocus();
  },
};

export const RequiredInForm = {
  render: renderRequiredInForm,
  parameters: {
    docs: {
      description: {
        story:
          'A required radio group inside a native form. Submitting before choosing a method is blocked with an author-written status message; the play check then selects **Phone** with the keyboard, confirms the single tab stop moves from the group to the submit button, and submits successfully.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = canvasElement.querySelector('form');
    const group = canvasElement.querySelector('ngui-radio-group');
    if (!(form instanceof HTMLFormElement)) {
      throw new Error('The required radio group story is missing its form.');
    }
    expect(canvas.getByRole('group', { name: 'Preferred contact method' })).toBeVisible();

    const email = canvas.getByRole('radio', { name: 'Email' });
    const phone = canvas.getByRole('radio', { name: 'Phone' });
    const sms = canvas.getByRole('radio', { name: 'SMS' });
    const submit = canvas.getByRole('button', { name: 'Submit request' });
    const status = canvasElement.querySelector('output');

    expect(email).not.toBeChecked();
    expect(phone).not.toBeChecked();
    expect(sms).not.toBeChecked();
    expect(group).toHaveProperty('value', null);
    expect(status?.textContent).toBe('No method selected.');

    await userEvent.click(submit);
    expect(status?.textContent).toBe('Contact method is required.');
    expect(form.checkValidity()).toBe(false);

    email.focus();
    expect(email).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}');
    expect(phone).toHaveFocus();
    expect(phone).toBeChecked();
    expect(group).toHaveProperty('value', 'phone');
    expect(status?.textContent).toBe('Selected: Phone. Ready to submit.');

    await userEvent.keyboard('{Tab}');
    expect(submit).toHaveFocus();
    expect(form.checkValidity()).toBe(true);

    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(phone).toHaveFocus();

    await userEvent.keyboard('{Tab}');
    expect(submit).toHaveFocus();

    await userEvent.click(submit);
    expect(status?.textContent).toBe('Submitted: Phone (1 submission)');
  },
};

export const ReadOnly = {
  render: renderReadOnlyGroup,
  parameters: {
    docs: {
      description: {
        story:
          'A read-only group with **Pro** checked. The play check enters the single tab stop on **Pro**, moves focus with ArrowDown without changing selection, confirms a click on another member is canceled with no `change` event, and tabs back out of the group.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvasElement.querySelector('ngui-radio-group');
    expect(canvas.getByRole('group', { name: 'Subscription plan' })).toBeVisible();

    const starter = canvas.getByRole('radio', { name: 'Starter' });
    const pro = canvas.getByRole('radio', { name: 'Pro' });
    const enterprise = canvas.getByRole('radio', { name: 'Enterprise' });
    const continueButton = canvas.getByRole('button', { name: 'Continue' });

    expect(group).toHaveProperty('readonly', true);
    expect(group?.matches(':state(readonly)')).toBe(true);
    expect(pro).toBeChecked();
    expect(group).toHaveProperty('value', 'pro');

    let changes = 0;
    group?.addEventListener('change', () => {
      changes += 1;
    });

    continueButton.focus();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(pro).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}');
    expect(enterprise).toHaveFocus();
    expect(pro).toBeChecked();
    expect(enterprise).not.toBeChecked();
    expect(group).toHaveProperty('value', 'pro');

    await userEvent.click(starter);
    expect(starter).not.toBeChecked();
    expect(pro).toBeChecked();
    expect(group).toHaveProperty('value', 'pro');
    expect(changes).toBe(0);

    continueButton.focus();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(pro).toHaveFocus();
    await userEvent.keyboard('{Tab}');
    expect(continueButton).toHaveFocus();
  },
};
