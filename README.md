# next-gen-ui-core

Headless autonomous custom elements for accessible UI behavior in plain HTML, built for Chrome Canary with zero runtime dependencies and no required library CSS.

## Plain HTML Usage

Build the browser ES module, serve the repository root over HTTP, and open [examples/index.html](examples/index.html) (no global CSS, theme, or consumer build step is required):

```html
<script type="module">
  import { defineAll } from '/dist/index.mjs'
  defineAll()
</script>

<ngui-toggle pressed>
  <button type="button">Mute</button>
</ngui-toggle>

<ngui-dialog>
  <button type="button" commandfor="settings" command="show-modal">Settings</button>
  <dialog id="settings" aria-labelledby="settings-title">
    <h2 id="settings-title">Settings</h2>
    <button type="button" commandfor="settings" command="close">Done</button>
  </dialog>
</ngui-dialog>
```

Importing `dist/index.mjs` does **not** modify `customElements`. Call `defineAll()` explicitly to register all eleven elements (`ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, `ngui-tooltip`, `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, and `ngui-toggle-group`). Calling `defineAll()` again with the same definitions is safe; if a different constructor already owns any of the eleven tag names, it throws before registering any additional tags.

For `<ngui-tabs>`, use direct, block-level panels such as `<div role="tabpanel" aria-labelledby="tab-id">`. Keep panel containers block-level in your CSS. With inline panels (such as an unstyled `<span>`) or `display: contents`, `hidden="until-found"` can leave inactive content visible and keyboard-focusable.

## Component Coverage

All 39 components in Base UI's component index, and how each is covered: a registered `ngui-*` element, a plain-HTML native recipe, or the planned change that will deliver it.

| Base UI component | Coverage | Example |
| --- | --- | --- |
| Accordion | element (`ngui-accordion`) | [Plain HTML example](examples/index.html) |
| Alert Dialog | planned: `add-overlays-and-feedback` | — |
| Autocomplete | planned: `add-collection-pickers` | — |
| Avatar | planned: `add-overlays-and-feedback` | — |
| Button | recipe | [Recipes example](examples/recipes.html) |
| Checkbox | element (`ngui-checkbox`) | [Plain HTML example](examples/index.html) |
| Checkbox Group | element (`ngui-checkbox-group`) | [Plain HTML example](examples/index.html) |
| Collapsible | planned: `add-overlays-and-feedback` | — |
| Combobox | planned: `add-collection-pickers` | — |
| Context Menu | planned: `add-menus-and-navigation` | — |
| Dialog | element (`ngui-dialog`) | [Plain HTML example](examples/index.html) |
| Drawer | planned: `add-overlays-and-feedback` | — |
| Field | recipe | [Recipes example](examples/recipes.html) |
| Fieldset | recipe | [Recipes example](examples/recipes.html) |
| Form | recipe | [Recipes example](examples/recipes.html) |
| Input | recipe | [Recipes example](examples/recipes.html) |
| Listbox | planned: `add-collection-pickers` | — |
| Menu | planned: `add-menus-and-navigation` | — |
| Menubar | planned: `add-menus-and-navigation` | — |
| Meter | planned: `add-value-inputs` | — |
| Navigation Menu | planned: `add-menus-and-navigation` | — |
| Number Field | planned: `add-value-inputs` | — |
| OTP Field | planned: `add-value-inputs` | — |
| Password Field | planned: `add-value-inputs` | — |
| Popover | element (`ngui-popover`) | [Plain HTML example](examples/index.html) |
| Preview Card | planned: `add-overlays-and-feedback` | — |
| Progress | planned: `add-value-inputs` | — |
| Radio Group | element (`ngui-radio-group`) | [Plain HTML example](examples/index.html) |
| Scroll Area | planned: `add-overlays-and-feedback` | — |
| Select | planned: `add-collection-pickers` | — |
| Separator | recipe | [Recipes example](examples/recipes.html) |
| Slider | planned: `add-value-inputs` | — |
| Switch | element (`ngui-switch`) | [Plain HTML example](examples/index.html) |
| Tabs | element (`ngui-tabs`) | [Plain HTML example](examples/index.html) |
| Toast | planned: `add-overlays-and-feedback` | — |
| Toggle | element (`ngui-toggle`) | [Plain HTML example](examples/index.html) |
| Toggle Group | element (`ngui-toggle-group`) | [Plain HTML example](examples/index.html) |
| Toolbar | planned: `add-menus-and-navigation` | — |
| Tooltip | element (`ngui-tooltip`) | [Plain HTML example](examples/index.html) |

