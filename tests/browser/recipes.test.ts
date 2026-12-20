import { afterEach, beforeAll, expect, test } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';

import {
  defineAll,
  NguiAutocompleteElement,
  NguiCheckboxElement,
  NguiCheckboxGroupElement,
  NguiComboboxElement,
  NguiRadioGroupElement,
  NguiSwitchElement,
} from '../../src/index.js';
import {
  bindFieldPatterns,
  fieldPatternCss,
  fieldPatternHtml,
} from '../../src/stories/recipes/field-pattern.js';
import fieldStories from '../../src/stories/recipes/Field.stories.js';
import meterStories from '../../src/stories/recipes/Meter.stories.js';
import progressStories from '../../src/stories/recipes/Progress.stories.js';
import selectStories from '../../src/stories/recipes/Select.stories.js';
import recipesPage from '../../examples/recipes.html?raw';

type AXPropertyLike = { name: string; value?: { value?: unknown } };
type AXNodeLike = {
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  value?: { value?: unknown };
  description?: { value?: string };
  properties?: AXPropertyLike[];
};
type CDPSessionLike = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

const mounted: Element[] = [];

function query<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Recipe fixture is missing ${selector}.`);
  }
  return element;
}

function appendToBody<T extends Element>(element: T): T {
  document.body.appendChild(element);
  mounted.push(element);
  return element;
}

function createWrapper(html: string): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  return appendToBody(wrapper);
}

function axProperty(node: AXNodeLike, name: string): unknown {
  return node.properties?.find((property) => property.name === name)?.value?.value;
}

async function getTestFrameId(session: CDPSessionLike): Promise<string | undefined> {
  const frameTree = (await session.send('Page.getFrameTree')) as {
    frameTree?: { childFrames?: Array<{ frame?: { id?: string; name?: string } }> };
  };
  const childFrames = frameTree.frameTree?.childFrames ?? [];
  return (
    childFrames.find(({ frame }) => frame?.name === 'vitest-iframe')?.frame?.id ??
    childFrames[0]?.frame?.id
  );
}

// The recipes page runs in an iframe nested inside the test frame.
async function getPageFrameId(session: CDPSessionLike): Promise<string> {
  type FrameTree = { frame: { id: string; url: string }; childFrames?: FrameTree[] };
  const { frameTree } = (await session.send('Page.getFrameTree')) as { frameTree: FrameTree };
  const frames = [frameTree];
  for (const tree of frames) frames.push(...(tree.childFrames ?? []));
  const match = frames.find(({ frame }) => frame.url === 'about:srcdoc');
  if (!match) throw new Error('The recipes page frame was not found.');
  return match.frame.id;
}

async function getAxNodes(findFrameId = getTestFrameId): Promise<AXNodeLike[]> {
  const session = cdp() as unknown as CDPSessionLike;
  await session.send('Accessibility.enable');
  const frameId = await findFrameId(session);
  const result = (await session.send(
    'Accessibility.getFullAXTree',
    frameId ? { frameId } : {},
  )) as { nodes?: AXNodeLike[] };
  return (result.nodes ?? []).filter((node) => !node.ignored);
}

async function waitForAxNode(
  predicate: (node: AXNodeLike) => boolean,
  description: string,
  findFrameId = getTestFrameId,
): Promise<AXNodeLike> {
  const deadline = performance.now() + 3000;
  while (performance.now() < deadline) {
    const node = (await getAxNodes(findFrameId)).find(predicate);
    if (node) return node;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`The accessibility tree did not expose ${description}.`);
}

function mountButtonRecipe() {
  const wrapper = createWrapper(`
    <div class="recipe-button-demo" data-button-demo>
      <form class="recipe-button-row" data-button-form>
        <button type="button" class="recipe-button" data-action-button>Run action</button>
        <button type="submit" class="recipe-button recipe-button--primary">Submit order</button>
        <output class="recipe-button-status" aria-live="polite" data-action-status>
          Actions: 0 · Submissions: 0
        </output>
      </form>

      <div class="recipe-button-row">
        <button
          type="button"
          class="recipe-button"
          aria-labelledby="recipe-button-loading-label"
          data-loading-button
        >
          <span id="recipe-button-loading-label">Save changes</span>
        </button>
        <button type="button" class="recipe-button recipe-button--secondary" data-reset-loading>
          Reset loading demo
        </button>
        <output class="recipe-button-status" aria-live="polite" data-loading-status>Idle</output>
      </div>

      <p class="recipe-button-note">
        <a class="recipe-button recipe-button--secondary" href="#recipe-button-link-target">
          Link-styled action
        </a>
        stays a real anchor with link semantics.
      </p>
      <p class="recipe-button-note" id="recipe-button-link-target">
        Use a styled <code>a</code> for navigation and a native <code>button</code> for actions.
      </p>
    </div>
  `);

  const form = query<HTMLFormElement>(wrapper, '[data-button-form]');
  const actionButton = query<HTMLButtonElement>(wrapper, '[data-action-button]');
  const submitButton = query<HTMLButtonElement>(wrapper, 'button[type="submit"]');
  const actionStatus = query<HTMLOutputElement>(wrapper, '[data-action-status]');
  const loadingButton = query<HTMLButtonElement>(wrapper, '[data-loading-button]');
  const loadingLabel = query<HTMLElement>(wrapper, '#recipe-button-loading-label');
  const loadingStatus = query<HTMLOutputElement>(wrapper, '[data-loading-status]');
  const resetButton = query<HTMLButtonElement>(wrapper, '[data-reset-loading]');

  let actions = 0;
  let submissions = 0;
  const updateActionStatus = () => {
    actionStatus.textContent = `Actions: ${actions} · Submissions: ${submissions}`;
  };

  actionButton.addEventListener('click', () => {
    actions += 1;
    updateActionStatus();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions += 1;
    updateActionStatus();
  });

  let requests = 0;
  loadingButton.addEventListener('click', () => {
    // aria-disabled does not block native activation, so the author handler guards it.
    if (loadingButton.getAttribute('aria-disabled') === 'true') return;
    requests += 1;
    loadingButton.setAttribute('aria-disabled', 'true');
    loadingLabel.textContent = 'Saving…';
    loadingStatus.textContent = `Loading request ${requests}`;
  });

  resetButton.addEventListener('click', () => {
    loadingButton.removeAttribute('aria-disabled');
    loadingLabel.textContent = 'Save changes';
    loadingStatus.textContent = 'Idle';
  });

  return {
    wrapper,
    form,
    actionButton,
    submitButton,
    actionStatus,
    loadingButton,
    loadingLabel,
    loadingStatus,
    resetButton,
    actionCount: () => actions,
    submissionCount: () => submissions,
    requestCount: () => requests,
  };
}

interface FieldRecipeOptions {
  id: string;
  label: string;
  name: string;
  type: string;
  description: string;
  errorMessage: string;
  autocomplete: string;
  placeholder: string;
  submitLabel: string;
  initialStatus: string;
  submitMessage: (data: FormData) => string;
}

function mountFieldRecipe(options: FieldRecipeOptions, bind = bindFieldPatterns) {
  const wrapper = createWrapper(`
    <style>${fieldPatternCss}</style>
    <form>
      ${fieldPatternHtml({
        id: options.id,
        label: options.label,
        name: options.name,
        type: options.type,
        description: options.description,
        errorMessage: options.errorMessage,
        required: true,
        autocomplete: options.autocomplete,
        placeholder: options.placeholder,
      })}
      <div class="recipe-field-actions">
        <button type="submit" class="recipe-field-button recipe-field-button--primary">
          ${options.submitLabel}
        </button>
        <output class="recipe-status" aria-live="polite">${options.initialStatus}</output>
      </div>
    </form>
    <button type="button" data-neutral>Neutral focus target</button>
  `);

  bind(wrapper);

  const form = query<HTMLFormElement>(wrapper, 'form');
  const control = query<HTMLInputElement>(wrapper, '.recipe-control');
  const description = query<HTMLElement>(wrapper, '.recipe-description');
  const error = query<HTMLElement>(wrapper, '.recipe-error');
  const submitButton = query<HTMLButtonElement>(wrapper, 'button[type="submit"]');
  const status = query<HTMLOutputElement>(wrapper, 'output');
  const neutral = query<HTMLButtonElement>(wrapper, '[data-neutral]');

  let submissions = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions += 1;
    status.textContent = options.submitMessage(new FormData(form));
  });

  return {
    wrapper,
    form,
    control,
    description,
    error,
    submitButton,
    status,
    neutral,
    submissionCount: () => submissions,
  };
}

const INPUT_RECIPE = {
  name: 'Input',
  options: {
    id: 'recipe-input-email',
    label: 'Work email',
    name: 'email',
    type: 'email',
    description: 'We only use this address for receipts.',
    errorMessage: 'Enter a valid work email.',
    autocomplete: 'email',
    placeholder: 'name@company.com',
    submitLabel: 'Subscribe',
    initialStatus: 'No submission yet.',
    submitMessage: (data: FormData) => `Submitted work email: ${String(data.get('email'))}`,
  } satisfies FieldRecipeOptions,
  validValue: 'person@example.com',
};

const FIELD_RECIPE = {
  name: 'Field',
  options: {
    id: 'recipe-field-name',
    label: 'Full name',
    name: 'full-name',
    type: 'text',
    description: 'Shown on your public profile.',
    errorMessage: 'Enter your full name.',
    autocomplete: 'name',
    placeholder: 'Ada Lovelace',
    submitLabel: 'Save profile',
    initialStatus: 'Nothing saved yet.',
    submitMessage: (data: FormData) => `Saved profile for ${String(data.get('full-name'))}.`,
  } satisfies FieldRecipeOptions,
  validValue: 'Ada Lovelace',
};

function mountFormRecipe(bind = bindFieldPatterns, value = '', id = 'recipe-form-email') {
  const wrapper = createWrapper(`
    <style>${fieldPatternCss}</style>
    <form>
      ${fieldPatternHtml({
        id,
        label: 'Work email',
        name: 'email',
        type: 'email',
        description: 'We only use this address for receipts.',
        errorMessage: 'Enter your work email.',
        required: true,
        autocomplete: 'email',
        placeholder: 'name@company.com',
      })}
      <div class="recipe-field-actions">
        <button type="submit" class="recipe-field-button recipe-field-button--primary">
          Create account
        </button>
        <button type="button" class="recipe-field-button" data-simulate-server-error>
          Simulate server error
        </button>
        <button type="button" class="recipe-field-button" data-clear-server-error>
          Clear server error
        </button>
      </div>
      <output class="recipe-status" aria-live="polite">No submission yet.</output>
    </form>
  `);

  // A server-rendered prefill is a default value, not a user edit.
  query<HTMLInputElement>(wrapper, 'input[name="email"]').defaultValue = value;
  bind(wrapper);

  const form = query<HTMLFormElement>(wrapper, 'form');
  const email = query<HTMLInputElement>(wrapper, 'input[name="email"]');
  const description = query<HTMLElement>(wrapper, '.recipe-description');
  const error = query<HTMLElement>(wrapper, '.recipe-error');
  const status = query<HTMLOutputElement>(wrapper, 'output');
  const submitButton = query<HTMLButtonElement>(wrapper, 'button[type="submit"]');
  const simulate = query<HTMLButtonElement>(wrapper, '[data-simulate-server-error]');
  const clear = query<HTMLButtonElement>(wrapper, '[data-clear-server-error]');

  let submissions = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions += 1;
    status.textContent = `Submitted work email: ${String(new FormData(form).get('email'))}`;
  });

  simulate.addEventListener('click', () => {
    email.setCustomValidity('This email is already registered.');
    email.reportValidity();
    status.textContent = 'Server error applied; submission is blocked.';
  });

  clear.addEventListener('click', () => {
    email.setCustomValidity('');
    email.dispatchEvent(new Event('input', { bubbles: true }));
    status.textContent = 'Server error cleared.';
  });

  return {
    wrapper,
    form,
    email,
    description,
    error,
    status,
    submitButton,
    simulate,
    clear,
    submissionCount: () => submissions,
  };
}

function mountFieldsetRecipe() {
  const wrapper = createWrapper(`
    <form>
      <fieldset id="recipe-fieldset-demo" data-fieldset>
        <legend>Billing details</legend>

        <div class="recipe-fieldset-field">
          <label for="recipe-fieldset-company">Company name</label>
          <input
            id="recipe-fieldset-company"
            name="company"
            type="text"
            autocomplete="organization"
          />
        </div>

        <div class="recipe-fieldset-field">
          <label for="recipe-fieldset-tax-id">Tax ID</label>
          <input id="recipe-fieldset-tax-id" name="tax-id" type="text" />
        </div>

        <div class="recipe-fieldset-choice">
          <input id="recipe-fieldset-receipts" name="receipts" type="checkbox" value="yes" />
          <label for="recipe-fieldset-receipts">Email receipts</label>
        </div>

        <div class="recipe-fieldset-choice">
          <ngui-checkbox>
            <input id="recipe-fieldset-copy" name="invoice-copy" type="checkbox" value="yes" />
          </ngui-checkbox>
          <label for="recipe-fieldset-copy">Send invoice copies</label>
        </div>
      </fieldset>

      <div class="recipe-fieldset-choice">
        <input id="recipe-fieldset-toggle" type="checkbox" />
        <label for="recipe-fieldset-toggle">Disable billing details</label>
      </div>
    </form>
  `);

  const fieldset = query<HTMLFieldSetElement>(wrapper, 'fieldset');
  const toggle = query<HTMLInputElement>(wrapper, '#recipe-fieldset-toggle');
  const company = query<HTMLInputElement>(wrapper, '#recipe-fieldset-company');
  const taxId = query<HTMLInputElement>(wrapper, '#recipe-fieldset-tax-id');
  const receipts = query<HTMLInputElement>(wrapper, '#recipe-fieldset-receipts');
  const invoiceCopy = query<HTMLInputElement>(wrapper, '#recipe-fieldset-copy');

  toggle.addEventListener('change', () => {
    fieldset.disabled = toggle.checked;
  });

  return { wrapper, fieldset, toggle, company, taxId, receipts, invoiceCopy };
}

function mountNativeFormControlsRecipe() {
  const wrapper = createWrapper(`
    <form>
      <fieldset data-native-form-controls>
        <legend>Notification preferences</legend>

        <div class="recipe-fieldset-choice">
          <ngui-checkbox>
            <input
              id="native-form-newsletter"
              name="newsletter"
              type="checkbox"
              value="yes"
              checked
            />
          </ngui-checkbox>
          <label for="native-form-newsletter">Weekly newsletter</label>
        </div>

        <div class="recipe-fieldset-choice">
          <ngui-switch>
            <input id="native-form-updates" name="updates" type="checkbox" value="on" />
          </ngui-switch>
          <label for="native-form-updates">Product updates</label>
        </div>

        <ngui-checkbox-group>
          <div class="recipe-fieldset-choice">
            <ngui-checkbox>
              <input
                id="native-form-email"
                name="channels"
                type="checkbox"
                value="email"
                checked
              />
            </ngui-checkbox>
            <label for="native-form-email">Email channel</label>
          </div>
          <div class="recipe-fieldset-choice">
            <ngui-checkbox>
              <input id="native-form-sms" name="channels" type="checkbox" value="sms" />
            </ngui-checkbox>
            <label for="native-form-sms">SMS channel</label>
          </div>
        </ngui-checkbox-group>

        <ngui-radio-group>
          <div class="recipe-fieldset-choice">
            <input id="native-form-free" name="plan" type="radio" value="free" checked />
            <label for="native-form-free">Free plan</label>
          </div>
          <div class="recipe-fieldset-choice">
            <input id="native-form-pro" name="plan" type="radio" value="pro" />
            <label for="native-form-pro">Pro plan</label>
          </div>
        </ngui-radio-group>

        <div class="recipe-fieldset-choice">
          <label for="native-form-country">Country</label>
          <ngui-combobox name="country">
            <input id="native-form-country" type="text" />
            <div id="native-form-country-popup" popover="manual">
              <div role="listbox" aria-label="Countries">
                <div role="option" data-value="ca" aria-selected="true">Canada</div>
                <div role="option" data-value="mx">Mexico</div>
              </div>
            </div>
          </ngui-combobox>
        </div>

        <div class="recipe-fieldset-choice">
          <label for="native-form-query">Search seas</label>
          <ngui-autocomplete>
            <input id="native-form-query" name="query" type="text" value="red" />
            <div id="native-form-query-popup" popover="manual">
              <div role="listbox" aria-label="Seas">
                <div role="option" data-value="Red Sea">Red Sea</div>
                <div role="option" data-value="Black Sea">Black Sea</div>
              </div>
            </div>
          </ngui-autocomplete>
        </div>
      </fieldset>

      <button type="submit">Save preferences</button>
      <button type="reset">Reset preferences</button>
    </form>
  `);

  const form = query<HTMLFormElement>(wrapper, 'form');
  const fieldset = query<HTMLFieldSetElement>(wrapper, 'fieldset');
  const submitButton = query<HTMLButtonElement>(wrapper, 'button[type="submit"]');
  const resetButton = query<HTMLButtonElement>(wrapper, 'button[type="reset"]');

  const newsletterInput = query<HTMLInputElement>(wrapper, '#native-form-newsletter');
  const updatesInput = query<HTMLInputElement>(wrapper, '#native-form-updates');
  const emailInput = query<HTMLInputElement>(wrapper, '#native-form-email');
  const smsInput = query<HTMLInputElement>(wrapper, '#native-form-sms');
  const freeInput = query<HTMLInputElement>(wrapper, '#native-form-free');
  const proInput = query<HTMLInputElement>(wrapper, '#native-form-pro');

  const checkboxHost = newsletterInput.closest('ngui-checkbox');
  if (!(checkboxHost instanceof NguiCheckboxElement)) {
    throw new Error('Expected an upgraded ngui-checkbox host.');
  }
  const switchHost = updatesInput.closest('ngui-switch');
  if (!(switchHost instanceof NguiSwitchElement)) {
    throw new Error('Expected an upgraded ngui-switch host.');
  }
  const emailHost = emailInput.closest('ngui-checkbox');
  if (!(emailHost instanceof NguiCheckboxElement)) {
    throw new Error('Expected an upgraded checkbox group member host.');
  }
  const smsHost = smsInput.closest('ngui-checkbox');
  if (!(smsHost instanceof NguiCheckboxElement)) {
    throw new Error('Expected an upgraded checkbox group member host.');
  }
  const checkboxGroup = query<NguiCheckboxGroupElement>(wrapper, 'ngui-checkbox-group');
  const radioGroup = query<NguiRadioGroupElement>(wrapper, 'ngui-radio-group');

  const newsletterLabel = query<HTMLLabelElement>(wrapper, 'label[for="native-form-newsletter"]');
  const updatesLabel = query<HTMLLabelElement>(wrapper, 'label[for="native-form-updates"]');
  const emailLabel = query<HTMLLabelElement>(wrapper, 'label[for="native-form-email"]');
  const smsLabel = query<HTMLLabelElement>(wrapper, 'label[for="native-form-sms"]');
  const freeLabel = query<HTMLLabelElement>(wrapper, 'label[for="native-form-free"]');
  const proLabel = query<HTMLLabelElement>(wrapper, 'label[for="native-form-pro"]');

  const countryInput = query<HTMLInputElement>(wrapper, '#native-form-country');
  const queryInput = query<HTMLInputElement>(wrapper, '#native-form-query');
  const comboboxHost = query<NguiComboboxElement>(wrapper, 'ngui-combobox');
  const autocompleteHost = query<NguiAutocompleteElement>(wrapper, 'ngui-autocomplete');
  const countryLabel = query<HTMLLabelElement>(wrapper, 'label[for="native-form-country"]');
  const queryLabel = query<HTMLLabelElement>(wrapper, 'label[for="native-form-query"]');

  const submissions: Array<Array<[string, FormDataEntryValue]>> = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions.push(Array.from(new FormData(form).entries()));
  });

  return {
    wrapper,
    form,
    fieldset,
    submitButton,
    resetButton,
    newsletterInput,
    updatesInput,
    emailInput,
    smsInput,
    freeInput,
    proInput,
    checkboxHost,
    switchHost,
    emailHost,
    smsHost,
    checkboxGroup,
    radioGroup,
    newsletterLabel,
    updatesLabel,
    emailLabel,
    smsLabel,
    freeLabel,
    proLabel,
    countryInput,
    queryInput,
    comboboxHost,
    autocompleteHost,
    countryLabel,
    queryLabel,
    submissionCount: () => submissions.length,
    lastSubmission: () => submissions.at(-1),
  };
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function mountSeparatorRecipe() {
  const wrapper = createWrapper(`
    <button type="button" data-lead>Before separators</button>
    <div class="recipe-separator-demo">
      <p>Shipping address</p>
      <hr id="recipe-separator-horizontal" />
      <p>Billing address</p>

      <div class="recipe-separator-row">
        <span>Overview</span>
        <div
          id="recipe-separator-vertical"
          class="recipe-separator-vertical"
          role="separator"
          aria-orientation="vertical"
        ></div>
        <span>Activity</span>
      </div>
    </div>
    <button type="button" data-trail>After separators</button>
  `);

  return {
    wrapper,
    lead: query<HTMLButtonElement>(wrapper, '[data-lead]'),
    trail: query<HTMLButtonElement>(wrapper, '[data-trail]'),
    horizontal: query<HTMLHRElement>(wrapper, '#recipe-separator-horizontal'),
    vertical: query<HTMLElement>(wrapper, '#recipe-separator-vertical'),
  };
}

beforeAll(() => {
  defineAll();
});

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('recipes example page ships every recipe and lists its Base UI parity gaps without importing the package', () => {
  const page = new DOMParser().parseFromString(recipesPage, 'text/html');

  const recipeSections = [...page.querySelectorAll<HTMLElement>('section[data-recipe]')];
  expect(recipeSections.map((section) => section.dataset.recipe).sort()).toEqual([
    'button',
    'field',
    'fieldset',
    'form',
    'input',
    'meter',
    'progress',
    'select',
    'separator',
  ]);

  for (const script of page.querySelectorAll('script')) {
    expect(script.hasAttribute('src'), 'recipe scripts should be inline').toBe(false);
    expect(script.getAttribute('type'), 'recipe scripts should not be modules').not.toBe('module');
    expect(script.textContent ?? '').not.toMatch(/\bimport\s*(?:\(|[\w*{])/);
  }
  expect(page.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(0);

  for (const section of recipeSections) {
    const parityHeading = [...section.querySelectorAll('h3')].find(
      (heading) => heading.textContent?.trim() === 'Base UI parity gaps',
    );
    expect(parityHeading, `${section.dataset.recipe} should list its Base UI parity gaps`).toBeDefined();

    const gapList = parityHeading?.nextElementSibling;
    expect(gapList?.tagName, `${section.dataset.recipe} parity gaps should be a list`).toBe('UL');
    const gaps = [...(gapList?.querySelectorAll('li') ?? [])].filter(
      (item) => (item.textContent?.trim().length ?? 0) > 0,
    );
    expect(gaps.length, `${section.dataset.recipe} should name at least one parity gap`).toBeGreaterThan(0);
  }
});

// The fixtures below run against registered elements. The shipped page imports
// nothing, so also run its own script in a fresh document with an empty registry.
async function loadRecipesPage(): Promise<Document> {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width: 800px; height: 600px';
  const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  frame.srcdoc = recipesPage;
  appendToBody(frame);
  await loaded;

  const page = frame.contentDocument!;
  expect(frame.contentWindow!.customElements.get('ngui-checkbox')).toBeUndefined();
  return page;
}

// userEvent cannot target elements in a nested frame; keys go to whatever is focused.
async function press(element: HTMLElement, keys: string): Promise<void> {
  element.focus();
  expect(element.ownerDocument.activeElement).toBe(element);
  await userEvent.keyboard(keys);
}

test('the recipes page runs Button and Fieldset keyboard behavior without the library', async () => {
  const page = await loadRecipesPage();

  const actionStatus = query<HTMLOutputElement>(page, '[data-action-status]');
  const action = query<HTMLButtonElement>(page, '[data-action-button]');
  await press(action, '{Enter}');
  await press(action, ' ');
  expect(actionStatus.textContent?.trim()).toBe('Actions: 2 · Submissions: 0');
  await press(query<HTMLButtonElement>(page, '[data-button-form] [type="submit"]'), '{Enter}');
  expect(actionStatus.textContent?.trim()).toBe('Actions: 2 · Submissions: 1');

  const loading = query<HTMLButtonElement>(page, '[data-loading-button]');
  const loadingStatus = query<HTMLOutputElement>(page, '[data-loading-status]');
  await press(loading, '{Enter}');
  await press(loading, '{Enter}');
  await press(loading, ' ');
  expect(loading.getAttribute('aria-disabled')).toBe('true');
  expect(loadingStatus.textContent).toBe('Loading request 1');
  expect(page.activeElement).toBe(loading);
  await press(query<HTMLButtonElement>(page, '[data-reset-loading]'), '{Enter}');
  expect(loading.hasAttribute('aria-disabled')).toBe(false);
  expect(loadingStatus.textContent).toBe('Idle');

  const toggle = query<HTMLInputElement>(page, '#recipe-fieldset-toggle');
  const controls = [
    ...page.querySelectorAll<HTMLInputElement>('#recipe-fieldset-demo input'),
  ];
  expect(controls).toHaveLength(4);
  await press(toggle, ' ');
  for (const control of controls) expect(control.matches(':disabled')).toBe(true);
  await press(toggle, ' ');
  for (const control of controls) expect(control.matches(':disabled')).toBe(false);
});

for (const { form, control: controlId, error: errorId, value, status } of [
  {
    form: '[data-input-form]',
    control: 'recipe-input-email-control',
    error: 'recipe-input-email-error',
    value: 'person@example.com',
    status: 'Submitted work email: person@example.com',
  },
  {
    form: '[data-field-form]',
    control: 'recipe-field-name-control',
    error: 'recipe-field-name-error',
    value: 'Ada Lovelace',
    status: 'Saved profile for Ada Lovelace.',
  },
  {
    form: '[data-form-recipe]',
    control: 'recipe-form-email-control',
    error: 'recipe-form-email-error',
    value: 'person@example.com',
    status: 'Submitted work email: person@example.com',
  },
]) {
  test(`the recipes page validates ${form} by keyboard without the library`, async () => {
    const page = await loadRecipesPage();
    const control = query<HTMLInputElement>(page, `#${controlId}`);
    const error = query<HTMLElement>(page, `#${errorId}`);
    const output = query<HTMLOutputElement>(page, `${form} output`);
    const initialStatus = output.textContent;
    const descriptionId = control.getAttribute('aria-describedby');
    const expectQuiet = () => {
      expect(error.hidden).toBe(true);
      expect(control.hasAttribute('aria-invalid')).toBe(false);
      expect(control.getAttribute('aria-describedby')).toBe(descriptionId);
    };
    const expectInvalid = () => {
      expect(error.hidden).toBe(false);
      expect(control.getAttribute('aria-invalid')).toBe('true');
      expect(control.getAttribute('aria-describedby')).toBe(`${descriptionId} ${errorId}`);
    };

    // Leaving an untouched control stays quiet.
    await press(control, '{Tab}');
    expect(page.activeElement).not.toBe(control);
    expectQuiet();

    await press(control, 'x{Backspace}{Tab}');
    expectInvalid();
    control.form!.reset();
    await nextTask();
    expectQuiet();

    await press(control, '{Enter}');
    expect(output.textContent).toBe(initialStatus);
    expectInvalid();

    await press(control, value);
    expectQuiet();
    await userEvent.keyboard('{Enter}');
    expect(output.textContent).toBe(status);
  });
}

