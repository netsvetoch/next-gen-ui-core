import { afterEach, beforeAll, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import * as ngui from '../../src/index.js';

/**
 * Cross-element check of the "Consumer-owned HTML and CSS" rule: the only inline
 * styles the library writes are `--ngui-*` custom properties on its hosts, and
 * the only text it writes goes into the parts a spec designates.
 */

// Slider value outputs and OTP slot mirrors.
const DESIGNATED_TEXT_PARTS = [
  'ngui-slider > output',
  'ngui-otp-field > [data-otp-slots][aria-hidden="true"] > *',
].join(', ');

// No `style` attribute or stylesheet, so every inline style found later is the library's.
const MARKUP = `
  <ngui-toggle><button type="button">Mute</button></ngui-toggle>

  <ngui-dialog>
    <button type="button" commandfor="owned-dialog" command="show-modal">Open dialog</button>
    <dialog id="owned-dialog" aria-label="Settings">
      <button type="button" commandfor="owned-dialog" command="close">Done</button>
    </dialog>
  </ngui-dialog>

  <ngui-popover>
    <button type="button" commandfor="owned-popover" command="toggle-popover">Toggle popover</button>
    <div id="owned-popover" popover="auto">Popover content.</div>
  </ngui-popover>

  <ngui-tooltip>
    <button type="button" interestfor="owned-tooltip">Info</button>
    <div id="owned-tooltip" popover="hint">Tooltip text.</div>
  </ngui-tooltip>

  <ngui-tabs>
    <div role="tablist" aria-label="Tabs" focusgroup="tablist nomemory wrap">
      <button type="button" role="tab" id="owned-tab-one" aria-controls="owned-panel-one" aria-selected="true">One</button>
      <button type="button" role="tab" id="owned-tab-two" aria-controls="owned-panel-two" aria-selected="false">Two</button>
    </div>
    <div id="owned-panel-one" role="tabpanel" aria-labelledby="owned-tab-one">First panel.</div>
    <div id="owned-panel-two" role="tabpanel" aria-labelledby="owned-tab-two" hidden="until-found">Second panel.</div>
  </ngui-tabs>

  <ngui-accordion>
    <details><summary>Section</summary><p>Section content.</p></details>
  </ngui-accordion>

  <form>
    <ngui-checkbox-group>
      <label><ngui-checkbox parent><input type="checkbox"></ngui-checkbox> All</label>
      <label><ngui-checkbox><input type="checkbox" name="channel" value="email"></ngui-checkbox> Email</label>
    </ngui-checkbox-group>

    <ngui-radio-group aria-label="Speed">
      <label><input type="radio" name="speed" value="standard" checked> Standard</label>
      <label><input type="radio" name="speed" value="express"> Express</label>
    </ngui-radio-group>

    <label><ngui-switch><input type="checkbox" name="updates"></ngui-switch> Updates</label>

    <ngui-toggle-group aria-label="Text style">
      <ngui-toggle value="bold"><button type="button">Bold</button></ngui-toggle>
    </ngui-toggle-group>

    <ngui-slider large-step="10">
      <input type="range" id="owned-low" name="low" value="20" aria-label="Minimum price">
      <input type="range" id="owned-high" name="high" value="80" aria-label="Maximum price">
      <output for="owned-low owned-high"></output>
    </ngui-slider>

    <ngui-number-field>
      <button type="button" commandfor="owned-quantity" command="--step-down">Decrease</button>
      <input type="number" id="owned-quantity" name="quantity" value="1" aria-label="Quantity">
      <button type="button" commandfor="owned-quantity" command="--step-up">Increase</button>
    </ngui-number-field>

    <ngui-password-field>
      <input type="password" id="owned-password" name="password" aria-label="Password">
      <button type="button" commandfor="owned-password" command="--toggle-reveal">Show password</button>
    </ngui-password-field>

    <ngui-otp-field length="4">
      <input type="text" name="code" aria-label="One-time code">
      <div data-otp-slots aria-hidden="true"><span></span><span></span><span></span><span></span></div>
    </ngui-otp-field>

    <ngui-listbox aria-label="Fruit">
      <div role="option" data-value="apple">Apple</div>
      <div role="option" data-value="banana">Banana</div>
    </ngui-listbox>

    <ngui-combobox name="country">
      <input type="text" aria-label="Country">
      <button type="button" commandfor="owned-countries" command="toggle-popover">Show countries</button>
      <div id="owned-countries" popover="manual">
        <div role="listbox" aria-label="Countries">
          <div role="option" data-value="ca">Canada</div>
          <div role="option" data-value="mx">Mexico</div>
        </div>
        <div data-empty hidden>No countries found.</div>
      </div>
    </ngui-combobox>

    <ngui-autocomplete>
      <input type="text" name="query" aria-label="Query">
      <div id="owned-suggestions" popover="manual">
        <div role="listbox" aria-label="Suggestions">
          <div role="option">Red Sea</div>
        </div>
      </div>
    </ngui-autocomplete>
  </form>
`;

const ELEMENT_TAGS = [
  'ngui-dialog',
  'ngui-popover',
  'ngui-tabs',
  'ngui-accordion',
  'ngui-toggle',
  'ngui-tooltip',
  'ngui-checkbox',
  'ngui-checkbox-group',
  'ngui-radio-group',
  'ngui-switch',
  'ngui-toggle-group',
  'ngui-slider',
  'ngui-number-field',
  'ngui-password-field',
  'ngui-otp-field',
  'ngui-listbox',
  'ngui-combobox',
  'ngui-autocomplete',
];

const mounted: Element[] = [];

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    nodes.push(walker.currentNode as Text);
  }
  return nodes;
}