## Migration from `fn()`

**Breaking change:** The starter `fn()` export has been removed.

- Remove any imports or calls to `fn()` from `./dist/index.mjs`.
- Replace them with an explicit import of `defineAll` (and optionally the exported element classes: `NguiDialogElement`, `NguiPopoverElement`, `NguiTabsElement`, `NguiAccordionElement`, `NguiToggleElement`, `NguiTooltipElement`, `NguiCheckboxElement`, `NguiCheckboxGroupElement`, `NguiRadioGroupElement`, `NguiSwitchElement`, and `NguiToggleGroupElement`).
- Call `defineAll()` in a browser ES module before relying on custom element upgrades.
- Author the required light DOM markup directly in HTML (see [examples/index.html](examples/index.html)); no bundler, transpilation step, or stylesheet is required to upgrade the elements.
- To roll back, restore the previous package version, remove the module reference, and reload the page (registered custom elements cannot be unregistered in place).

## Development

- Install dependencies:

```bash
pnpm install
```

- Run the unit tests:

```bash
pnpm run test
```

- Build the library:

```bash
pnpm run build
```

- Run the Chrome Canary capability verification suite:

```bash
pnpm run test:canary
```

## Chrome Canary Compatibility

The primitive verification suite targets an explicit Chrome Canary executable (no other browser is substituted and no polyfills are used). Every run launches Canary via Playwright's `browserType.launch()`, which starts from a fresh temporary profile rather than your personal browser profile. At the end of the run, [reports/canary-environment.json](reports/canary-environment.json) records the detected build, platform, user agent, and launch options alongside the overall result and per-file pass, fail, skip, and pending counts. Each primitive has its own test file; shared checks such as registration and positioning are listed separately. If the environment test doesn't collect metadata (for example, Canary fails to launch), `browser` and `launchOptions` are `null`.

### Verified Environment

| Field | Value |
| --- | --- |
| Verified date (UTC) | `2026-12-20` (`2026-12-20T03:23:19.645Z`) |
| Browser | Chrome Canary `162.0.8227.0` |
| Platform | `Windows` (`win32`, `x64`) |
| Executable | `%LOCALAPPDATA%\Google\Chrome SxS\Application\chrome.exe` |
| Required experimental flags | **None** — all probed features pass with browser defaults (`CANARY_EXPERIMENT_ARGS` is `[]`) |
| Baseline launch args | `--no-first-run --no-default-browser-check` |
| Headless | `true` |
| Test command | `pnpm run test:canary` |
| Latest result | 10 test files passed, 127 tests passed (`tests/browser/**/*.test.ts`) |

### Probed Capabilities

| Feature | Probe ID | Required Flags | Affected Primitives |
| --- | --- | --- | --- |
| Custom states (`:state()` and `ElementInternals.states`) | `custom-states` | None (default) | `ngui-toggle`, `ngui-dialog`, `ngui-popover`, `ngui-accordion`, `ngui-tooltip` |
| Invoker commands (`commandfor` and `command`) | `invoker-commands` | None (default) | `ngui-dialog`, `ngui-popover` |
| Focus group navigation (`focusgroup` and `focusgroupstart`) | `focus-group` | None (default) | `ngui-tabs` |
| Search reveal (`hidden="until-found"` and `beforematch`) | `search-reveal` | None (default) | `ngui-tabs` |
| Grouped disclosures (`details name`) | `grouped-disclosures` | None (default) | `ngui-accordion` |
| Hint interest (`interestfor` and `popover="hint"`) | `hint-interest` | None (default) | `ngui-tooltip` |
| Anchor flipping (`position-area` and `position-try-fallbacks`) | `anchor-flipping` | None (default) | `ngui-popover`, `ngui-tooltip` |