test('the recipes page applies and clears a server error by keyboard without the library', async () => {
  const page = await loadRecipesPage();
  const email = query<HTMLInputElement>(page, '#recipe-form-email-control');
  const error = query<HTMLElement>(page, '#recipe-form-email-error');
  const status = query<HTMLOutputElement>(page, '[data-form-recipe] output');

  await press(email, 'person@example.com');
  await press(query<HTMLButtonElement>(page, '[data-simulate-server-error]'), '{Enter}');
  expect(error.hidden).toBe(false);
  expect(error.textContent).toBe('This email is already registered.');
  expect(email.getAttribute('aria-invalid')).toBe('true');
  expect(email.matches(':user-invalid')).toBe(true);

  await press(email, '{Enter}');
  expect(status.textContent).toBe('Server error applied; submission is blocked.');

  await press(query<HTMLButtonElement>(page, '[data-clear-server-error]'), '{Enter}');
  expect(error.hidden).toBe(true);
  expect(email.hasAttribute('aria-invalid')).toBe(false);
  await press(email, '{Enter}');
  expect(status.textContent).toBe('Submitted work email: person@example.com');
});

test('the recipes page published server error sequence exposes and clears a prefilled field', async () => {
  const page = await loadRecipesPage();
  const email = query<HTMLInputElement>(page, '#recipe-form-email-control');
  const error = query<HTMLElement>(page, '#recipe-form-email-error');
  const description = email.getAttribute('aria-describedby');
  email.defaultValue = 'person@example.com';

  // Run the note's code exactly as the page publishes it.
  const [apply, report, clear, resync] = [
    ...query(page, '[data-recipe="form"] .recipe-note').querySelectorAll('code'),
  ].map((code) => code.textContent!);
  const run = (...statements: Array<string | undefined>) =>
    new Function('email', statements.join(';\n'))(email);

  run(apply, report);
  expect(error.hidden).toBe(false);
  expect(email.getAttribute('aria-invalid')).toBe('true');

  run(clear, resync);
  expect(email.validity.valid).toBe(true);
  expect(error.hidden).toBe(true);
  expect(email.hasAttribute('aria-invalid')).toBe(false);
  expect(email.getAttribute('aria-describedby')).toBe(description);
});

