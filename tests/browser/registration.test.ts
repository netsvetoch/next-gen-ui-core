import { expect, test } from 'vitest';

const MODULE_URL = new URL('../../src/index.js', import.meta.url).href;
// What a plain HTML page loads. `pnpm run test:canary` builds it first.
const BUILT_MODULE_URL = new URL('../../dist/index.mjs', import.meta.url).href;
const ENTRY_POINTS = [
  ['source entry', MODULE_URL],
  ['built module', BUILT_MODULE_URL],
] as const;

const ELEMENT_TAGS = [
  ['ngui-dialog', 'NguiDialogElement'],
  ['ngui-popover', 'NguiPopoverElement'],
  ['ngui-tabs', 'NguiTabsElement'],
  ['ngui-accordion', 'NguiAccordionElement'],
  ['ngui-toggle', 'NguiToggleElement'],
  ['ngui-tooltip', 'NguiTooltipElement'],
  ['ngui-checkbox', 'NguiCheckboxElement'],
  ['ngui-checkbox-group', 'NguiCheckboxGroupElement'],
  ['ngui-radio-group', 'NguiRadioGroupElement'],
  ['ngui-switch', 'NguiSwitchElement'],
  ['ngui-toggle-group', 'NguiToggleGroupElement'],
  ['ngui-slider', 'NguiSliderElement'],
  ['ngui-number-field', 'NguiNumberFieldElement'],
  ['ngui-password-field', 'NguiPasswordFieldElement'],
  ['ngui-otp-field', 'NguiOtpFieldElement'],
  ['ngui-listbox', 'NguiListboxElement'],
  ['ngui-combobox', 'NguiComboboxElement'],
  ['ngui-autocomplete', 'NguiAutocompleteElement'],
] as const;

interface IsolatedPageResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

async function runInIsolatedPage<T>(
  moduleUrl: string,
  bodyScript: string,
): Promise<T> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.display = 'none';

  const resultPromise = new Promise<IsolatedPageResult<T>>((resolve) => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      window.removeEventListener('message', onMessage);
      resolve(event.data as IsolatedPageResult<T>);
    };
    window.addEventListener('message', onMessage);
  });

  // Each iframe gets its own Document, customElements registry, and ES module map.
  iframe.srcdoc = `<!doctype html>
<html>
  <body>
    <script type="module">
      const report = (payload) => parent.postMessage(payload, '*');
      try {
        const mod = await import(${JSON.stringify(moduleUrl)});
        const value = await (async () => {
          ${bodyScript}
        })();
        report({ ok: true, value });
      } catch (err) {
        report({
          ok: false,
          error: err instanceof Error ? err.stack ?? err.message : String(err),
        });
      }
    </script>
  </body>
</html>`;

  document.body.appendChild(iframe);
  try {
    const result = await resultPromise;
    if (!result.ok) {
      throw new Error(`Isolated page script failed:\n${result.error}`);
    }
    return result.value as T;
  } finally {
    iframe.remove();
  }
}

test('importing the entry leaves customElements unchanged and removes fn()', async () => {
  const snapshot = await runInIsolatedPage<{
    hasFn: boolean;
    hasDefineAll: boolean;
    entries: Array<{
      tag: string;
      registered: boolean;
      definedBefore: boolean;
      extendsHTMLElement: boolean;
    }>;
  }>(
    MODULE_URL,
    `
      const tags = ${JSON.stringify(ELEMENT_TAGS)};
      const hosts = tags.map(([tag]) => {
        const el = document.createElement(tag);
        document.body.appendChild(el);
        return el;
      });
      return {
        hasFn: 'fn' in mod,
        hasDefineAll: typeof mod.defineAll === 'function',
        entries: tags.map(([tag, exportName], i) => ({
          tag,
          registered: customElements.get(tag) !== undefined,
          definedBefore: hosts[i].matches(':defined'),
          extendsHTMLElement:
            typeof mod[exportName] === 'function' &&
            mod[exportName].prototype instanceof HTMLElement,
        })),
      };
    `,
  );

  expect(snapshot.hasFn).toBe(false);
  expect(snapshot.hasDefineAll).toBe(true);
  for (const entry of snapshot.entries) {
    expect(entry.registered, `${entry.tag} should not be registered on import`).toBe(false);
    expect(entry.definedBefore, `${entry.tag} should not match :defined on import`).toBe(false);
    expect(entry.extendsHTMLElement, `${entry.tag} should export an HTMLElement subclass`).toBe(true);
  }
});