`ngui-tabs` is not listed for custom states: it exposes selection through `aria-selected` on the tab buttons and its read-only `selectedId` property without using `ElementInternals.states` or `:state()`.

### Environment Overrides

- `NGUI_CANARY_PATH`: Override the Chrome Canary executable path. Standard Windows, macOS, and Linux Canary install locations are checked automatically; if no executable is found, the suite fails explicitly instead of falling back to bundled Chromium.
- `NGUI_CANARY_FLAGS`: Space-separated extra Chrome launch flags appended after `CANARY_BASELINE_ARGS` and `CANARY_EXPERIMENT_ARGS`. Do not pass `--user-data-dir` here; Playwright rejects it under `browserType.launch()` and manages an isolated temporary profile automatically.

### Reproducing With a Clean Profile

1. Run the automated verification suite (uses a fresh temporary profile automatically):

   ```bash
   pnpm run test:canary
   ```

2. Inspect `reports/canary-environment.json`. Confirm `browser.version`, `browser.platform`, and `launchOptions.args` match the expected build and flags, and check `results.suites` for the outcome of each test file.
3. For manual checks in a clean visible window (with no saved `chrome://flags` or extensions), launch Canary with a fresh temporary profile directory:

   ```powershell
   $profileDir = Join-Path $env:TEMP ('ngui-canary-' + [guid]::NewGuid().ToString('N'))
   & "$env:LOCALAPPDATA\Google\Chrome SxS\Application\chrome.exe" --user-data-dir="$profileDir" --no-first-run --no-default-browser-check
   ```

### Manual Checks

Automated probes do not cover browser UI chrome or assistive-technology announcements. Before claiming support for the implemented primitives (and whenever advancing the target Canary build), manually verify on the clean profile above:

