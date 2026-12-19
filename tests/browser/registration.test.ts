import { expect, test } from 'vitest';

const MODULE_URL = new URL('../../src/index.js', import.meta.url).href;

const ELEMENT_TAGS = [
  ['ngui-dialog', 'NguiDialogElement'],
  ['ngui-popover', 'NguiPopoverElement'],
  ['ngui-tabs', 'NguiTabsElement'],
  ['ngui-accordion', 'NguiAccordionElement'],
  ['ngui-toggle', 'NguiToggleElement'],
  ['ngui-tooltip', 'NguiTooltipElement'],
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

test('defineAll() upgrades pre-existing hosts and is safe to call repeatedly', async () => {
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
    MODULE_URL,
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

test.each(['ngui-tabs', 'ngui-tooltip'] as const)(
  'defineAll() rejects a conflicting %s definition before registering any other tag',
  async (conflictingTag) => {
    const snapshot = await runInIsolatedPage<{
      threw: boolean;
      errorMessage: string;
      preservedForeignCtor: boolean;
      otherTagsUnregistered: Array<{ tag: string; registered: boolean }>;
    }>(
      MODULE_URL,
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