test.each(ENTRY_POINTS)('defineAll() from the %s upgrades pre-existing hosts and is safe to call repeatedly', async (_entry, moduleUrl) => {
  const snapshot = await runInIsolatedPage<{
    entries: Array<{
      tag: string;
      definedBefore: boolean;
      definedAfterFirst: boolean;
      sameNodeAfterFirst: boolean;
      isExpectedInstance: boolean;
      registeredConstructorMatches: boolean;
      secondCallThrew: boolean;
      sameConstructorAfterSecond: boolean;
      definedAfterSecond: boolean;
    }>;
  }>(
    moduleUrl,
    `
      const tags = ${JSON.stringify(ELEMENT_TAGS)};
      const hosts = tags.map(([tag]) => {
        const el = document.createElement(tag);
        document.body.appendChild(el);
        return el;
      });
      const definedBefore = hosts.map((el) => el.matches(':defined'));

      mod.defineAll();

      const ctorsAfterFirst = tags.map(([tag]) => customElements.get(tag));
      const definedAfterFirst = hosts.map((el) => el.matches(':defined'));
      const sameNodeAfterFirst = tags.map(([tag], i) => document.querySelector(tag) === hosts[i]);
      const isExpectedInstance = hosts.map((el, i) => el instanceof mod[tags[i][1]]);
      const registeredConstructorMatches = tags.map(([, name], i) => ctorsAfterFirst[i] === mod[name]);

      let secondCallThrew = false;
      try {
        mod.defineAll();
      } catch {
        secondCallThrew = true;
      }

      const ctorsAfterSecond = tags.map(([tag]) => customElements.get(tag));
      const definedAfterSecond = hosts.map((el) => el.matches(':defined'));

      return {
        entries: tags.map(([tag], i) => ({
          tag,
          definedBefore: definedBefore[i],
          definedAfterFirst: definedAfterFirst[i],
          sameNodeAfterFirst: sameNodeAfterFirst[i],
          isExpectedInstance: isExpectedInstance[i],
          registeredConstructorMatches: registeredConstructorMatches[i],
          secondCallThrew,
          sameConstructorAfterSecond: ctorsAfterSecond[i] === ctorsAfterFirst[i],
          definedAfterSecond: definedAfterSecond[i],
        })),
      };
    `,
  );

  for (const entry of snapshot.entries) {
    expect(entry.definedBefore, `${entry.tag} should start undefined`).toBe(false);
    expect(entry.definedAfterFirst, `${entry.tag} should upgrade after defineAll()`).toBe(true);
    expect(entry.sameNodeAfterFirst, `${entry.tag} should upgrade in place`).toBe(true);
    expect(entry.isExpectedInstance, `${entry.tag} should be an instance of its exported class`).toBe(true);
    expect(entry.registeredConstructorMatches, `${entry.tag} should register its exported class`).toBe(true);
    expect(entry.secondCallThrew, `repeating defineAll() should not throw for ${entry.tag}`).toBe(false);
    expect(entry.sameConstructorAfterSecond, `${entry.tag} constructor should remain unchanged`).toBe(true);
    expect(entry.definedAfterSecond, `${entry.tag} should stay defined`).toBe(true);
  }
});

