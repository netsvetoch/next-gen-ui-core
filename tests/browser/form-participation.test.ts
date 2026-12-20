import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  defineAll,
  type NguiAutocompleteElement,
  type NguiComboboxElement,
  type NguiSliderElement,
} from '../../src/index.js';

/** Cross-element checks of "Native form participation". */

const mounted: Element[] = [];

function find<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Fixture is missing ${selector}.`);
  }
  return element;
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('a form reset returns every value input to its default and its host follows', async () => {
  const form = document.createElement('form');
  form.innerHTML = `
    <fieldset>
      <ngui-slider>
        <input type="range" id="reset-low" name="low" value="20" aria-label="Minimum price">
        <input type="range" id="reset-high" name="high" value="80" aria-label="Maximum price">
        <output for="reset-low reset-high"></output>
      </ngui-slider>

      <ngui-number-field>
        <button type="button" commandfor="reset-quantity" command="--step-down">Decrease</button>
        <input type="number" id="reset-quantity" name="quantity" value="1" aria-label="Quantity">
        <button type="button" commandfor="reset-quantity" command="--step-up">Increase</button>
      </ngui-number-field>

      <ngui-password-field>
        <input type="password" id="reset-password" name="password" value="initial" aria-label="Password">
        <button type="button" commandfor="reset-password" command="--toggle-reveal">Show password</button>
      </ngui-password-field>

      <ngui-otp-field length="4">
        <input type="text" name="code" aria-label="One-time code">
        <div data-otp-slots aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      </ngui-otp-field>
    </fieldset>
    <button type="reset">Reset</button>
  `;
  document.body.appendChild(form);
  mounted.push(form);

  const slider = find<NguiSliderElement>(form, 'ngui-slider');
  const output = find<HTMLOutputElement>(form, 'output');
  const password = find<HTMLInputElement>(form, '#reset-password');
  const toggle = find(form, '[command="--toggle-reveal"]');
  const otpHost = find(form, 'ngui-otp-field');
  const slots = () => Array.from(otpHost.querySelectorAll('span'), (slot) => slot.textContent);
  const position = (name: string) => slider.style.getPropertyValue(`--ngui-slider-${name}`);
  const entries = () => Array.from(new FormData(form).entries());

  find<HTMLInputElement>(form, '#reset-low').focus();
  await userEvent.keyboard('{ArrowRight}');
  find<HTMLInputElement>(form, '#reset-high').focus();
  await userEvent.keyboard('{ArrowLeft}');
  await userEvent.click(find(form, '[command="--step-up"]'));
  await userEvent.fill(password, 'changed');
  await userEvent.click(toggle);
  await userEvent.type(find(form, 'ngui-otp-field > input'), '1234');

  expect(entries()).toEqual([
    ['low', '21'],
    ['high', '79'],
    ['quantity', '2'],
    ['password', 'changed'],
    ['code', '1234'],
  ]);
  expect(output.value).toBe('21\u201379');
  expect([position('start'), position('end')]).toEqual(['21', '79']);
  expect(password.type).toBe('text');
  expect(otpHost.matches(':state(complete)')).toBe(true);
  expect(slots()).toEqual(['1', '2', '3', '4']);

  await userEvent.click(find(form, 'button[type="reset"]'));
  // Hosts resynchronize once the reset has restored the defaults.
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(entries()).toEqual([
    ['low', '20'],
    ['high', '80'],
    ['quantity', '1'],
    ['password', 'initial'],
    ['code', ''],
  ]);
  expect(slider.value).toEqual([20, 80]);
  expect(output.value).toBe('20\u201380');
  expect([position('start'), position('end')]).toEqual(['20', '80']);
  expect(password.type).toBe('password');
  expect(find(form, 'ngui-password-field').matches(':state(revealed)')).toBe(false);
  expect(toggle.getAttribute('aria-pressed')).toBe('false');
  expect(otpHost.matches(':state(complete)')).toBe(false);
  expect(slots()).toEqual(['', '', '', '']);
});

/** A picker popup around options whose text is their label. */
const popup = (id: string, options: Array<[value: string, label: string, selected?: boolean]>) => `
  <div id="${id}" popover="manual">
    <div role="listbox" aria-label="${id}">
      ${options
        .map(
          ([value, label, selected]) =>
            `<div role="option" data-value="${value}"${selected ? ' aria-selected="true"' : ''}>${label}</div>`,
        )
        .join('')}
    </div>
  </div>`;

function mountForm(html: string): HTMLFormElement {
  const form = document.createElement('form');
  form.innerHTML = html;
  document.body.appendChild(form);
  mounted.push(form);
  return form;
}

test('a form reset restores the collection pickers and closes their popups', async () => {
  const form = mountForm(`
    <style>
      .reset-select, .reset-select::picker(select) { appearance: base-select; }
    </style>

    <ngui-autocomplete>
      <input type="text" name="query" value="red" aria-label="Query">
      ${popup('reset-suggestions', [['Red Sea', 'Red Sea'], ['Black Sea', 'Black Sea']])}
    </ngui-autocomplete>

    <ngui-combobox name="countries" multiple>
      <input type="text" aria-label="Countries">
      ${popup('reset-countries', [['ca', 'Canada', true], ['mx', 'Mexico'], ['pe', 'Peru']])}
    </ngui-combobox>

    <select class="reset-select" name="fruit" aria-label="Fruit">
      <button><selectedcontent></selectedcontent></button>
      <option value="lemon">Lemon</option>
      <option value="kiwi" selected>Kiwi</option>
    </select>

    <button type="reset">Reset</button>
  `);

  const autocomplete = find<NguiAutocompleteElement>(form, 'ngui-autocomplete');
  const combobox = find<NguiComboboxElement>(form, 'ngui-combobox');
  const query = find<HTMLInputElement>(autocomplete, 'input');
  const filter = find<HTMLInputElement>(combobox, 'input');
  const select = find<HTMLSelectElement>(form, 'select');
  const surfaces = () => Array.from(form.querySelectorAll('[popover]'), (el) => el.matches(':popover-open'));
  const entries = () => Array.from(new FormData(form).entries());

  await userEvent.fill(query, 'black');
  await userEvent.click(filter);
  await userEvent.click(find(combobox, '[data-value="mx"]'));
  await userEvent.type(filter, 'pe');
  select.value = 'lemon';

  expect(entries()).toEqual([
    ['query', 'black'],
    ['countries', 'ca'],
    ['countries', 'mx'],
    ['fruit', 'lemon'],
  ]);
  expect(combobox.open).toBe(true);

  // A script reset leaves focus in the combobox, so its popup is still open.
  form.reset();
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(query.value).toBe('red');
  expect(combobox.value).toEqual(['ca']);
  expect(filter.value).toBe('');
  expect(select.value).toBe('kiwi');
  expect(find(select, 'selectedcontent').textContent).toBe('Kiwi');
  expect(entries()).toEqual([
    ['query', 'red'],
    ['countries', 'ca'],
    ['fruit', 'kiwi'],
  ]);
  expect([autocomplete.open, combobox.open, select.matches(':open')]).toEqual([false, false, false]);
  expect(surfaces()).toEqual([false, false]);
});

test('a script reset restores an open native select and leaves its picker open', async () => {
  const form = mountForm(`
    <style>
      .reset-select, .reset-select::picker(select) { appearance: base-select; }
    </style>

    <select class="reset-select" name="fruit" aria-label="Fruit">
      <button><selectedcontent></selectedcontent></button>
      <option value="lemon">Lemon</option>
      <option value="kiwi" selected>Kiwi</option>
    </select>
  `);
  const select = find<HTMLSelectElement>(form, 'select');
  const lemon = find<HTMLOptionElement>(select, 'option[value="lemon"]');
  select.value = 'lemon';

  select.focus();
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => select.matches(':open')).toBe(true);
  await expect.poll(() => document.activeElement).toBe(lemon);

  form.reset();
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(select.value).toBe('kiwi');
  expect(find(select, 'selectedcontent').textContent).toBe('Kiwi');
  // The picker belongs to the browser, which keeps it open with focus where it was.
  expect(select.matches(':open')).toBe(true);
  expect(document.activeElement).toBe(lemon);
});

test('only native inputs and combobox hosts contribute entries to a submission', () => {
  // Every host has a `name` and, where it takes one, a `value`, so a stray entry would show.
  const form = mountForm(`
    <ngui-checkbox-group name="host" value="host">
      <label><ngui-checkbox name="host" value="host" parent><input type="checkbox"></ngui-checkbox> All</label>
      <label><ngui-checkbox name="host" value="host"><input type="checkbox" name="channel" value="email" checked></ngui-checkbox> Email</label>
    </ngui-checkbox-group>

    <ngui-radio-group name="host" value="host" aria-label="Speed">
      <label><input type="radio" name="speed" value="standard" checked> Standard</label>
    </ngui-radio-group>

    <label><ngui-switch name="host" value="host"><input type="checkbox" name="updates" value="on" checked></ngui-switch> Updates</label>

    <ngui-toggle name="host" value="host" pressed><button type="button">Mute</button></ngui-toggle>
    <ngui-toggle-group name="host" aria-label="Text style">
      <ngui-toggle name="host" value="bold" pressed><button type="button">Bold</button></ngui-toggle>
    </ngui-toggle-group>

    <ngui-slider name="host">
      <input type="range" name="price" value="20" aria-label="Price">
    </ngui-slider>

    <ngui-number-field name="host" value="host">
      <input type="number" name="quantity" value="1" aria-label="Quantity">
    </ngui-number-field>

    <ngui-password-field name="host" value="host">
      <input type="password" name="password" value="secret" aria-label="Password">
    </ngui-password-field>

    <ngui-otp-field name="host" length="4">
      <input type="text" name="code" value="1234" aria-label="One-time code">
    </ngui-otp-field>

    <ngui-listbox name="host" aria-label="Fruit">
      <div role="option" data-value="kiwi" aria-selected="true">Kiwi</div>
    </ngui-listbox>

    <ngui-combobox name="country">
      <input type="text" aria-label="Country">
      ${popup('submit-country', [['ca', 'Canada', true]])}
    </ngui-combobox>

    <ngui-combobox name="visited" multiple>
      <input type="text" aria-label="Visited">
      ${popup('submit-visited', [['mx', 'Mexico', true], ['pe', 'Peru', true]])}
    </ngui-combobox>

    <ngui-autocomplete name="host" value="host">
      <input type="text" name="query" value="red" aria-label="Query">
      ${popup('submit-query', [['Red Sea', 'Red Sea']])}
    </ngui-autocomplete>
  `);

  expect(Array.from(new FormData(form).entries())).toEqual([
    ['channel', 'email'],
    ['speed', 'standard'],
    ['updates', 'on'],
    ['price', '20'],
    ['quantity', '1'],
    ['password', 'secret'],
    ['code', '1234'],
    ['country', 'ca'],
    ['visited', 'mx'],
    ['visited', 'pe'],
    ['query', 'red'],
  ]);
});