/** Mount markup, remembering the text the author wrote before any upgrade. */
function mount(html: string): { root: HTMLElement; findViolations: () => string[] } {
  const root = document.createElement('div');
  root.innerHTML = html;
  const authorText = new Map(textNodes(root).map((node) => [node, node.data]));
  document.body.appendChild(root);
  mounted.push(root);

  const findViolations = (): string[] => {
    const violations: string[] = [];

    for (const element of root.querySelectorAll<HTMLElement>('[style]')) {
      const isHost = ELEMENT_TAGS.includes(element.localName);
      for (const property of element.style) {
        if (!isHost || !property.startsWith('--ngui-')) {
          violations.push(`inline style "${property}" on <${element.localName}>`);
        }
      }
    }

    const current = new Set(textNodes(root));
    for (const node of new Set([...authorText.keys(), ...current])) {
      // A removed node has no parent; its author text must not have been a part's.
      if (node.parentElement?.matches(DESIGNATED_TEXT_PARTS)) continue;
      const before = authorText.get(node) ?? '';
      const after = current.has(node) ? node.data : '';
      if (before !== after) {
        violations.push(`text "${before}" became "${after}"`);
      }
    }

    return violations;
  };

  return { root, findViolations };
}

function find<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Fixture is missing ${selector}.`);
  }
  return element;
}

beforeAll(() => {
  ngui.defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('without author CSS, every control is operable and nothing disallowed is written', async () => {
  const { root, findViolations } = mount(MARKUP);

  for (const tag of ELEMENT_TAGS) {
    expect(find(root, tag).matches(':defined'), `${tag} should be upgraded`).toBe(true);
  }
  expect(findViolations()).toEqual([]);

  const click = (selector: string) => () => userEvent.click(find(root, selector));
  const input = (selector: string) => find<HTMLInputElement>(root, selector);
  const attribute = (selector: string, name: string) => () => find(root, selector).getAttribute(name);
  const open = (selector: string) => () => find(root, selector).matches(':popover-open');

  // Each step: what the user does, what shows the control responded, and the expected result.
  const interactions: Array<[string, () => Promise<void>, () => unknown, unknown]> = [
    ['toggle', click('ngui-toggle > button'), attribute('ngui-toggle > button', 'aria-pressed'), 'true'],
    ['dialog open', click('[command="show-modal"]'), () => find<HTMLDialogElement>(root, 'dialog').open, true],
    ['dialog close', click('[command="close"]'), () => find<HTMLDialogElement>(root, 'dialog').open, false],
    ['popover open', click('[command="toggle-popover"]'), open('#owned-popover'), true],
    ['popover close', click('[command="toggle-popover"]'), open('#owned-popover'), false],
    ['tooltip', () => userEvent.hover(find(root, '[interestfor]')), open('#owned-tooltip'), true],
    ['tooltip close', () => userEvent.keyboard('{Escape}'), open('#owned-tooltip'), false],
    ['tabs', click('#owned-tab-two'), attribute('#owned-tab-two', 'aria-selected'), 'true'],
    ['accordion', click('summary'), () => find<HTMLDetailsElement>(root, 'details').open, true],
    [
      'checkbox group',
      click('ngui-checkbox[parent] input'),
      () => input('input[value="email"]').checked,
      true,
    ],
    ['radio group', click('input[value="express"]'), () => input('input[value="express"]').checked, true],
    ['switch', click('ngui-switch input'), () => input('ngui-switch input').checked, true],
    [
      'toggle group',
      click('ngui-toggle-group button'),
      attribute('ngui-toggle-group button', 'aria-pressed'),
      'true',
    ],
    [
      'slider',
      async () => {
        input('#owned-low').focus();
        await userEvent.keyboard('{ArrowRight}');
      },
      () => find(root, 'output').textContent,
      '21\u201380',
    ],
    ['number field', click('[command="--step-up"]'), () => input('#owned-quantity').value, '2'],
    ['password field', click('[command="--toggle-reveal"]'), () => input('#owned-password').type, 'text'],
    [
      'otp field',
      () => userEvent.type(find(root, 'ngui-otp-field > input'), '1234'),
      () => find(root, '[data-otp-slots]').textContent,
      '1234',
    ],
    [
      'listbox',
      click('ngui-listbox [data-value="banana"]'),
      attribute('ngui-listbox [data-value="banana"]', 'aria-selected'),
      'true',
    ],
    ['combobox open', click('[commandfor="owned-countries"]'), open('#owned-countries'), true],
    ['combobox choose', click('[data-value="mx"]'), () => input('ngui-combobox > input').value, 'Mexico'],
    [
      'combobox filter',
      () => userEvent.fill(input('ngui-combobox > input'), 'zz'),
      () => find(root, '[data-empty]').hidden,
      false,
    ],
    ['combobox close', () => userEvent.keyboard('{Escape}'), open('#owned-countries'), false],
    [
      'autocomplete open',
      () => userEvent.type(input('ngui-autocomplete > input'), 're'),
      open('#owned-suggestions'),
      true,
    ],
    [
      'autocomplete choose',
      click('#owned-suggestions [role="option"]'),
      () => input('ngui-autocomplete > input').value,
      'Red Sea',
    ],
    [
      'form reset',
      async () => find<HTMLFormElement>(root, 'form').reset(),
      () => find(root, 'output').textContent,
      '20\u201380',
    ],
  ];

  for (const [name, interact, read, expected] of interactions) {
    await interact();
    await expect.poll(read, { message: `${name} should be operable` }).toBe(expected);
    // Let microtask and toggle-event resynchronization finish.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(findViolations(), `after ${name}`).toEqual([]);
  }
});

test('the check reports disallowed writes and accepts allowed ones', () => {
  const { root, findViolations } = mount(MARKUP);

  find(root, 'ngui-slider').style.setProperty('--ngui-slider-end', '80');
  find(root, 'output').textContent = '20–80';
  find(root, '[data-otp-slots] > span').textContent = '1';
  expect(findViolations()).toEqual([]);

  find(root, 'ngui-slider').style.color = 'red';
  find(root, '#owned-low').style.setProperty('--ngui-slider-end', '80');
  find(root, 'summary').textContent = 'Rewritten';
  find(root, 'ngui-number-field').append('Added');
  expect(findViolations()).toEqual([
    'inline style "color" on <ngui-slider>',
    'inline style "--ngui-slider-end" on <input>',
    'text "Section" became ""',
    'text "" became "Rewritten"',
    'text "" became "Added"',
  ]);
});