test('defineAll() replays pre-upgrade toggle properties and keeps later clicks synchronized', async () => {
  const snapshot = await runInIsolatedPage(
    MODULE_URL,
    `
      const host = document.createElement('ngui-toggle');
      host.innerHTML = '<button type="button">Mute</button>';
      host.setAttribute('pressed', '');
      host.pressed = false;
      host.disabled = true;
      document.body.append(host);

      const button = host.firstElementChild;
      let changeCount = 0;
      host.addEventListener('change', () => { changeCount += 1; });
      const readState = () => ({
        pressed: host.pressed,
        pressedAttribute: host.hasAttribute('pressed'),
        pressedState: host.matches(':state(pressed)'),
        ariaPressed: button.getAttribute('aria-pressed'),
        disabled: host.disabled,
        disabledAttribute: host.hasAttribute('disabled'),
        buttonDisabled: button.disabled,
        changeCount,
      });

      mod.defineAll();
      const afterUpgrade = readState();
      button.click();
      const afterDisabledClick = readState();
      host.disabled = false;
      button.click();

      return { afterUpgrade, afterDisabledClick, afterEnabledClick: readState() };
    `,
  );

  const disabledState = {
    pressed: false,
    pressedAttribute: false,
    pressedState: false,
    ariaPressed: 'false',
    disabled: true,
    disabledAttribute: true,
    buttonDisabled: true,
    changeCount: 0,
  };
  expect(snapshot).toEqual({
    afterUpgrade: disabledState,
    afterDisabledClick: disabledState,
    afterEnabledClick: {
      pressed: true,
      pressedAttribute: true,
      pressedState: true,
      ariaPressed: 'true',
      disabled: false,
      disabledAttribute: false,
      buttonDisabled: false,
      changeCount: 1,
    },
  });
});

test('defineAll() replays the pre-upgrade accordion property and preserves later attribute changes', async () => {
  const snapshot = await runInIsolatedPage(
    MODULE_URL,
    `
      const host = document.createElement('ngui-accordion');
      host.innerHTML = '<details open><summary>First</summary></details>' +
        '<details open><summary>Second</summary></details>';
      host.setAttribute('exclusive', '');
      host.exclusive = false;
      document.body.append(host);

      const [first, second] = host.children;
      const readState = () => ({
        exclusive: host.exclusive,
        exclusiveAttribute: host.hasAttribute('exclusive'),
        open: [first.open, second.open],
      });

      mod.defineAll();
      const afterUpgrade = readState();
      const namedAfterUpgrade = first.hasAttribute('name') || second.hasAttribute('name');

      host.setAttribute('exclusive', '');
      const afterEnabling = readState();
      const name = first.getAttribute('name');
      const grouped = Boolean(name) && second.getAttribute('name') === name;

      second.open = true;
      return { afterUpgrade, namedAfterUpgrade, afterEnabling, grouped, afterOpening: readState() };
    `,
  );

  expect(snapshot).toEqual({
    afterUpgrade: { exclusive: false, exclusiveAttribute: false, open: [true, true] },
    namedAfterUpgrade: false,
    afterEnabling: { exclusive: true, exclusiveAttribute: true, open: [true, false] },
    grouped: true,
    afterOpening: { exclusive: true, exclusiveAttribute: true, open: [false, true] },
  });
});

for (const [entry, moduleUrl] of ENTRY_POINTS) {
  test.each(['ngui-tabs', 'ngui-tooltip', 'ngui-switch', 'ngui-otp-field', 'ngui-combobox'] as const)(
    `defineAll() from the ${entry} rejects a conflicting %s definition before registering any other tag`,
    async (conflictingTag) => {
      const snapshot = await runInIsolatedPage<{
        threw: boolean;
        errorMessage: string;
        preservedForeignCtor: boolean;
        otherTagsUnregistered: Array<{ tag: string; registered: boolean }>;
      }>(
        moduleUrl,
        `
          const conflictTag = ${JSON.stringify(conflictingTag)};
          const allTags = ${JSON.stringify(ELEMENT_TAGS.map(([tag]) => tag))};

          class ForeignElement extends HTMLElement {}
          customElements.define(conflictTag, ForeignElement);

          let threw = false;
          let errorMessage = '';
          try {
            mod.defineAll();
          } catch (err) {
            threw = true;
            errorMessage = err instanceof Error ? err.message : String(err);
          }

          return {
            threw,
            errorMessage,
            preservedForeignCtor: customElements.get(conflictTag) === ForeignElement,
            otherTagsUnregistered: allTags
              .filter((tag) => tag !== conflictTag)
              .map((tag) => ({
                tag,
                registered: customElements.get(tag) !== undefined,
              })),
          };
        `,
      );

      expect(snapshot.threw).toBe(true);
      expect(snapshot.errorMessage).toContain(conflictingTag);
      expect(snapshot.preservedForeignCtor).toBe(true);
      for (const other of snapshot.otherTagsUnregistered) {
        expect(other.registered, `${other.tag} must not be registered after conflict on ${conflictingTag}`).toBe(false);
      }
    },
  );
}
