import { afterEach, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

const MODULE_URL = new URL('../../src/index.js', import.meta.url).href;
const POSITIONING_CSS_URL = new URL('../../src/positioning.css', import.meta.url).href;

const mounted: Element[] = [];

async function waitForCondition(
  predicate: () => boolean,
  message: string,
  timeoutMs = 1500,
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for condition: ${message}`);
}

async function mountIframePage(options: {
  includePositioningCss: boolean;
  extraStyles?: string;
  bodyHtml: string;
}): Promise<{ iframe: HTMLIFrameElement; doc: Document; win: Window }> {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.top = '0';
  iframe.style.left = '0';
  iframe.style.width = '640px';
  iframe.style.height = '400px';
  iframe.style.border = '0';
  mounted.push(iframe);

  const ready = new Promise<void>((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      window.removeEventListener('message', onMessage);
      if (event.data?.ok) {
        resolve();
      } else {
        reject(new Error(event.data?.error ?? 'Iframe setup failed.'));
      }
    };
    window.addEventListener('message', onMessage);
  });

  const cssLink = options.includePositioningCss
    ? `<link rel="stylesheet" href="${POSITIONING_CSS_URL}" />`
    : '';
  const extraStyles = options.extraStyles ? `<style>${options.extraStyles}</style>` : '';

  iframe.srcdoc = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    ${cssLink}
    ${extraStyles}
  </head>
  <body>
    ${options.bodyHtml}
    <script type="module">
      const report = (payload) => parent.postMessage(payload, '*');
      try {
        const mod = await import(${JSON.stringify(MODULE_URL)});
        mod.defineAll();
        report({ ok: true });
      } catch (err) {
        report({ ok: false, error: err instanceof Error ? err.stack ?? err.message : String(err) });
      }
    </script>
  </body>
</html>`;

  document.body.appendChild(iframe);
  await ready;

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    throw new Error('Expected accessible iframe document and window.');
  }

  // Ensure linked stylesheets finish applying before measuring layout rects.
  if (options.includePositioningCss) {
    await waitForCondition(
      () => Array.from(doc.styleSheets).some((sheet) => sheet.href?.endsWith('positioning.css')),
      'positioning.css stylesheet should load inside iframe',
    );
  }

  return { iframe, doc, win };
}

function assertCentered(rect: DOMRect, win: Window, label: string): void {
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  expect(
    Math.abs(centerX - win.innerWidth / 2),
    `${label} should remain horizontally centered (${centerX} vs ${win.innerWidth / 2})`,
  ).toBeLessThanOrEqual(24);
  expect(
    Math.abs(centerY - win.innerHeight / 2),
    `${label} should remain vertically centered (${centerY} vs ${win.innerHeight / 2})`,
  ).toBeLessThanOrEqual(24);
}

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop()?.remove();
  }
});

test('anchors ngui-popover surfaces implicitly and flips at block and inline viewport edges', async () => {
  const { doc, win } = await mountIframePage({
    includePositioningCss: true,
    extraStyles: `
      .top-left { position: fixed; top: 8px; left: 8px; }
      .bottom-left { position: fixed; bottom: 8px; left: 8px; }
      .top-right { position: fixed; top: 8px; right: 8px; }
      .bare { position: fixed; top: 80px; left: 8px; }
      [popover] { min-block-size: 120px; min-inline-size: 220px; box-sizing: border-box; }
    `,
    bodyHtml: `
      <ngui-popover class="top-left">
        <button type="button" id="top-trigger" commandfor="top-pop" command="toggle-popover">Top</button>
        <div id="top-pop" popover="auto">Top popover</div>
      </ngui-popover>
      <ngui-popover class="bottom-left">
        <button type="button" id="bottom-trigger" commandfor="bottom-pop" command="toggle-popover">Bottom</button>
        <div id="bottom-pop" popover="auto">Bottom popover</div>
      </ngui-popover>
      <ngui-popover class="top-right">
        <button type="button" id="right-trigger" commandfor="right-pop" command="toggle-popover">Right</button>
        <div id="right-pop" popover="auto">Right popover</div>
      </ngui-popover>
      <ngui-popover class="bare">
        <button type="button" id="bare-trigger" commandfor="bare-pop" command="toggle-popover">Bare</button>
        <div id="bare-pop" popover>Bare popover</div>
      </ngui-popover>
    `,
  });

  // Top-left: opens below its implicit anchor (block-end).
  const topTrigger = doc.getElementById('top-trigger')!;
  const topPopover = doc.getElementById('top-pop')!;
  await userEvent.click(topTrigger);
  await waitForCondition(() => topPopover.matches(':popover-open'), 'top popover should open');
  const topTriggerRect = topTrigger.getBoundingClientRect();
  const topPopoverRect = topPopover.getBoundingClientRect();
  expect(topPopoverRect.top).toBeGreaterThanOrEqual(topTriggerRect.bottom - 2);
  expect(Math.abs(topPopoverRect.left - topTriggerRect.left)).toBeLessThanOrEqual(2);
  topPopover.hidePopover();

  // Bottom-left: flips above its implicit anchor (flip-block).
  const bottomTrigger = doc.getElementById('bottom-trigger')!;
  const bottomPopover = doc.getElementById('bottom-pop')!;
  await userEvent.click(bottomTrigger);
  await waitForCondition(() => bottomPopover.matches(':popover-open'), 'bottom popover should open');
  const bottomTriggerRect = bottomTrigger.getBoundingClientRect();
  const bottomPopoverRect = bottomPopover.getBoundingClientRect();
  expect(bottomPopoverRect.bottom).toBeLessThanOrEqual(bottomTriggerRect.top + 2);
  expect(bottomPopoverRect.top).toBeGreaterThanOrEqual(-1);
  bottomPopover.hidePopover();

  // Top-right: flips inline to stay inside the right viewport edge (flip-inline).
  const rightTrigger = doc.getElementById('right-trigger')!;
  const rightPopover = doc.getElementById('right-pop')!;
  await userEvent.click(rightTrigger);
  await waitForCondition(() => rightPopover.matches(':popover-open'), 'right popover should open');
  const rightPopoverRect = rightPopover.getBoundingClientRect();
  expect(rightPopoverRect.right).toBeLessThanOrEqual(win.innerWidth + 1);
  expect(rightPopoverRect.left).toBeGreaterThanOrEqual(-1);
  rightPopover.hidePopover();

  // Bare `popover` attribute defaults to auto and receives positioning.
  const bareTrigger = doc.getElementById('bare-trigger')!;
  const barePopover = doc.getElementById('bare-pop')!;
  await userEvent.click(bareTrigger);
  await waitForCondition(() => barePopover.matches(':popover-open'), 'bare popover should open');
  const bareTriggerRect = bareTrigger.getBoundingClientRect();
  const barePopoverRect = barePopover.getBoundingClientRect();
  expect(barePopoverRect.top).toBeGreaterThanOrEqual(bareTriggerRect.bottom - 2);
});