test('Button recipe keeps Enter and Space on type="button" inside a form from submitting', async () => {
  const recipe = mountButtonRecipe();

  expect(recipe.actionButton.getAttribute('type')).toBe('button');
  expect(recipe.submitButton.getAttribute('type')).toBe('submit');
  expect(recipe.actionButton.closest('form')).toBe(recipe.form);

  const actionAx = await waitForAxNode(
    (node) => node.role?.value === 'button' && node.name?.value === 'Run action',
    'the Run action button',
  );
  expect(actionAx.role?.value).toBe('button');
  expect(actionAx.name?.value).toBe('Run action');

  await userEvent.click(recipe.actionButton);
  expect(recipe.actionCount()).toBe(1);
  expect(recipe.submissionCount()).toBe(0);

  recipe.actionButton.focus();
  expect(document.activeElement).toBe(recipe.actionButton);
  await userEvent.keyboard('{Enter}');
  expect(recipe.actionCount()).toBe(2);
  expect(recipe.submissionCount()).toBe(0);

  await userEvent.keyboard(' ');
  expect(recipe.actionCount()).toBe(3);
  expect(recipe.submissionCount()).toBe(0);
  expect(recipe.actionStatus.textContent).toContain('Actions: 3 · Submissions: 0');

  // Confirm the surrounding form's submit path is live for explicit submits.
  await userEvent.click(recipe.submitButton);
  expect(recipe.submissionCount()).toBe(1);
  expect(recipe.actionCount()).toBe(3);
  expect(recipe.actionStatus.textContent).toContain('Actions: 3 · Submissions: 1');
});