- **Find in Page (`Ctrl+F` / `Cmd+F`)**: Confirm searching for text inside an inactive `hidden="until-found"` tab panel reveals the matching panel and fires `beforematch` (the automated `search-reveal` probe uses fragment navigation to exercise the reveal path).
  - Verified manually on `2026-12-20` in Chrome Canary `162.0.8227.0` (`Windows`, `win32`, `x64`, default flags, clean profile) using **Primitives / Tabs / Searchable Hidden Content** (`src/stories/Tabs.stories.js`): **passed** — searching with `Ctrl+F` revealed only the matching inactive panel, hid the previous panel, updated `Selected tab:`, moved subsequent `Tab` entry from **Before tabs** to the newly selected tab, and did not reveal the disabled panel.
  - Automated `tests/browser/tabs.test.ts` (24/24 passed) covers fragment-navigation `beforematch` reveal, `focusgroupstart` and real CDP `Tab` entry retargeting, ignored disabled/orphaned/detached panels, and nested `<ngui-tabs>` isolation. (`window.find()` returned `true` without firing `beforematch`, and Playwright synthetic `Ctrl+F` does not drive Chrome's native Find bar.)
- **Screen reader & accessibility tooling**: Check accessible names, roles, descriptions, and state announcements across `ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, and `ngui-tooltip` (including merged `aria-describedby` descriptions on tooltip triggers).
  - Verified with automated **NVDA `2026.3.2`** via **Guidepup `0.41.0`** alongside `axe-core 4.14.1` and CDP AXTree checks (see [Combined Page Verification](#combined-page-verification) below).
- **Real keyboard & pointer flows**: Verify focus order, `Escape` dismissal and focus return, hover transfer onto `popover="hint"` tooltips, and coexistence of nested controls (such as a tooltip inside an open auto popover).

### Combined Page Verification

Verified [examples/index.html](examples/index.html) (loading `dist/index.mjs` over HTTP with zero global CSS, theme, or build step, plus a separate pass with `dist/positioning.css` injected) on `2026-12-20` in Chrome Canary `162.0.8227.0` (`Windows`, `win32`, `x64`, clean temporary profile, baseline args `--no-first-run --no-default-browser-check`, **no experimental flags**):

- **Console / page errors**: `0` console errors, `0` page errors.
- **Accessibility tooling (`axe-core 4.14.1`)**: `0` violations across `resting-default`, `standalone-dialog-open`, `nested-popover-and-tooltip-open`, `nested-dialog-accordion-open`, and `with-positioning-css`. One `incomplete` `color-contrast` item appeared only on `#nested-trigger-help` while the unstyled `popover="hint"` overlapped it without `positioning.css`.
- **Results by primitive and nested combination**:

| Scope | Checks Run (Keyboard, Pointer, AX Tree) | Result |
| --- | --- | --- |
| Registration | All six hosts (`ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, `ngui-tooltip`) upgraded in place via `defineAll()` | Passed |
| `ngui-toggle` | Initial `pressed` / `:state(pressed)` / AX `pressed: "true"`, click, `Space`, `Enter` | Passed |
| `ngui-dialog` | `Enter` open, `:state(open)`, AX `dialog` role / name `Settings` / `modal: true`, background inertness (`Mute` absent from AX tree), `Escape` close & focus return | Passed |
| `ngui-popover` | Click toggle, `aria-expanded` / `:state(open)`, `Escape` close & focus return, outside click light dismiss focusing target | Passed |
| `ngui-tooltip` | `Tab` focus interest without moving focus, AX `role: "tooltip"` & description `"Supplemental tooltip text."`, `Escape` keeping focus on trigger, pointer hover transfer onto hint, close on leave after blur | Passed |
| `ngui-tabs` | `ArrowRight`/`ArrowLeft` wrap, `Tab` into text-only panel, `Shift+Tab` back to selected tab, AX `tablist`/`tab`/`tabpanel` & `selected` | Passed |
| `ngui-accordion` | Independent mode: both items open together, `Space` & `Enter` close, `:state(open)` clears when all closed, AX `DisclosureTriangle` `expanded` | Passed |
| Nested `ngui-popover` → `ngui-tooltip` | `Tab` opens hint without dismissing parent popover; merged `aria-describedby` exposes `"Additional help text. Hint inside open popover."` (`nested-trigger-help nested-tooltip`, no duplicates) | Passed (note below) |
| Nested `ngui-tabs` → `ngui-toggle` | `Tab` enters panel to toggle button, `Space` toggles without submitting `<form>`, `Shift+Tab` returns to selected tab | Passed |
| Nested `ngui-dialog` → `ngui-accordion[exclusive]` | Modal autofocus lands on input, opening `Privacy` closes `General`, `Space` collapses final item and clears `:state(open)`, close button restores focus to opener | Passed |
| Optional `dist/positioning.css` | Popover opens anchored below its invoker (`y: 329.125` below button bottom `329.125`) with `0` axe violations | Passed |

- **Observed native Canary note (`ngui-popover` → `ngui-tooltip` `Escape`)**: When a `popover="hint"` is open inside an open `popover="auto"` and focus is on the nested tooltip trigger, pressing `Escape` once closes **both** the hint and the containing `popover="auto"`, restoring focus to the popover opener. A standalone plain-HTML probe (no custom elements) confirmed the same native event order in Chrome Canary `162.0.8227.0`: `["tip:open->closed", "pop:open->closed"]` with focus returned to the popover opener. This native dismissal behavior is intentionally preserved without custom `Escape` interception; it is documented as an exception in [openspec/changes/add-headless-ui-primitives/specs/tooltip/spec.md](openspec/changes/add-headless-ui-primitives/specs/tooltip/spec.md) and covered by a regression test in [tests/browser/tooltip.test.ts](tests/browser/tooltip.test.ts).
- **Screen reader verification (NVDA `2026.3.2` via Guidepup `0.41.0`, `2026-12-20`)**: Verified against [examples/index.html](examples/index.html) over HTTP in a visible Chrome Canary `162.0.8227.0` window (`win32`, `x64`, clean temporary profile, baseline args `--no-first-run --no-default-browser-check`, **no experimental flags**):
  - `ngui-toggle` (`Mute`): `"Mute, toggle button, pressed"` → `Enter` → `"not pressed"`.
  - `ngui-dialog` (`Settings`): `"Settings, dialog, Modal dialog content.. button, Done"` → `Escape` → `"Dialog, region, Open dialog, button"`.
  - `ngui-popover` (`Toggle popover`): `"Popover, region, Toggle popover, button, collapsed"` → `Space` → `"expanded"` → `Escape` → `"collapsed"`.
  - `ngui-tooltip` (`Info`): `"Tooltip, region, Info, button, Supplemental tooltip text."`.
  - `ngui-tabs` (`Example tabs`): `"Example tabs, tab control. One, tab, selected, 1 of 2"`; `ArrowRight`/`ArrowLeft` wrapping announced `"Two, tab, selected, 2 of 2"` / `"One, tab, selected, 1 of 2"`; `Tab` entered `"One, property page, First panel content."`; `Shift+Tab` returned to `"One, tab, selected, 1 of 2"`.
  - `ngui-accordion` (standalone independent): `"First section, button, expanded"` → `Space` → `"collapsed"`; `"Second section, button, collapsed"` → `Enter` → `"expanded"`.
  - Nested `ngui-popover` → `ngui-tooltip`: `Enter` → `"expanded"`; `Tab` to trigger → `"Nested info, button, Additional help text. Hint inside open popover."` (no duplicate text); `Escape` → `"Open popover with tooltip, button, collapsed"`.
  - Nested `ngui-tabs` → `ngui-toggle`: `"Nested control tabs, tab control. Controls, tab, selected, 1 of 2"` → `Tab` → `"Controls, property page, section, Enable notifications, toggle button, not pressed"` → `Space` → `"pressed"` → `Shift+Tab` → `"Nested control tabs, tab control. Controls, tab, selected, 1 of 2"`.
  - Nested `ngui-dialog` → `ngui-accordion[exclusive]`: `"Preferences, dialog, Display name ... Display name, edit, blank"` → `Tab` → `"General, button, expanded"` → `Tab` → `"Privacy, button, collapsed"` → `Space` → `"expanded"` → `Space` → `"collapsed"` → `Close preferences` → `"Nested Controls, region, Open dialog with accordion, button"`.
- **Issue caught and resolved during NVDA testing**: Before the fix, pressing `Escape` while focus was inside an open `ngui-popover` caused Chrome to fire `beforetoggle` (`open->closed`), restore focus to the invoker while `:popover-open` was already `false`, and only later fire `toggle` — so NVDA announced stale `"Open popover with tooltip, button, expanded"`. Fixed in [src/popover.js](src/popover.js) by handling `beforetoggle` (`event.newState === 'closed'`) to clear `:state(open)` and `aria-expanded="false"` before native focus restoration runs (with `toggle` still reconciling final state). Added a regression check in [tests/browser/popover.test.ts](tests/browser/popover.test.ts), rebuilt (`pnpm run build`), ran `pnpm run typecheck` and `pnpm run test:canary` (`10` files / `93` tests passed), and re-verified with Guidepup + NVDA `2026.3.2` that `Escape` now announces `"Open popover with tooltip, button, collapsed"`.