test('leaves unrelated, manual, and nested popovers at default UA centered placement', async () => {
  const { doc, win } = await mountIframePage({
    includePositioningCss: true,
    extraStyles: `
      .trigger-corner { position: fixed; top: 8px; left: 8px; }
      [popover] { min-block-size: 80px; min-inline-size: 160px; box-sizing: border-box; }
    `,
    bodyHtml: `
      <button type="button" id="unrelated-trigger" class="trigger-corner" popovertarget="unrelated-pop">Unrelated</button>
      <div id="unrelated-pop" popover="auto">Unrelated auto popover</div>

      <ngui-popover class="trigger-corner">
        <button type="button" id="manual-trigger" commandfor="manual-pop" command="toggle-popover">Manual</button>
        <div id="manual-pop" popover="manual">Manual popover</div>
        <div>
          <div id="nested-pop" popover="auto">Nested popover</div>
        </div>
      </ngui-popover>
    `,
  });

  const unrelatedPopover = doc.getElementById('unrelated-pop')!;
  unrelatedPopover.showPopover();
  await waitForCondition(() => unrelatedPopover.matches(':popover-open'), 'unrelated popover should open');
  assertCentered(unrelatedPopover.getBoundingClientRect(), win, 'unrelated native popover');
  unrelatedPopover.hidePopover();

  const manualPopover = doc.getElementById('manual-pop')!;
  manualPopover.showPopover();
  await waitForCondition(() => manualPopover.matches(':popover-open'), 'manual popover should open');
  assertCentered(manualPopover.getBoundingClientRect(), win, 'direct manual popover');
  manualPopover.hidePopover();

  const nestedPopover = doc.getElementById('nested-pop')!;
  nestedPopover.showPopover();
  await waitForCondition(() => nestedPopover.matches(':popover-open'), 'nested popover should open');
  assertCentered(nestedPopover.getBoundingClientRect(), win, 'nested auto popover');
  nestedPopover.hidePopover();
});

test('uses low specificity so consumer rules override positioning.css without !important', async () => {
  const { doc } = await mountIframePage({
    includePositioningCss: true,
    extraStyles: `
      .override-demo { position: fixed; top: 8px; left: 8px; }
      /* Single element selector beats :where() (specificity 0,0,0). */
      [popover] { margin-block-start: 16px; }
    `,
    bodyHtml: `
      <ngui-popover class="override-demo">
        <button type="button" id="override-trigger" commandfor="override-pop" command="toggle-popover">Override</button>
        <div id="override-pop" popover="auto">Overridden margin</div>
      </ngui-popover>
    `,
  });

  const trigger = doc.getElementById('override-trigger')!;
  const popover = doc.getElementById('override-pop')!;
  await userEvent.click(trigger);
  await waitForCondition(() => popover.matches(':popover-open'), 'override popover should open');

  const computedMarginTop = parseFloat(doc.defaultView!.getComputedStyle(popover).marginBlockStart);
  expect(computedMarginTop).toBe(16);
});

test('keeps ngui-popover controls working with positioning.css omitted', async () => {
  const { doc, win } = await mountIframePage({
    includePositioningCss: false,
    extraStyles: `
      .no-css-host { position: fixed; top: 8px; left: 8px; }
    `,
    bodyHtml: `
      <ngui-popover class="no-css-host" id="no-css-host">
        <button type="button" id="no-css-trigger" commandfor="no-css-pop" command="toggle-popover">Actions</button>
        <div id="no-css-pop" popover="auto">
          <p>Centered without positioning.css</p>
          <input type="text" aria-label="Filter" id="no-css-input" />
        </div>
      </ngui-popover>
    `,
  });

  const host = doc.getElementById('no-css-host')!;
  const trigger = doc.getElementById('no-css-trigger')!;
  const popover = doc.getElementById('no-css-pop')!;

  expect(doc.styleSheets.length).toBe(1);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  await userEvent.click(trigger);
  await waitForCondition(
    () => host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'true',
    'popover should open and sync state without positioning.css',
  );
  expect(popover.matches(':popover-open')).toBe(true);
  assertCentered(popover.getBoundingClientRect(), win, 'popover without positioning.css');

  await userEvent.click(trigger);
  await waitForCondition(
    () => !host.matches(':state(open)') && trigger.getAttribute('aria-expanded') === 'false',
    'popover should close cleanly without positioning.css',
  );
  expect(popover.matches(':popover-open')).toBe(false);
});
