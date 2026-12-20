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

test('anchors ngui-tooltip hints implicitly at block-start, flips near the top edge, and keeps focus on the trigger', async () => {
  const { doc, win } = await mountIframePage({
    includePositioningCss: true,
    extraStyles: `
      .bottom-tip { position: fixed; bottom: 8px; left: 160px; }
      .top-tip { position: fixed; top: 8px; left: 160px; }
      .tip-lead { position: fixed; bottom: 8px; left: 8px; }
      [popover="hint"] { min-block-size: 64px; min-inline-size: 180px; box-sizing: border-box; }
    `,
    bodyHtml: `
      <button type="button" id="tip-lead" class="tip-lead">Lead</button>
      <ngui-tooltip class="bottom-tip" id="bottom-tip-host">
        <button type="button" id="bottom-tip-trigger" interestfor="bottom-tip-hint">Bottom hint</button>
        <div id="bottom-tip-hint" popover="hint">Opens above its implicit anchor</div>
      </ngui-tooltip>
      <ngui-tooltip class="top-tip" id="top-tip-host">
        <button type="button" id="top-tip-trigger" interestfor="top-tip-hint">Top hint</button>
        <div id="top-tip-hint" popover="hint">Flips below near the top edge</div>
      </ngui-tooltip>
    `,
  });

  const lead = doc.getElementById('tip-lead')!;
  const bottomHost = doc.getElementById('bottom-tip-host')!;
  const bottomTrigger = doc.getElementById('bottom-tip-trigger')!;
  const bottomHint = doc.getElementById('bottom-tip-hint')!;
  const topHost = doc.getElementById('top-tip-host')!;
  const topTrigger = doc.getElementById('top-tip-trigger')!;
  const topHint = doc.getElementById('top-tip-hint')!;

  // Bottom trigger: opens above its implicit anchor (block-start) without moving focus.
  win.focus();
  lead.focus();
  await userEvent.keyboard('{Tab}');
  expect(doc.activeElement).toBe(bottomTrigger);
  await waitForCondition(
    () => bottomHint.matches(':popover-open') && bottomHost.matches(':state(open)'),
    'bottom hint should open on keyboard focus',
  );
  expect(doc.activeElement).toBe(bottomTrigger);
  const bottomTriggerRect = bottomTrigger.getBoundingClientRect();
  const bottomHintRect = bottomHint.getBoundingClientRect();
  expect(bottomHintRect.bottom).toBeLessThanOrEqual(bottomTriggerRect.top + 2);
  expect(bottomHintRect.top).toBeGreaterThanOrEqual(-1);

  // Escape closes the hint and leaves keyboard focus on its trigger.
  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !bottomHint.matches(':popover-open') && !bottomHost.matches(':state(open)'),
    'Escape should close bottom hint',
  );
  expect(doc.activeElement).toBe(bottomTrigger);

  // Next Tab moves directly to the top trigger (hint adds no tab stop),
  // and the hint flips below its implicit anchor (flip-block).
  await userEvent.keyboard('{Tab}');
  expect(doc.activeElement).toBe(topTrigger);
  await waitForCondition(
    () => topHint.matches(':popover-open') && topHost.matches(':state(open)'),
    'top hint should open on keyboard focus',
  );
  expect(doc.activeElement).toBe(topTrigger);
  const topTriggerRect = topTrigger.getBoundingClientRect();
  const topHintRect = topHint.getBoundingClientRect();
  expect(topHintRect.top).toBeGreaterThanOrEqual(topTriggerRect.bottom - 2);
  expect(topHintRect.bottom).toBeLessThanOrEqual(win.innerHeight + 1);
});