test('Button recipe keeps a loading button focusable, unavailable and guarded while aria-disabled', async () => {
  const recipe = mountButtonRecipe();

  const initialAx = await waitForAxNode(
    (node) => node.role?.value === 'button' && node.name?.value === 'Save changes',
    'the Save changes loading button',
  );
  expect(axProperty(initialAx, 'disabled')).not.toBe(true);

  recipe.loadingButton.focus();
  expect(document.activeElement).toBe(recipe.loadingButton);
  await userEvent.keyboard('{Enter}');

  expect(recipe.requestCount()).toBe(1);
  expect(recipe.loadingButton.getAttribute('aria-disabled')).toBe('true');
  expect(recipe.loadingLabel.textContent).toBe('Saving…');
  expect(recipe.loadingStatus.textContent).toBe('Loading request 1');
  expect(document.activeElement).toBe(recipe.loadingButton);

  const loadingAx = await waitForAxNode(
    (node) => node.role?.value === 'button' && node.name?.value === 'Saving…',
    'the aria-disabled loading button',
  );
  expect(loadingAx.role?.value).toBe('button');
  expect(loadingAx.name?.value).toBe('Saving…');
  expect(axProperty(loadingAx, 'disabled')).toBe(true);
  expect(axProperty(loadingAx, 'focusable')).toBe(true);

  // Playwright's actionability check treats aria-disabled as disabled; force the
  // pointer click so the activated button reaches the author's click guard.
  await userEvent.click(recipe.loadingButton, { force: true });
  await userEvent.keyboard('{Enter}');
  await userEvent.keyboard(' ');
  expect(recipe.requestCount()).toBe(1);
  expect(recipe.loadingStatus.textContent).toBe('Loading request 1');
  expect(recipe.loadingButton.getAttribute('aria-disabled')).toBe('true');
  expect(document.activeElement).toBe(recipe.loadingButton);

  await userEvent.click(recipe.resetButton);
  expect(recipe.loadingButton.hasAttribute('aria-disabled')).toBe(false);
  expect(recipe.loadingLabel.textContent).toBe('Save changes');
  expect(recipe.loadingStatus.textContent).toBe('Idle');

  recipe.loadingButton.focus();
  await userEvent.keyboard('{Enter}');
  expect(recipe.requestCount()).toBe(2);
});

// Run the snippet exactly as the Field docs publish it, against the example markup.
function bindPublishedSnippet(root: ParentNode) {
  const docs = fieldStories.parameters.docs.description.component;
  const script = /```js\n([\s\S]*?)\n```/.exec(docs)?.[1];
  if (!script) throw new Error('The Field docs publish no script.');
  new Function('document', script)(root);
}

