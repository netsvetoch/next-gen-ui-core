import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { defineAll, type NguiSliderElement } from '../../src/index.js';

/** Cross-element check of "Native form participation" for the value inputs. */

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