test('coexists with an open parent ngui-popover while positioning and flipping the hint', async () => {
  const { doc, win } = await mountIframePage({
    includePositioningCss: true,
    extraStyles: `
      .pop-top { position: fixed; top: 8px; left: 160px; }
      [popover="auto"] { padding: 8px; box-sizing: border-box; }
      [popover="hint"] { min-block-size: 64px; min-inline-size: 180px; box-sizing: border-box; }
    `,
    bodyHtml: `
      <ngui-popover class="pop-top" id="parent-pop-host">
        <button type="button" id="parent-pop-trigger" commandfor="parent-pop" command="toggle-popover">Open menu</button>
        <div id="parent-pop" popover="auto">
          <button type="button" id="pop-first">First item</button>
          <ngui-tooltip id="nested-tip-host">
            <button type="button" id="nested-tip-trigger" interestfor="nested-tip-hint">Details</button>
            <div id="nested-tip-hint" popover="hint">Hint inside open auto popover</div>
          </ngui-tooltip>
        </div>
      </ngui-popover>
    `,
  });

  const popHost = doc.getElementById('parent-pop-host')!;
  const popTrigger = doc.getElementById('parent-pop-trigger')!;
  const popSurface = doc.getElementById('parent-pop')!;
  const popFirst = doc.getElementById('pop-first')!;
  const tipHost = doc.getElementById('nested-tip-host')!;
  const tipTrigger = doc.getElementById('nested-tip-trigger')!;
  const tipHint = doc.getElementById('nested-tip-hint')!;

  await userEvent.click(popTrigger);
  await waitForCondition(
    () => popSurface.matches(':popover-open') && popHost.matches(':state(open)'),
    'parent auto popover should open',
  );

  // Focusing the tooltip trigger opens the hint without closing the parent popover
  // and leaves focus on the tooltip trigger.
  win.focus();
  popFirst.focus();
  await userEvent.keyboard('{Tab}');
  expect(doc.activeElement).toBe(tipTrigger);

  await waitForCondition(
    () => tipHint.matches(':popover-open') && tipHost.matches(':state(open)'),
    'hint inside open popover should open on focus',
  );
  expect(popSurface.matches(':popover-open')).toBe(true);
  expect(popHost.matches(':state(open)')).toBe(true);
  expect(doc.activeElement).toBe(tipTrigger);

  // Hint flips below its trigger when there is insufficient space above inside the viewport.
  const tipTriggerRect = tipTrigger.getBoundingClientRect();
  const tipHintRect = tipHint.getBoundingClientRect();
  expect(tipHintRect.bottom).toBeLessThanOrEqual(win.innerHeight + 1);
  expect(tipHintRect.top).toBeGreaterThanOrEqual(-1);
  const opensAbove = tipHintRect.bottom <= tipTriggerRect.top + 2;
  const opensBelow = tipHintRect.top >= tipTriggerRect.bottom - 2;
  expect(opensAbove || opensBelow).toBe(true);

  // Moving focus back to another control inside the parent popover closes only
  // the hint via loss of interest while keeping the parent popover open.
  // (On Chrome Canary 162.0.8227.0, a single Escape on an interestfor-opened
  // hint inside an auto popover dismisses both surfaces natively.)
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  expect(doc.activeElement).toBe(popFirst);
  await waitForCondition(
    () => !tipHint.matches(':popover-open') && !tipHost.matches(':state(open)'),
    'leaving the tooltip trigger should close the nested hint',
  );
  expect(popSurface.matches(':popover-open')).toBe(true);
  expect(popHost.matches(':state(open)')).toBe(true);
});

test('leaves unrelated and nested hints centered and allows low-specificity overrides', async () => {
  const { doc, win } = await mountIframePage({
    includePositioningCss: true,
    extraStyles: `
      .corner { position: fixed; bottom: 8px; left: 8px; }
      .override-tip { position: fixed; bottom: 8px; left: 220px; }
      #override-hint { margin-block-end: 12px; }
      [popover="hint"] { min-block-size: 64px; min-inline-size: 160px; box-sizing: border-box; }
    `,
    bodyHtml: `
      <button type="button" id="unrelated-hint-trigger" class="corner" interestfor="unrelated-hint">Unrelated</button>
      <div id="unrelated-hint" popover="hint">Unrelated hint</div>

      <ngui-tooltip class="corner">
        <button type="button" id="nested-wrapper-trigger" interestfor="nested-wrapper-hint">Nested</button>
        <div>
          <div id="nested-wrapper-hint" popover="hint">Nested wrapper hint</div>
        </div>
      </ngui-tooltip>

      <ngui-tooltip class="override-tip">
        <button type="button" id="override-hint-trigger" interestfor="override-hint">Override</button>
        <div id="override-hint" popover="hint">Overridden margin</div>
      </ngui-tooltip>
    `,
  });

  const unrelatedHint = doc.getElementById('unrelated-hint')!;
  unrelatedHint.showPopover({ source: doc.getElementById('unrelated-hint-trigger')! });
  await waitForCondition(() => unrelatedHint.matches(':popover-open'), 'unrelated hint should open');
  assertCentered(unrelatedHint.getBoundingClientRect(), win, 'unrelated native hint');
  unrelatedHint.hidePopover();

  const nestedWrapperHint = doc.getElementById('nested-wrapper-hint')!;
  nestedWrapperHint.showPopover({ source: doc.getElementById('nested-wrapper-trigger')! });
  await waitForCondition(
    () => nestedWrapperHint.matches(':popover-open'),
    'nested wrapper hint should open',
  );
  assertCentered(nestedWrapperHint.getBoundingClientRect(), win, 'nested wrapper hint');
  nestedWrapperHint.hidePopover();

  const overrideHint = doc.getElementById('override-hint')!;
  overrideHint.showPopover({ source: doc.getElementById('override-hint-trigger')! });
  await waitForCondition(() => overrideHint.matches(':popover-open'), 'override hint should open');
  const computedMarginEnd = parseFloat(doc.defaultView!.getComputedStyle(overrideHint).marginBlockEnd);
  expect(computedMarginEnd).toBe(12);
});