for (const { bind, ...recipe } of [
  { ...INPUT_RECIPE, bind: bindFieldPatterns },
  { ...FIELD_RECIPE, bind: bindFieldPatterns },
  { ...FIELD_RECIPE, name: 'Field published snippet', bind: bindPublishedSnippet },
]) {
  test(`${recipe.name} recipe stays quiet on load and exposes the error in the description only after an edited blur while visible`, async () => {
    const fixture = mountFieldRecipe(recipe.options, bind);
    const { control, description, error, neutral } = fixture;
    const label = recipe.options.label;
    const descriptionText = recipe.options.description;
    const errorText = recipe.options.errorMessage;

    expect(error.hidden).toBe(true);
    expect(control.matches(':user-invalid')).toBe(false);
    expect(control.matches(':user-valid')).toBe(false);
    expect(control.hasAttribute('aria-invalid')).toBe(false);
    expect(control.getAttribute('aria-describedby')).toBe(description.id);
    expect(getComputedStyle(control).borderTopColor).toBe('rgb(100, 116, 139)');

    let textboxAx = await waitForAxNode(
      (node) => node.role?.value === 'textbox' && node.name?.value === label,
      `the ${recipe.name} recipe textbox`,
    );
    expect(textboxAx.role?.value).toBe('textbox');
    expect(textboxAx.name?.value).toBe(label);
    expect(textboxAx.description?.value).toBe(descriptionText);
    expect(textboxAx.description?.value).not.toContain(errorText);
    expect(axProperty(textboxAx, 'invalid')).toBe('false');

    // Interact, clear the required control, and leave it: it is empty and :user-invalid.
    await userEvent.click(control);
    expect(document.activeElement).toBe(control);
    expect(control.matches(':user-invalid')).toBe(false);
    await userEvent.type(control, 'x');
    await userEvent.keyboard('{Backspace}');
    expect(control.value).toBe('');
    await userEvent.click(neutral);
    expect(document.activeElement).toBe(neutral);

    expect(control.matches(':user-invalid')).toBe(true);
    expect(control.matches(':user-valid')).toBe(false);
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe(errorText);
    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(control.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([
      description.id,
      error.id,
    ]);
    expect(getComputedStyle(control).borderTopColor).toBe('rgb(185, 28, 28)');

    textboxAx = await waitForAxNode(
      (node) =>
        node.role?.value === 'textbox' &&
        node.name?.value === label &&
        axProperty(node, 'invalid') === 'true' &&
        (node.description?.value ?? '').includes(errorText),
      `the invalid ${recipe.name} recipe textbox with its error description`,
    );
    expect(textboxAx.description?.value).toContain(descriptionText);
    expect(textboxAx.description?.value).toContain(errorText);
    expect(axProperty(textboxAx, 'invalid')).toBe('true');

    // Entering a valid value hides the error and removes it from the description.
    await userEvent.click(control);
    await userEvent.type(control, recipe.validValue);
    expect(control.matches(':user-valid')).toBe(true);
    expect(control.matches(':user-invalid')).toBe(false);
    expect(error.hidden).toBe(true);
    expect(control.hasAttribute('aria-invalid')).toBe(false);
    expect(control.getAttribute('aria-describedby')).toBe(description.id);
    expect(getComputedStyle(control).borderTopColor).toBe('rgb(21, 128, 61)');

    textboxAx = await waitForAxNode(
      (node) =>
        node.role?.value === 'textbox' &&
        node.name?.value === label &&
        axProperty(node, 'invalid') === 'false' &&
        node.description?.value === descriptionText,
      `the valid ${recipe.name} recipe textbox without the error description`,
    );
    expect(textboxAx.description?.value).toBe(descriptionText);
    expect(textboxAx.description?.value).not.toContain(errorText);
  });

  test(`${recipe.name} recipe stays quiet when an untouched control loses focus`, async () => {
    const { control, description, error } = mountFieldRecipe(recipe.options, bind);

    control.focus();
    expect(document.activeElement).toBe(control);
    await userEvent.tab();
    expect(document.activeElement).not.toBe(control);

    expect(control.matches(':invalid')).toBe(true);
    expect(control.matches(':user-invalid')).toBe(false);
    expect(error.hidden).toBe(true);
    expect(control.hasAttribute('aria-invalid')).toBe(false);
    expect(control.getAttribute('aria-describedby')).toBe(description.id);

    const textboxAx = await waitForAxNode(
      (node) => node.role?.value === 'textbox' && node.name?.value === recipe.options.label,
      `the untouched ${recipe.name} recipe textbox`,
    );
    expect(textboxAx.description?.value).toBe(recipe.options.description);
    expect(axProperty(textboxAx, 'invalid')).toBe('false');
  });

  test(`${recipe.name} recipe blocks submission and marks a required empty control :user-invalid with the error in its description`, async () => {
    const fixture = mountFieldRecipe(recipe.options, bind);
    const { control, description, error, submitButton, status } = fixture;
    const label = recipe.options.label;
    const descriptionText = recipe.options.description;
    const errorText = recipe.options.errorMessage;

    expect(error.hidden).toBe(true);
    expect(status.textContent).toBe(recipe.options.initialStatus);

    await userEvent.click(submitButton);
    expect(fixture.submissionCount()).toBe(0);
    expect(status.textContent).toBe(recipe.options.initialStatus);
    expect(control.matches(':user-invalid')).toBe(true);
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe(errorText);
    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(control.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([
      description.id,
      error.id,
    ]);

    const invalidAx = await waitForAxNode(
      (node) =>
        node.role?.value === 'textbox' &&
        node.name?.value === label &&
        axProperty(node, 'invalid') === 'true' &&
        (node.description?.value ?? '').includes(errorText),
      `the submitted ${recipe.name} recipe textbox with its error description`,
    );
    expect(invalidAx.description?.value).toContain(descriptionText);
    expect(invalidAx.description?.value).toContain(errorText);

    await userEvent.click(control);
    await userEvent.type(control, recipe.validValue);
    await userEvent.click(submitButton);
    expect(fixture.submissionCount()).toBe(1);
    expect(status.textContent).toContain(recipe.validValue);
    expect(error.hidden).toBe(true);
    expect(control.hasAttribute('aria-invalid')).toBe(false);
  });
}

test('Fieldset recipe disables every native and library-wrapped control through fieldset[disabled]', async () => {
  const recipe = mountFieldsetRecipe();
  const controls = [recipe.company, recipe.taxId, recipe.receipts, recipe.invoiceCopy];

  for (const control of controls) {
    expect(control.matches(':disabled')).toBe(false);
  }

  recipe.toggle.focus();
  await userEvent.keyboard(' ');
  expect(recipe.toggle.checked).toBe(true);
  expect(recipe.fieldset.disabled).toBe(true);

  for (const control of controls) {
    expect(control.matches(':disabled')).toBe(true);
    control.focus();
    expect(document.activeElement).not.toBe(control);
  }

  const companyAx = await waitForAxNode(
    (node) => node.role?.value === 'textbox' && node.name?.value === 'Company name',
    'the disabled Company name input',
  );
  expect(axProperty(companyAx, 'disabled')).toBe(true);

  const receiptsAx = await waitForAxNode(
    (node) => node.role?.value === 'checkbox' && node.name?.value === 'Email receipts',
    'the disabled Email receipts checkbox',
  );
  expect(axProperty(receiptsAx, 'disabled')).toBe(true);

  const invoiceCopyAx = await waitForAxNode(
    (node) => node.role?.value === 'checkbox' && node.name?.value === 'Send invoice copies',
    'the disabled library-wrapped invoice copy checkbox',
  );
  expect(axProperty(invoiceCopyAx, 'disabled')).toBe(true);

  recipe.receipts.click();
  await userEvent.click(recipe.receipts, { force: true });
  expect(recipe.toggle.checked).toBe(true);
  expect(recipe.company.value).toBe('');
  expect(recipe.receipts.checked).toBe(false);
  expect(recipe.invoiceCopy.checked).toBe(false);

  // Re-enable the group and confirm the controls are operable again.
  await userEvent.click(recipe.toggle);
  expect(recipe.toggle.checked).toBe(false);
  expect(recipe.fieldset.disabled).toBe(false);
  for (const control of controls) {
    expect(control.matches(':disabled')).toBe(false);
  }
  await userEvent.click(recipe.company);
  await userEvent.type(recipe.company, 'Acme');
  expect(recipe.company.value).toBe('Acme');
  await userEvent.click(recipe.receipts);
  expect(recipe.receipts.checked).toBe(true);
});

test('Library form controls submit, reset, follow labels and fieldset[disabled] together in one native form', async () => {
  const recipe = mountNativeFormControlsRecipe();
  const {
    form,
    fieldset,
    submitButton,
    resetButton,
    newsletterInput,
    updatesInput,
    emailInput,
    smsInput,
    freeInput,
    proInput,
    checkboxHost,
    switchHost,
    emailHost,
    smsHost,
    checkboxGroup,
    radioGroup,
    newsletterLabel,
    updatesLabel,
    emailLabel,
    smsLabel,
    freeLabel,
    proLabel,
    countryInput,
    queryInput,
    comboboxHost,
    countryLabel,
    queryLabel,
  } = recipe;
  const inputs = [
    newsletterInput,
    updatesInput,
    emailInput,
    smsInput,
    freeInput,
    proInput,
    countryInput,
    queryInput,
  ];
  const surfaces = () =>
    Array.from(form.querySelectorAll('[popover]'), (surface) => surface.matches(':popover-open'));

  expect(checkboxHost.matches(':state(checked)')).toBe(true);
  expect(switchHost.checked).toBe(false);
  expect(emailHost.matches(':state(checked)')).toBe(true);
  expect(smsHost.matches(':state(checked)')).toBe(false);
  expect(checkboxGroup.value).toEqual(['email']);
  expect(radioGroup.value).toBe('free');
  expect(Array.from(new FormData(form).entries())).toEqual([
    ['newsletter', 'yes'],
    ['channels', 'email'],
    ['plan', 'free'],
    ['country', 'ca'],
    ['query', 'red'],
  ]);

  // Every author label toggles or selects its native control and host state follows.
  await userEvent.click(newsletterLabel);
  expect(newsletterInput.checked).toBe(false);
  expect(checkboxHost.checked).toBe(false);
  expect(checkboxHost.matches(':state(checked)')).toBe(false);

  await userEvent.click(updatesLabel);
  expect(updatesInput.checked).toBe(true);
  expect(switchHost.checked).toBe(true);
  expect(switchHost.matches(':state(checked)')).toBe(true);

  await userEvent.click(smsLabel);
  expect(smsInput.checked).toBe(true);
  expect(smsHost.matches(':state(checked)')).toBe(true);
  expect(checkboxGroup.value).toEqual(['email', 'sms']);

  await userEvent.click(emailLabel);
  expect(emailInput.checked).toBe(false);
  expect(emailHost.matches(':state(checked)')).toBe(false);
  expect(checkboxGroup.value).toEqual(['sms']);

  await userEvent.click(proLabel);
  expect(proInput.checked).toBe(true);
  expect(freeInput.checked).toBe(false);
  expect(radioGroup.value).toBe('pro');

  await userEvent.click(freeLabel);
  expect(freeInput.checked).toBe(true);
  expect(proInput.checked).toBe(false);
  expect(radioGroup.value).toBe('free');

  // A label focuses the text input inside its host, and the host follows what is picked there.
  await userEvent.click(countryLabel);
  expect(document.activeElement).toBe(countryInput);
  await userEvent.click(query(comboboxHost, '[data-value="mx"]'));
  expect(new FormData(form).get('country')).toBe('mx');

  await userEvent.click(queryLabel);
  expect(document.activeElement).toBe(queryInput);
  await userEvent.fill(queryInput, 'black');
  expect(new FormData(form).get('query')).toBe('black');

  // Submission contains exactly the checked native inputs, with no host duplicates.
  await userEvent.click(submitButton);
  expect(recipe.submissionCount()).toBe(1);
  expect(recipe.lastSubmission()).toEqual([
    ['updates', 'on'],
    ['channels', 'sms'],
    ['plan', 'free'],
    ['country', 'mx'],
    ['query', 'black'],
  ]);

  // Reset restores native defaults and every host state follows.
  await userEvent.click(resetButton);
  await nextTask();
  expect(newsletterInput.checked).toBe(true);
  expect(checkboxHost.checked).toBe(true);
  expect(checkboxHost.matches(':state(checked)')).toBe(true);
  expect(updatesInput.checked).toBe(false);
  expect(switchHost.checked).toBe(false);
  expect(switchHost.matches(':state(checked)')).toBe(false);
  expect(emailInput.checked).toBe(true);
  expect(emailHost.matches(':state(checked)')).toBe(true);
  expect(smsInput.checked).toBe(false);
  expect(smsHost.matches(':state(checked)')).toBe(false);
  expect(checkboxGroup.value).toEqual(['email']);
  expect(freeInput.checked).toBe(true);
  expect(proInput.checked).toBe(false);
  expect(radioGroup.value).toBe('free');
  expect(queryInput.value).toBe('red');
  expect(surfaces()).toEqual([false, false]);
  expect(Array.from(new FormData(form).entries())).toEqual([
    ['newsletter', 'yes'],
    ['channels', 'email'],
    ['plan', 'free'],
    ['country', 'ca'],
    ['query', 'red'],
  ]);

  // A disabled fieldset disables every native input and makes labels inert.
  fieldset.disabled = true;
  for (const input of inputs) {
    expect(input.matches(':disabled')).toBe(true);
  }
  // Playwright treats labels for disabled controls as disabled; force the
  // pointer clicks so they reach the labels and must remain inert.
  await userEvent.click(newsletterLabel, { force: true });
  await userEvent.click(updatesLabel, { force: true });
  await userEvent.click(emailLabel, { force: true });
  await userEvent.click(smsLabel, { force: true });
  await userEvent.click(freeLabel, { force: true });
  await userEvent.click(proLabel, { force: true });
  await userEvent.click(countryLabel, { force: true });
  await userEvent.click(queryLabel, { force: true });
  expect(comboboxHost.matches(':disabled')).toBe(true);
  expect(document.activeElement).not.toBe(countryInput);
  expect(document.activeElement).not.toBe(queryInput);
  expect(surfaces()).toEqual([false, false]);
  expect(queryInput.value).toBe('red');
  expect(newsletterInput.checked).toBe(true);
  expect(checkboxHost.checked).toBe(true);
  expect(updatesInput.checked).toBe(false);
  expect(switchHost.checked).toBe(false);
  expect(emailInput.checked).toBe(true);
  expect(smsInput.checked).toBe(false);
  expect(checkboxGroup.value).toEqual(['email']);
  expect(freeInput.checked).toBe(true);
  expect(proInput.checked).toBe(false);
  expect(radioGroup.value).toBe('free');

  await userEvent.click(submitButton);
  expect(recipe.submissionCount()).toBe(2);
  expect(recipe.lastSubmission()).toEqual([]);

  // Re-enabling the fieldset restores label activation for every control.
  fieldset.disabled = false;
  for (const input of inputs) {
    expect(input.matches(':disabled')).toBe(false);
  }
  await userEvent.click(newsletterLabel);
  expect(newsletterInput.checked).toBe(false);
  expect(checkboxHost.checked).toBe(false);
  await userEvent.click(updatesLabel);
  expect(updatesInput.checked).toBe(true);
  expect(switchHost.checked).toBe(true);
  await userEvent.click(smsLabel);
  expect(smsInput.checked).toBe(true);
  expect(checkboxGroup.value).toEqual(['email', 'sms']);
  await userEvent.click(proLabel);
  expect(proInput.checked).toBe(true);
  expect(freeInput.checked).toBe(false);
  expect(radioGroup.value).toBe('pro');
  await userEvent.click(countryLabel);
  expect(document.activeElement).toBe(countryInput);
  await userEvent.click(queryLabel);
  expect(document.activeElement).toBe(queryInput);
});

test('Form recipe round-trips a server error through setCustomValidity() and reportValidity()', async () => {
  const recipe = mountFormRecipe();
  const { email, description, error, status, submitButton, simulate, clear } = recipe;
  const descriptionText = 'We only use this address for receipts.';
  const serverMessage = 'This email is already registered.';

  expect(error.hidden).toBe(true);
  await userEvent.click(submitButton);
  expect(recipe.submissionCount()).toBe(0);
  expect(email.matches(':user-invalid')).toBe(true);
  expect(error.hidden).toBe(false);

  await userEvent.click(email);
  await userEvent.type(email, 'person@example.com');
  expect(error.hidden).toBe(true);
  expect(email.validity.valid).toBe(true);

  await userEvent.click(simulate);
  expect(status.textContent).toBe('Server error applied; submission is blocked.');
  expect(email.validity.customError).toBe(true);
  expect(email.validity.valid).toBe(false);
  expect(email.validationMessage).toBe(serverMessage);
  expect(email.matches(':user-invalid')).toBe(true);
  expect(error.hidden).toBe(false);
  expect(error.textContent).toBe(serverMessage);
  expect(email.getAttribute('aria-invalid')).toBe('true');
  expect(email.getAttribute('aria-describedby')?.split(/\s+/)).toEqual([
    description.id,
    error.id,
  ]);

  const serverErrorAx = await waitForAxNode(
    (node) =>
      node.role?.value === 'textbox' &&
      node.name?.value === 'Work email' &&
      axProperty(node, 'invalid') === 'true' &&
      (node.description?.value ?? '').includes(serverMessage),
    'the server-invalid Work email textbox',
  );
  expect(serverErrorAx.description?.value).toContain(descriptionText);
  expect(serverErrorAx.description?.value).toContain(serverMessage);

  await userEvent.click(submitButton);
  expect(recipe.submissionCount()).toBe(0);
  expect(status.textContent).toBe('Server error applied; submission is blocked.');
  expect(email.matches(':user-invalid')).toBe(true);

  await userEvent.click(clear);
  expect(status.textContent).toBe('Server error cleared.');
  expect(email.validity.customError).toBe(false);
  expect(email.validity.valid).toBe(true);
  expect(email.validationMessage).toBe('');
  expect(email.matches(':user-invalid')).toBe(false);
  expect(email.matches(':user-valid')).toBe(true);
  expect(error.hidden).toBe(true);
  expect(email.hasAttribute('aria-invalid')).toBe(false);
  expect(email.getAttribute('aria-describedby')).toBe(description.id);

  const clearedAx = await waitForAxNode(
    (node) =>
      node.role?.value === 'textbox' &&
      node.name?.value === 'Work email' &&
      axProperty(node, 'invalid') === 'false' &&
      node.description?.value === descriptionText,
    'the cleared Work email textbox without the server error description',
  );
  expect(clearedAx.description?.value).toBe(descriptionText);
  expect(clearedAx.description?.value).not.toContain(serverMessage);

  await userEvent.click(submitButton);
  expect(recipe.submissionCount()).toBe(1);
  expect(status.textContent).toBe('Submitted work email: person@example.com');
});

// The examples page carries its own copy of the field script, so run that source too.
function bindPageFieldPatterns(root: ParentNode) {
  const script = recipesPage.slice(
    recipesPage.indexOf('// Input, Field and Form recipes:'),
    recipesPage.indexOf('// Input recipe form status'),
  );
  new Function('document', script)(root);
}

// The published snippet selects the Field example's IDs, so its form is built with them.
for (const [source, bind, id] of [
  ['shared module', bindFieldPatterns, undefined],
  ['examples page', bindPageFieldPatterns, undefined],
  ['published snippet', bindPublishedSnippet, FIELD_RECIPE.options.id],
] as const) {
  for (const value of ['', 'person@example.com']) {
    test(`Form recipe (${source}) keeps a first server error visible until cleared with ${value ? 'a prefilled' : 'an empty'} value`, async () => {
      const { email, description, error, simulate, clear } = mountFormRecipe(bind, value, id);
      const expectExposed = () => {
        expect(error.hidden).toBe(false);
        expect(error.textContent).toBe('This email is already registered.');
        expect(email.getAttribute('aria-invalid')).toBe('true');
        expect(email.getAttribute('aria-describedby')).toBe(`${description.id} ${error.id}`);
      };

      await userEvent.click(simulate);
      expect(email.matches(':user-invalid')).toBe(false);
      expectExposed();

      await userEvent.tab();
      expect(document.activeElement).not.toBe(email);
      expect(email.matches(':user-invalid')).toBe(false);
      expectExposed();

      await userEvent.click(clear);
      expect(error.hidden).toBe(true);
      expect(email.hasAttribute('aria-invalid')).toBe(false);
      expect(email.getAttribute('aria-describedby')).toBe(description.id);
    });
  }

  test(`Form recipe (${source}) resynchronizes after reset`, async () => {
    const { form, email, description, error, submitButton, simulate } = mountFormRecipe(bind, '', id);

    await userEvent.click(submitButton);
    expect(error.hidden).toBe(false);
    form.reset();
    await nextTask();
    expect(email.matches(':user-invalid')).toBe(false);
    expect(error.hidden).toBe(true);
    expect(email.hasAttribute('aria-invalid')).toBe(false);
    expect(email.getAttribute('aria-describedby')).toBe(description.id);

    // Reset does not clear a custom validity message, so a reported one stays.
    await userEvent.click(simulate);
    form.reset();
    await nextTask();
    expect(email.validity.customError).toBe(true);
    expect(error.hidden).toBe(false);
    expect(email.getAttribute('aria-invalid')).toBe('true');
  });
}
test('Separator recipe exposes horizontal and vertical separator roles and is not a focus stop', async () => {
  const recipe = mountSeparatorRecipe();
  const { horizontal, vertical, lead, trail } = recipe;

  expect(horizontal.tabIndex).toBeLessThan(0);
  expect(vertical.tabIndex).toBeLessThan(0);
  expect(horizontal.hasAttribute('tabindex')).toBe(false);
  expect(vertical.hasAttribute('tabindex')).toBe(false);
  horizontal.focus();
  expect(document.activeElement).not.toBe(horizontal);
  vertical.focus();
  expect(document.activeElement).not.toBe(vertical);

  lead.focus();
  expect(document.activeElement).toBe(lead);
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement).toBe(trail);
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(document.activeElement).toBe(lead);

  const separators = (await getAxNodes()).filter((node) => node.role?.value === 'separator');
  expect(separators).toHaveLength(2);

  const horizontalAx = separators.find(
    (node) => axProperty(node, 'orientation') === 'horizontal',
  );
  const verticalAx = separators.find((node) => axProperty(node, 'orientation') === 'vertical');
  expect(horizontalAx, 'the horizontal separator should expose orientation horizontal').toBeDefined();
  expect(verticalAx, 'the vertical separator should expose orientation vertical').toBeDefined();
  expect(horizontalAx?.role?.value).toBe('separator');
  expect(verticalAx?.role?.value).toBe('separator');
  expect(axProperty(horizontalAx!, 'focusable')).not.toBe(true);
  expect(axProperty(verticalAx!, 'focusable')).not.toBe(true);
});

function mountStory(story: { render: () => HTMLElement }): HTMLElement {
  return appendToBody(story.render());
}

// Run the snippet exactly as the docs publish it and return the function it declares.
function publishedSetter(
  stories: typeof meterStories | typeof progressStories,
  name: string,
  root: ParentNode,
): (value: number) => void {
  const script = /```js\n([\s\S]*?)\n```/.exec(stories.parameters.docs.description.component)?.[1];
  if (!script) throw new Error(`The docs publish no ${name} script.`);
  return new Function('document', `${script}\nreturn ${name}`)(root);
}

// Meter values come back as single-precision floats.
function rangeAx(node: AXNodeLike) {
  return {
    value: node.value?.value,
    min: axProperty(node, 'valuemin'),
    max: axProperty(node, 'valuemax'),
  };
}

const isMeter = (name: string) => (node: AXNodeLike) =>
  node.role?.value === 'meter' && node.name?.value === name;
const isProgressBar = (node: AXNodeLike) =>
  node.role?.value === 'progressbar' && node.name?.value === 'Upload report';

// Computed style does not report these UA pseudo-elements, so read painted pixels
// along the middle row, at fractions of the element's width.
async function paintedColors(element: Element, ...fractions: number[]): Promise<string[]> {
  const base64 = await page.screenshot({ element, save: false });
  const image = new Image();
  image.src = `data:image/png;base64,${base64}`;
  await image.decode();
  const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
  context.drawImage(image, 0, 0);
  return fractions.map((fraction) => {
    const x = Math.round(image.width * fraction);
    return context.getImageData(x, Math.floor(image.height / 2), 1, 1).data.slice(0, 3).join();
  });
}

test('Meter recipe exposes a labeled meter with its value and range and is not a focus stop', async () => {
  const recipe = mountStory(meterStories);
  const meter = query<HTMLMeterElement>(recipe, '#recipe-meter-storage');

  const ax = await waitForAxNode(isMeter('Storage used'), 'the Storage used meter');
  expect(rangeAx(ax)).toEqual({ value: expect.closeTo(0.6), min: 0, max: 1 });
  expect(axProperty(ax, 'focusable')).not.toBe(true);
  // The CDP tree omits author aria-valuetext, so only the attribute is checked here.
  expect(meter.getAttribute('aria-valuetext')).toBe('6 GB of 10 GB used');
  expect(meter.nextElementSibling?.textContent).toBe('6 GB of 10 GB used');

  expect(meter.hasAttribute('tabindex')).toBe(false);
  meter.focus();
  expect(document.activeElement).not.toBe(meter);
  await userEvent.tab();
  expect(document.activeElement).toBe(query(recipe, '#recipe-meter-reading'));
});

test('Meter recipe changes from the optimum to the suboptimum rendering by setting value alone', async () => {
  const meter = query<HTMLMeterElement>(mountStory(meterStories), '#recipe-meter-humidity');

  expect(await paintedColors(meter, 0.1)).toEqual(['21,128,61']);
  meter.value = 80;
  expect(meter.value).toBeGreaterThan(meter.high);
  expect(await paintedColors(meter, 0.1)).toEqual(['180,83,9']);
});

test('Meter recipe published script keeps the value, visible text and aria-valuetext in sync', async () => {
  const recipe = mountStory(meterStories);
  const meter = query<HTMLMeterElement>(recipe, '#recipe-meter-humidity');

  publishedSetter(meterStories, 'setHumidity', recipe)(70);

  expect(meter.value).toBe(70);
  expect(meter.getAttribute('aria-valuetext')).toBe('70% relative humidity');
  expect(meter.nextElementSibling?.textContent).toBe('70% relative humidity');
  const ax = await waitForAxNode(
    (node) => isMeter('Room humidity')(node) && node.value?.value === 70,
    'the updated Room humidity meter',
  );
  expect(rangeAx(ax)).toEqual({ value: 70, min: 0, max: 100 });
});

test('Progress recipe moves from indeterminate to a named 30 percent progress bar', async () => {
  const recipe = mountStory(progressStories);
  const progress = query<HTMLProgressElement>(recipe, 'progress');

  expect(progress.matches(':indeterminate')).toBe(true);
  const indeterminate = await waitForAxNode(isProgressBar, 'the indeterminate progress bar');
  expect(indeterminate.value).toBeUndefined();
  const fill = '15,118,110';
  const track = '226,232,240';
  const across = Array.from({ length: 19 }, (_, index) => (index + 1) / 20);
  // Stripes: the fill color shows up on both sides of the track color.
  const striped = await paintedColors(progress, ...across);
  expect(striped.slice(0, 9)).toContain(fill);
  expect(striped.slice(10)).toContain(fill);
  expect(striped).toContain(track);

  progress.setAttribute('value', '30');

  expect(progress.matches(':indeterminate')).toBe(false);
  expect(await paintedColors(progress, 0.1, 0.2, 0.5, 0.9)).toEqual([fill, fill, track, track]);
  const ax = await waitForAxNode(
    (node) => isProgressBar(node) && node.value?.value === 30,
    'the progress bar at 30 percent',
  );
  expect(rangeAx(ax)).toEqual({ value: 30, min: 0, max: 100 });
});

test('Progress recipe published script reports 100 percent and clears the busy area', async () => {
  const recipe = mountStory(progressStories);
  const progress = query<HTMLProgressElement>(recipe, 'progress');
  const status = query<HTMLOutputElement>(recipe, 'output');
  const files = query<HTMLElement>(recipe, '#recipe-progress-files');
  const setProgress = publishedSetter(progressStories, 'setProgress', recipe);
  const isBusy = (node: AXNodeLike) => Boolean(axProperty(node, 'busy'));

  expect(files.getAttribute('aria-busy')).toBe('true');
  await waitForAxNode(isBusy, 'the busy area');

  setProgress(progress.max);

  expect(status.textContent).toBe('Upload complete');
  expect(progress.getAttribute('aria-valuetext')).toBe('Upload complete');
  expect(files.hasAttribute('aria-busy')).toBe(false);
  const ax = await waitForAxNode(
    (node) => isProgressBar(node) && node.value?.value === 100,
    'the finished progress bar',
  );
  expect(rangeAx(ax)).toEqual({ value: 100, min: 0, max: 100 });
  expect((await getAxNodes()).filter(isBusy)).toEqual([]);
});

test('Progress recipe buttons drop the stale aria-valuetext on restart', async () => {
  const recipe = mountStory(progressStories);
  const progress = query<HTMLProgressElement>(recipe, 'progress');

  await userEvent.click(query(recipe, '[data-advance]'));
  expect(progress.getAttribute('aria-valuetext')).toBe('Uploading: 30%');
  await userEvent.click(query(recipe, '[data-restart]'));
  expect(progress.matches(':indeterminate')).toBe(true);
  expect(progress.hasAttribute('aria-valuetext')).toBe(false);
});

test('the recipes page runs Meter and Progress without the library', async () => {
  const doc = await loadRecipesPage();
  const storage = query<HTMLMeterElement>(doc, '#recipe-meter-storage');
  const humidity = query<HTMLMeterElement>(doc, '#recipe-meter-humidity');
  const reading = query<HTMLInputElement>(doc, '#recipe-meter-reading');
  const progress = query<HTMLProgressElement>(doc, '#recipe-progress-upload');
  const files = query<HTMLElement>(doc, '#recipe-progress-files');

  const meterAx = await waitForAxNode(isMeter('Storage used'), 'the page meter', getPageFrameId);
  expect(rangeAx(meterAx)).toEqual({ value: expect.closeTo(0.6), min: 0, max: 1 });
  expect(storage.getAttribute('aria-valuetext')).toBe('6 GB of 10 GB used');

  await press(reading, '{ArrowRight}');
  expect(humidity.value).toBe(46);
  expect(humidity.getAttribute('aria-valuetext')).toBe('46% relative humidity');

  expect(progress.matches(':indeterminate')).toBe(true);
  await waitForAxNode(isProgressBar, 'the page progress bar', getPageFrameId);

  const advance = query<HTMLButtonElement>(doc, '[data-advance-progress]');
  await press(advance, '{Enter}');
  expect(progress.value).toBe(30);
  expect(progress.getAttribute('aria-valuetext')).toBe('Uploading: 30%');
  for (let step = 0; step < 3; step += 1) await press(advance, '{Enter}');
  expect(progress.value).toBe(100);
  expect(files.hasAttribute('aria-busy')).toBe(false);

  await press(query<HTMLButtonElement>(doc, '[data-restart-progress]'), '{Enter}');
  expect(progress.matches(':indeterminate')).toBe(true);
  expect(progress.hasAttribute('aria-valuetext')).toBe(false);
  expect(files.getAttribute('aria-busy')).toBe('true');
});

// The story and the examples page each carry a copy of the Select markup, so run both.
const SELECT_SOURCES = [
  {
    source: 'story',
    mount: async (): Promise<ParentNode> => mountStory(selectStories),
    findFrameId: getTestFrameId,
  },
  {
    source: 'examples page',
    mount: async (): Promise<ParentNode> => loadRecipesPage(),
    findFrameId: getPageFrameId,
  },
];

for (const { source, mount, findFrameId } of SELECT_SOURCES) {
  const mountSelect = async () => {
    const root = await mount();
    const select = query<HTMLSelectElement>(root, '#recipe-select-fruit');
    const events: string[] = [];
    for (const type of ['input', 'change']) select.addEventListener(type, () => events.push(type));
    return {
      doc: select.ownerDocument,
      form: select.form!,
      select,
      mirror: query<HTMLElement>(select, 'selectedcontent'),
      placeholder: query<HTMLOptionElement>(select, 'option[value=""]'),
      lemon: query<HTMLOptionElement>(select, 'option[value="lemon"]'),
      status: query<HTMLOutputElement>(select.form!, 'output'),
      submit: query<HTMLButtonElement>(select.form!, 'button[type="submit"]'),
      reset: query<HTMLButtonElement>(select.form!, 'button[type="reset"]'),
      events,
    };
  };

  // From the placeholder, ArrowDown reaches Lemon.
  const chooseLemon = async (select: HTMLSelectElement) => {
    await press(select, '{Enter}');
    await expect.poll(() => select.matches(':open')).toBe(true);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect.poll(() => select.matches(':open')).toBe(false);
  };

  const fruitAx = (value: string, expanded: boolean) =>
    waitForAxNode(
      (node) =>
        node.role?.value === 'combobox' &&
        node.name?.value === 'Fruit' &&
        String(node.value?.value).trim() === value &&
        axProperty(node, 'expanded') === expanded,
      `the ${expanded ? 'expanded' : 'collapsed'} Fruit combobox with value "${value}"`,
      findFrameId,
    );

  test(`Select recipe (${source}) chooses with the keyboard and fires one input and one change`, async () => {
    const { doc, select, placeholder, lemon, events } = await mountSelect();

    await press(select, '{Enter}');
    await expect.poll(() => select.matches(':open')).toBe(true);
    await expect.poll(() => doc.activeElement).toBe(placeholder);
    await fruitAx('Choose a fruit', true);
    await userEvent.keyboard('{ArrowDown}');
    expect(doc.activeElement).toBe(lemon);
    expect(events).toEqual([]);
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => select.matches(':open')).toBe(false);
    expect(select.value).toBe('lemon');
    expect(doc.activeElement).toBe(select);
    expect(events).toEqual(['input', 'change']);
  });

  test(`Select recipe (${source}) finds an option that starts with an icon by typeahead`, async () => {
    const { select } = await mountSelect();

    await press(select, '{Enter}');
    await expect.poll(() => select.matches(':open')).toBe(true);
    await userEvent.keyboard('k{Enter}');

    await expect.poll(() => select.value).toBe('kiwi');
  });

  test(`Select recipe (${source}) mirrors rich content into a collapsed combobox named Fruit`, async () => {
    const { select, mirror, lemon } = await mountSelect();

    await chooseLemon(select);

    await expect.poll(() => mirror.innerHTML.trim()).toBe(lemon.innerHTML.trim());
    expect(mirror.querySelector('[aria-hidden="true"]')?.textContent).toBe('🍋');
    await fruitAx('Lemon', false);
  });

  test(`Select recipe (${source}) blocks submission on the placeholder until a fruit is chosen`, async () => {
    const { form, select, status, submit, events } = await mountSelect();
    let submissions = 0;
    form.addEventListener('submit', () => (submissions += 1));

    await press(submit, '{Enter}');
    expect(submissions).toBe(0);
    expect(status.textContent).toBe('No order yet.');
    expect(select.validity.valueMissing).toBe(true);
    expect(select.matches(':user-invalid')).toBe(true);
    expect(events).toEqual([]);

    await chooseLemon(select);
    expect(select.validity.valid).toBe(true);
    await press(submit, '{Enter}');
    expect(submissions).toBe(1);
    expect(status.textContent).toBe('Ordered: lemon');
  });

  test(`Select recipe (${source}) resets to the placeholder and mirrors it again`, async () => {
    const { select, mirror, placeholder, reset } = await mountSelect();

    await chooseLemon(select);
    await expect.poll(() => mirror.textContent?.trim()).toBe('🍋 Lemon');
    await press(reset, '{Enter}');

    expect(select.value).toBe('');
    expect(placeholder.selected).toBe(true);
    await expect.poll(() => mirror.textContent?.trim()).toBe('Choose a fruit');
    await fruitAx('Choose a fruit', false);
  });

  test(`Select recipe (${source}) keeps an open picker through a script reset`, async () => {
    const { doc, form, select, mirror, lemon } = await mountSelect();

    await chooseLemon(select);
    await press(select, '{Enter}');
    await expect.poll(() => select.matches(':open')).toBe(true);
    await expect.poll(() => doc.activeElement).toBe(lemon);

    form.reset();

    expect(select.value).toBe('');
    await expect.poll(() => mirror.textContent?.trim()).toBe('Choose a fruit');
    expect(select.matches(':open')).toBe(true);
    expect(doc.activeElement).toBe(lemon);

    await userEvent.keyboard('{Enter}');
    await expect.poll(() => select.matches(':open')).toBe(false);
    expect(select.value).toBe('lemon');
  });
}

test('the Select recipe points multiple selection to Combobox and Checkbox Group', () => {
  const page = new DOMParser().parseFromString(recipesPage, 'text/html');
  for (const text of [
    query(page, '[data-recipe="select"]').textContent!,
    selectStories.parameters.docs.description.component,
  ]) {
    expect(text.replace(/\s+/g, ' ')).toMatch(
      /Multiple selection in a dropdown .*Use `?ngui-combobox`? with `?multiple`?, or the Checkbox Group/,
    );
  }
});