test('keeps ngui-tooltip working with positioning.css omitted', async () => {
  const { doc, win } = await mountIframePage({
    includePositioningCss: false,
    extraStyles: `
      .no-css-tip { position: fixed; top: 8px; left: 8px; }
    `,
    bodyHtml: `
      <ngui-tooltip class="no-css-tip" id="no-css-tip-host">
        <button type="button" id="no-css-tip-trigger" interestfor="no-css-tip-hint">Info</button>
        <div id="no-css-tip-hint" popover="hint">Centered hint without positioning.css</div>
      </ngui-tooltip>
    `,
  });

  const host = doc.getElementById('no-css-tip-host')!;
  const trigger = doc.getElementById('no-css-tip-trigger')!;
  const hint = doc.getElementById('no-css-tip-hint')!;

  expect(doc.styleSheets.length).toBe(1);
  expect(hint.getAttribute('role')).toBe('tooltip');
  expect(trigger.getAttribute('aria-describedby')).toBe('no-css-tip-hint');

  win.focus();
  trigger.focus();
  await waitForCondition(
    () => hint.matches(':popover-open') && host.matches(':state(open)'),
    'hint should open and sync state without positioning.css',
  );
  expect(doc.activeElement).toBe(trigger);
  assertCentered(hint.getBoundingClientRect(), win, 'hint without positioning.css');

  await userEvent.keyboard('{Escape}');
  await waitForCondition(
    () => !hint.matches(':popover-open') && !host.matches(':state(open)'),
    'hint should close on Escape without positioning.css',
  );
  expect(doc.activeElement).toBe(trigger);
});

test('places picker popups below their inputs at the input width and flips them at the bottom edge', async () => {
  const pickers = (['ngui-combobox', 'ngui-autocomplete'] as const).flatMap((tag, column) =>
    (['top', 'bottom'] as const).map((edge) => ({ tag, edge, id: `${tag}-${edge}`, column })),
  );
  const { doc, win } = await mountIframePage({
    includePositioningCss: true,
    extraStyles: `
      .picker { position: fixed; }
      .top { top: 8px; }
      .bottom { bottom: 8px; }
      input { inline-size: 240px; }
      [popover] { min-block-size: 120px; }
    `,
    bodyHtml: pickers
      .map(
        ({ tag, edge, id, column }) => `
          <${tag} class="picker ${edge}" style="left: ${8 + column * 300}px">
            <input type="text" id="${id}" aria-label="${id}">
            <div id="${id}-popup" popover="manual">
              <div role="listbox" aria-label="${id} options">
                <div role="option" data-value="ca">Canada</div>
                <div role="option" data-value="long">The United Kingdom of Great Britain and Northern Ireland, including every overseas territory</div>
              </div>
            </div>
          </${tag}>`,
      )
      .join(''),
  });

  for (const { edge, id } of pickers) {
    const input = doc.getElementById(id)!;
    const popup = doc.getElementById(`${id}-popup`)!;
    input.focus();
    await userEvent.keyboard('{ArrowDown}');
    await waitForCondition(() => popup.matches(':popover-open'), `${id} popup should open`);

    const inputRect = input.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    if (edge === 'top') {
      expect(Math.abs(popupRect.top - inputRect.bottom), `${id} sits below`).toBeLessThanOrEqual(2);
    } else {
      expect(Math.abs(popupRect.bottom - inputRect.top), `${id} flips above`).toBeLessThanOrEqual(2);
    }
    expect(Math.abs(popupRect.left - inputRect.left), `${id} aligns`).toBeLessThanOrEqual(2);
    expect(Math.abs(popupRect.width - inputRect.width), `${id} width`).toBeLessThanOrEqual(1);
    expect(popupRect.bottom).toBeLessThanOrEqual(win.innerHeight + 1);

    await userEvent.keyboard('{Escape}');
    await waitForCondition(() => !popup.matches(':popover-open'), `${id} popup should close`);
  }
});
