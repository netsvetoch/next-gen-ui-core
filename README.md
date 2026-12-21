# next-gen-ui-core

Headless autonomous custom elements for accessible UI behavior in plain HTML, built for Chrome Canary with zero runtime dependencies and no required library CSS.

## Plain HTML Usage

Build the browser ES module, serve the repository root over HTTP (see [Running the Examples](#running-the-examples)), and open [examples/index.html](examples/index.html) (no global CSS, theme, or consumer build step is required):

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

Importing `dist/index.mjs` does **not** modify `customElements`. Call `defineAll()` explicitly to register all eighteen elements (`ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, `ngui-tooltip`, `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-toggle-group`, `ngui-slider`, `ngui-number-field`, `ngui-password-field`, `ngui-otp-field`, `ngui-listbox`, `ngui-combobox`, and `ngui-autocomplete`). Calling `defineAll()` again with the same definitions is safe; if a different constructor already owns any of the eighteen tag names, it throws before registering any additional tags.

For `<ngui-tabs>`, use direct, block-level panels such as `<div role="tabpanel" aria-labelledby="tab-id">`. Keep panel containers block-level in your CSS. With inline panels (such as an unstyled `<span>`) or `display: contents`, `hidden="until-found"` can leave inactive content visible and keyboard-focusable.

## Form Participation

`ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-slider`, `ngui-number-field`, `ngui-password-field`, `ngui-otp-field`, and `ngui-autocomplete` keep their native inputs as the form controls. The inputs submit, reset, validate, take `label` elements and respond to `fieldset[disabled]`; the hosts add no submitted values and are not form-associated elements. `ngui-listbox` has no form value.

`ngui-combobox` is the exception: it is the only form-associated host, because no native control can submit a selection that differs from its visible text. Put `name` and `required` on the host and give its visible input no `name`; the host submits one entry per selected value. Labels stay on the input, and a disabled ancestor `fieldset` disables the combobox through the form-associated callbacks. Chrome Canary doesn't apply `:user-invalid` to form-associated hosts, so style `ngui-combobox:state(user-invalid)` instead.

`ngui-password-field` hides a revealed password when its form fires `submit` (submit button, `Enter` or `form.requestSubmit()`) or `reset`. Native `form.submit()` fires no `submit` event, so set the host's `revealed` to `false` before calling it, or use `requestSubmit()`.

## Component Coverage

All 39 components in Base UI's component index, and how each is covered: a registered `ngui-*` element, a plain-HTML native recipe, or the planned change that will deliver it.

| Base UI component | Coverage | Example |
| --- | --- | --- |
| Accordion | element (`ngui-accordion`) | [Plain HTML example](examples/index.html) |
| Alert Dialog | planned: `add-overlays-and-feedback` | — |
| Autocomplete | element (`ngui-autocomplete`) | [Plain HTML example](examples/index.html) |
| Avatar | planned: `add-overlays-and-feedback` | — |
| Button | recipe | [Recipes example](examples/recipes.html) |
| Checkbox | element (`ngui-checkbox`) | [Plain HTML example](examples/index.html) |
| Checkbox Group | element (`ngui-checkbox-group`) | [Plain HTML example](examples/index.html) |
| Collapsible | planned: `add-overlays-and-feedback` | — |
| Combobox | element (`ngui-combobox`) | [Plain HTML example](examples/index.html) |
| Context Menu | planned: `add-menus-and-navigation` | — |
| Dialog | element (`ngui-dialog`) | [Plain HTML example](examples/index.html) |
| Drawer | planned: `add-overlays-and-feedback` | — |
| Field | recipe | [Recipes example](examples/recipes.html) |
| Fieldset | recipe | [Recipes example](examples/recipes.html) |
| Form | recipe | [Recipes example](examples/recipes.html) |
| Input | recipe | [Recipes example](examples/recipes.html) |
| Listbox | element (`ngui-listbox`) | [Plain HTML example](examples/index.html) |
| Menu | planned: `add-menus-and-navigation` | — |
| Menubar | planned: `add-menus-and-navigation` | — |
| Meter | recipe | [Recipes example](examples/recipes.html) |
| Navigation Menu | planned: `add-menus-and-navigation` | — |
| Number Field | element (`ngui-number-field`) | [Plain HTML example](examples/index.html) |
| OTP Field | element (`ngui-otp-field`) | [Plain HTML example](examples/index.html) |
| Password Field | element (`ngui-password-field`) | [Plain HTML example](examples/index.html) |
| Popover | element (`ngui-popover`) | [Plain HTML example](examples/index.html) |
| Preview Card | planned: `add-overlays-and-feedback` | — |
| Progress | recipe | [Recipes example](examples/recipes.html) |
| Radio Group | element (`ngui-radio-group`) | [Plain HTML example](examples/index.html) |
| Scroll Area | planned: `add-overlays-and-feedback` | — |
| Select | recipe | [Recipes example](examples/recipes.html) |
| Separator | recipe | [Recipes example](examples/recipes.html) |
| Slider | element (`ngui-slider`) | [Plain HTML example](examples/index.html) |
| Switch | element (`ngui-switch`) | [Plain HTML example](examples/index.html) |
| Tabs | element (`ngui-tabs`) | [Plain HTML example](examples/index.html) |
| Toast | planned: `add-overlays-and-feedback` | — |
| Toggle | element (`ngui-toggle`) | [Plain HTML example](examples/index.html) |
| Toggle Group | element (`ngui-toggle-group`) | [Plain HTML example](examples/index.html) |
| Toolbar | planned: `add-menus-and-navigation` | — |
| Tooltip | element (`ngui-tooltip`) | [Plain HTML example](examples/index.html) |

## Development

### Prerequisites

- **pnpm 10.14 or later.** The project pins its toolchain in `package.json`: pnpm switches itself to the pinned version (`packageManager`, `12.30.1`) and downloads the pinned Node.js (`devEngines.runtime`, `24.24.0`) when needed, so you don't install Node.js separately for this project. npm is refused (`EBADDEVENGINES`); use pnpm for every command.
- **Chrome Canary** for the verification suite in `tests/browser/`. It's looked for in the standard install location for each platform:
  - Windows: `%LOCALAPPDATA%\Google\Chrome SxS\Application\chrome.exe` or `C:\Program Files\Google\Chrome SxS\Application\chrome.exe`
  - macOS: `/Applications/Google Chrome Canary.app`
  - Linux: `/usr/bin/google-chrome-canary` or `/opt/google/chrome-canary/chrome`

  Set `NGUI_CANARY_PATH` for any other location (see [Environment Overrides](#environment-overrides)). The suite fails instead of falling back to another browser.
- **Playwright's bundled Chromium** for the Storybook story tests, installed in the setup steps below.

Canary updates itself daily and older builds can't be installed, so a run reproduces the [Verified Environment](#verified-environment) only while that build is current. Each full run records the build it used in [reports/canary-environment.json](reports/canary-environment.json).

### Setup

```bash
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
```

`--frozen-lockfile` installs exactly the versions in `pnpm-lock.yaml` and fails instead of updating it.

### Commands

| Command | What it does |
| --- | --- |
| `pnpm run build` | Builds `dist/index.mjs`, its type declarations and `dist/positioning.css` |
| `pnpm run typecheck` | Type-checks the project with `tsc --noEmit` |
| `pnpm run test:canary` | Builds `dist/`, then runs the Chrome Canary verification suite (`tests/browser/**/*.test.ts`) once and writes [reports/canary-environment.json](reports/canary-environment.json) |
| `pnpm exec vitest run` | Runs both test projects once: the Canary suite and the Storybook story tests (bundled Chromium). Run `pnpm run build` first, because the registration checks load `dist/index.mjs` |
| `pnpm run test` | Same as above in watch mode |
| `pnpm run storybook` | Starts Storybook at `http://localhost:6006` |
| `pnpm run build-storybook` | Builds a static Storybook into `storybook-static/` |

### Running the Examples

The examples load `dist/index.mjs` as an ES module, so they need a build and an HTTP server rather than `file://`. Serve the repository root with any static server, for example:

```bash
pnpm run build
pnpm dlx serve .
```

Then open `/examples/index.html` (all elements) and `/examples/recipes.html` (native recipes, no library) on the printed address.

## Chrome Canary Compatibility

The primitive verification suite targets an explicit Chrome Canary executable (no other browser is substituted and no polyfills are used). Every run launches Canary via Playwright's `browserType.launch()`, which starts from a fresh temporary profile rather than your personal browser profile. At the end of the run, [reports/canary-environment.json](reports/canary-environment.json) records the detected build, platform, user agent, and launch options alongside the overall result and per-file pass, fail, skip, and pending counts. Each primitive has its own test file; shared checks such as registration and positioning are listed separately. If the environment test doesn't collect metadata (for example, Canary fails to launch), `browser` and `launchOptions` are `null`.

Only a run of the whole suite writes that file. A run that leaves out a test file, skips or leaves pending any test (including through `-t`, a line filter or `.only`), or is interrupted writes the untracked `reports/canary-environment.filtered.json` instead.

### Verified Environment

| Field | Value |
| --- | --- |
| Verified date (UTC) | `2026-12-21` (`2026-12-21T00:09:07.573Z`) |
| Browser | Chrome Canary `162.0.8229.0` (automated suite); `162.0.8228.0` for the [Combined Page Verification](#combined-page-verification) |
| Platform | `Windows` (`win32`, `x64`) |
| Executable | `%LOCALAPPDATA%\Google\Chrome SxS\Application\chrome.exe` |
| Required experimental flags | **None** — all probed features pass with browser defaults (`CANARY_EXPERIMENT_ARGS` is `[]`) |
| Baseline launch args | `--no-first-run --no-default-browser-check` |
| Headless | `true` |
| Test command | `pnpm run test:canary` |
| Latest result | 26 test files passed, 587 tests passed (`tests/browser/**/*.test.ts`) |

### Probed Capabilities

| Feature | Probe ID | Required Flags | Affected Primitives and Recipes |
| --- | --- | --- | --- |
| Custom states (`:state()` and `ElementInternals.states`) | `custom-states` | None (default) | `ngui-toggle`, `ngui-dialog`, `ngui-popover`, `ngui-accordion`, `ngui-tooltip`, `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-slider`, `ngui-number-field`, `ngui-password-field`, `ngui-otp-field`, `ngui-listbox`, `ngui-combobox`, `ngui-autocomplete` |
| Invoker commands (`commandfor` and `command`) | `invoker-commands` | None (default) | `ngui-dialog`, `ngui-popover` |
| Focus group navigation (`focusgroup` and `focusgroupstart`) | `focus-group` | None (default) | `ngui-tabs` |
| Focus group axes, wrapping and role tokens (`focusgroup` axes and behavior tokens) | `focus-group-axis` | None (default) | `ngui-toggle-group` |
| Search reveal (`hidden="until-found"` and `beforematch`) | `search-reveal` | None (default) | `ngui-tabs` |
| Grouped disclosures (`details name`) | `grouped-disclosures` | None (default) | `ngui-accordion` |
| Hint interest (`interestfor` and `popover="hint"`) | `hint-interest` | None (default) | `ngui-tooltip` |
| Anchor flipping (`position-area` and `position-try-fallbacks`) | `anchor-flipping` | None (default) | `ngui-popover`, `ngui-tooltip` |
| Canceled activation (prevented click restores native state) | `canceled-activation` | None (default) | `ngui-checkbox`, `ngui-switch`, `ngui-radio-group` |
| `ElementInternals` ARIA (`role` and `ariaReadOnly`) | `internals-aria` | None (default) | `ngui-radio-group`, `ngui-toggle-group`, `ngui-listbox` |
| User validity (`:user-valid` and `:user-invalid` after an edited blur or submission) | `user-validity` | None (default) | Field recipe, Input recipe, Form recipe |
| Custom invoker commands (`command="--*"` dispatching `command` on an `input`) | `custom-commands` | None (default) | `ngui-number-field`, `ngui-password-field`, `ngui-combobox`, `ngui-autocomplete` |
| Vertical range input (`writing-mode: vertical-lr` keyboard and orientation) | `vertical-range` | None (default) | `ngui-slider` |
| Input selection change (`selectionchange` on `input`) | `input-selectionchange` | None (default) | `ngui-otp-field` |
| Customizable select (`appearance: base-select`, `::picker(select)` and `selectedcontent`) | `customizable-select` | None (default) | Select recipe |
| Focus group listbox behavior (`focusgroup="listbox"` keys, single tab stop, `wrap` and `inline`) | `focus-group-listbox` | None (default) | `ngui-listbox` |
| ARIA element reflection (`ariaActiveDescendantElement` and `ariaControlsElements`) | `aria-element-reflection` | None (default) | `ngui-combobox`, `ngui-autocomplete` |
| Form-associated custom elements (form value, validity anchor and form callbacks) | `form-associated` | None (default) | `ngui-combobox` |
| Popover source anchoring (`showPopover({ source })` anchors `position-area`) | `popover-source-anchor` | None (default) | `ngui-combobox`, `ngui-autocomplete` |

`ngui-tabs` and `ngui-toggle-group` are not listed for custom states: `ngui-tabs` exposes selection through `aria-selected` on the tab buttons and its read-only `selectedId` property, and `ngui-toggle-group` exposes pressed state through `aria-pressed` on its `ngui-toggle` items and its managed `focusgroup` attribute, without using `ElementInternals.states` or `:state()`. The Button, Separator and Fieldset recipes rely on baseline native HTML behavior (native `button`, `hr` / `role="separator"`, and `fieldset[disabled]`) and need no Canary-specific probe; their checks run in `tests/browser/recipes.test.ts` as part of the same suite.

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
- **Read-only semantics (platform accessibility API)**: CDP omits the read-only property for checkbox, switch and radio group nodes, so check it outside the automated suite. On one page, place a `readonly` and a writable instance of each of `ngui-checkbox`, `ngui-switch` and `ngui-radio-group`, launch Canary with `--force-renderer-accessibility`, and inspect them with Accessibility Insights, `inspect.exe` or another MSAA client. Each read-only instance must report the read-only state (`STATE_SYSTEM_READONLY`, `0x40`) and its writable pair must not.
  - Verified on `2026-12-20` through MSAA in headed Chrome Canary `162.0.8228.0` (`Windows`, `x64`, clean profile, `dist/index.mjs`): **passed** for all three pairs. The individual radio inside the read-only group does **not** report read-only; only the group does.
- **Screen reader & accessibility tooling**: Check accessible names, roles, descriptions, and state announcements across all eighteen elements (`ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, `ngui-tooltip`, `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-toggle-group`, `ngui-slider`, `ngui-number-field`, `ngui-password-field`, `ngui-otp-field`, `ngui-listbox`, `ngui-combobox`, `ngui-autocomplete`) and all nine native recipes (including merged `aria-describedby` descriptions on tooltip triggers and invalid/error descriptions on Field, Input and Form recipes).
  - Verified with automated **NVDA `2026.3.2`** via **Guidepup `0.41.0`** alongside `axe-core 4.14.1` and CDP AXTree checks (see [Combined Page Verification](#combined-page-verification) below).
- **Real keyboard & pointer flows**: Verify focus order, `Escape` dismissal and focus return, hover transfer onto `popover="hint"` tooltips, and coexistence of nested controls (such as a tooltip inside an open auto popover).
- **Password manager (`ngui-password-field`)**: In a clean profile started without automation flags, run `pnpm run build` and `node tests/fixtures/password-manager/server.mjs`, open the printed URL, type a test username and a new password, reveal it and submit. Canary must still offer to save the password. The fixture POSTs to a local endpoint that discards the body; [examples/index.html](examples/index.html) cancels submission, so it can't be used for this check.
  - Verified on `2026-12-20` in headed Chrome Canary `162.0.8228.0` (`Windows`, `x64`, fresh profile, input driven over CDP, prompt read through UI Automation): **passed** - revealing kept the typed value, submitting hid the password again, and Canary showed **Save password?**.

### Combined Page Verification

Verified [examples/index.html](examples/index.html) (loading `dist/index.mjs` over HTTP with zero global CSS, theme, or build step, plus a separate pass with `dist/positioning.css` injected) and [examples/recipes.html](examples/recipes.html) (plain HTML with no package import, module script, or library stylesheet) on `2026-12-20` in Chrome Canary `162.0.8228.0` (`Windows`, `win32`, `x64`, clean temporary profile, scripted keyboard and pointer input, baseline args `--no-first-run --no-default-browser-check`, **no experimental flags**):

- **Console / page errors**: `0` console errors, `0` page errors on both pages.
- **Accessibility tooling (`axe-core 4.14.1`)**: `0` violations on both pages across `resting-default`, `form-controls-interacted`, `standalone-dialog-open`, `toggle-group-dialog-open`, `nested-popover-and-tooltip-open`, `nested-dialog-accordion-open`, `with-positioning-css`, `number-field-dialog-open`, `value-inputs-revealed-complete`, `value-inputs-disabled`, `listbox-range-selected`, `autocomplete-open-highlighted`, `autocomplete-empty-state`, `combobox-dialog-open-highlighted`, `combobox-empty-state`, `recipes-select-picker-open`, `recipes-select-chosen`, `recipes-progress-indeterminate`, `recipes-progress-complete`, `recipes-resting-default`, `recipes-button-loading`, `recipes-validation-errors-visible`, `recipes-fieldset-disabled`, and `recipes-server-error-visible`. One `incomplete` `color-contrast` item appeared only on `#nested-trigger-help` while the unstyled `popover="hint"` overlapped it without `positioning.css`. The stepper buttons report an `incomplete` `label-content-name-mismatch`, because their visible text is `-` / `+` and their names are spelled out. The two empty-state scans report an `incomplete` `aria-required-children`, because every option in the list is filtered out, and the open Select picker reports an `incomplete` `color-contrast` for the text it covers. axe-core can't see a role set through `ElementInternals` and reported the `ngui-listbox` options as orphaned (`aria-required-parent`), although Canary's accessibility tree exposes the named listbox; [examples/index.html](examples/index.html) therefore also sets `role="listbox"` on that host.
- **Combined page results by element and nested combination**:

| Scope | Checks Run (Keyboard, Pointer, AX Tree) | Result |
| --- | --- | --- |
| Registration | All eighteen hosts (`ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, `ngui-tooltip`, `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-toggle-group`, `ngui-slider`, `ngui-number-field`, `ngui-password-field`, `ngui-otp-field`, `ngui-listbox`, `ngui-combobox`, `ngui-autocomplete`) upgraded in place via `defineAll()` and reported in the live registration list | Passed |
| `ngui-toggle` | Initial `pressed` / `:state(pressed)` / AX `pressed: "true"`, click, `Space`, and `Enter` toggling `aria-pressed`, host state and AX pressed | Passed |
| `ngui-dialog` | `Enter` open, `:state(open)`, AX `dialog` role / name `Settings` / `modal: true`, background inertness (`Mute` absent from AX tree), `Escape` close & focus return; pointer `Done` close & focus return | Passed |
| `ngui-popover` | Click toggle, `aria-expanded` / `:state(open)`, `Escape` close & focus return, outside click light dismiss and focus behavior | Passed |
| `ngui-tooltip` | `Tab` focus interest without moving focus, AX `role: "tooltip"` & description `"Supplemental tooltip text."`, `Escape` keeping focus on trigger, pointer hover open and leave close | Passed |
| `ngui-tabs` | `ArrowRight`/`ArrowLeft` wrap, panels toggling, `Tab` into panel, `Shift+Tab` back to selected tab, AX `tablist`/`tab`/`tabpanel` & `selected` | Passed |
| `ngui-accordion` | Independent mode: both items open together, `Space` & `Enter` toggle, `:state(open)` clears when all closed, AX `DisclosureTriangle` `expanded` | Passed |
| `ngui-checkbox`, `ngui-switch` | Email and SMS labels, mixed checkbox and switch via label click and `Space`; `:state(checked|indeterminate)`; AX `checkbox` `checked: true/false/mixed` and `switch` `checked: true/false`, focusable | Passed |
| `ngui-checkbox-group` | Outer parent starts half/mixed, label selects all, member toggles reconcile parent half/checked, nested `Project updates` group stays isolated; native form reset resynchronizes parent and members | Passed |
| `ngui-radio-group` | Label click and arrow-key selection, AX `radiogroup` / `radio` `checked` and live `value` | Passed |
| `ngui-toggle-group` | Horizontal `focusgroup="toolbar inline wrap"`, group AX role `group`, single selection (`Bold`/`Italic`/`Underline`), `ArrowRight`/`ArrowLeft` wrapping, `Space`, group `disabled` propagation | Passed |
| Account form and nested fieldsets | Submit contains exactly the named native inputs' entries (only the checked ones for checkboxes and radios) with no duplicate host values; `form.reset()` restores native states and host states; `fieldset[disabled]` disables native and library-wrapped controls (`:disabled` / AX `disabled: true`) and re-enables | Passed |
| `ngui-dialog` → `ngui-toggle-group` | Modal `Text alignment` dialog opens, `Left` starts pressed, `ArrowRight`/`ArrowLeft` cycle and wrap `Left`/`Center`/`Right`, `Space` selects `Center`, `Done` closes and restores focus to opener | Passed |
| Nested `ngui-popover` → `ngui-tooltip` | `Enter` opens popover, `Tab` opens hint without dismissing parent; merged `aria-describedby` exposes `"Additional help text. Hint inside open popover."` with no duplicates; `Escape` closes both and restores opener focus with `aria-expanded="false"` | Passed (note below) |
| Nested `ngui-tabs` → `ngui-toggle` | `Tab` enters panel to toggle button, `Space` toggles without submitting `<form>`, `Shift+Tab` returns to selected tab | Passed |
| Nested `ngui-dialog` → `ngui-accordion[exclusive]` | Modal autofocus lands on input, opening `Privacy` closes `General`, `Space` collapses final item and clears `:state(open)`, close button restores focus to opener | Passed |
| `ngui-slider` | Arrow, `PageUp`, `Shift+Arrow` and `End` (stops at the `min-steps-between` gap), pointer drag with `:state(dragging)`, formatted `output` and `aria-valuetext`, position properties, AX `slider` names | Passed |
| `ngui-number-field` | Stepper click, `Enter` and `Space`, `ArrowUp`, `Shift+ArrowUp`, press-and-hold, `aria-disabled` at `min`, AX `spinbutton`; inside a modal `ngui-dialog`, stepping, `Escape` and focus return | Passed |
| `ngui-password-field`, `ngui-otp-field` | Reveal by `Space`, `Enter` and click; code filtering, slot mirroring, `:state(complete)`, AX `textbox`; submit carries the typed values and hides the password; reset restores defaults; `fieldset[disabled]` disables toggle and stepper buttons | Passed |
| `ngui-listbox` | Single tab stop, arrows, `Home`/`End`, `Space` and `Enter` toggling, `Shift+Arrow` range, typeahead, pointer toggle, disabled option, AX `listbox` `multiselectable` and `option` `selected` | Passed |
| `ngui-autocomplete` | `open-on-click`, inline completion, filtering, arrow highlight and active descendant, `Enter` and pointer choice with one `input` and one `change`, empty state, `Escape`, `--clear`, AX `combobox` `autocomplete` / `expanded` | Passed |
| `ngui-combobox` in `ngui-dialog` | Filtering, `Enter` and pointer choice with one `change`, trigger button, empty state, `Escape` closing the popup before the dialog, text revert on leaving, `--clear`, submitted value, form reset, AX `combobox` | Passed |
| Optional `dist/positioning.css` | Popover opens with `0` axe violations; both picker popups sit beside their inputs at the input width; anchor placement and flipping are covered by `tests/browser/positioning.test.ts` | Passed |

- **Native recipes page results**:

| Recipe | Checks Run (Keyboard, Pointer, AX Tree) | Result |
| --- | --- | --- |
| Page boundary | Nine recipe sections, no package import or module script, no `ngui-*` tags defined, no library stylesheet, inline non-module script | Passed |
| Button | Pointer click, `Enter` and `Space` on `type="button"` run the action without submitting; explicit submit works; loading button stays focused with `aria-disabled="true"`, AX `disabled: true` / `focusable: true`, guarded click/`Enter`/`Space`; reset restores it; link-styled action stays an anchor | Passed |
| Input | Quiet initial state (hidden error, no `:user-invalid`, error absent from AX description), untouched blur stays quiet, edited-then-empty blur and empty submit show `:user-invalid` / visible error / `aria-invalid="true"` / AX `invalid: "true"` with error in description, valid entry shows `:user-valid`, hides and removes error from description, and submits | Passed |
| Field | Same quiet initial, submit-blocking invalid state, `:user-invalid`, visible error and AX `invalid: "true"` description lifecycle; valid submission clears the error and saves | Passed |
| Separator | Horizontal `hr` and vertical `role="separator"` expose AX `separator` role with `horizontal` / `vertical` orientation, neither focusable, skipped by `Tab` | Passed |
| Fieldset | Toggle via `Space` disables the fieldset; native and `ngui-checkbox`-wrapped inputs match `:disabled`, expose AX `disabled: true`, and ignore forced pointer clicks; re-enabling restores typing and checkbox activation | Passed |
| Form | Empty submit blocked with `:user-invalid` and visible error; `setCustomValidity()` + `reportValidity()` applies server error, `customError: true`, visible error, AX `invalid: "true"` and server message in description, blocks submit (`:user-invalid` also matches here because a submission was already attempted; a first server error stays visible across blur without it); clearing restores valid state, hides error, clears AX invalid/description and next submit succeeds | Passed |
| Meter | AX `meter` named by its `label`; keyboard change of the simulated reading updates value text and `aria-valuetext` | Passed |
| Progress | Starts `:indeterminate`; `Enter` and clicks advance to completion and remove `aria-busy`; restart returns to indeterminate; AX `progressbar` named by its `label` | Passed |
| Select | `Enter`, arrows, typeahead and pointer choice with one `input` and one `change`, `Escape`, `selectedcontent` mirroring, required placeholder, submit, reset, AX `combobox` value and `expanded` | Passed |

- **Observed native Canary note (`ngui-popover` → `ngui-tooltip` `Escape`)**: When a `popover="hint"` is open inside an open `popover="auto"` and focus is on the nested tooltip trigger, pressing `Escape` once closes **both** the hint and the containing `popover="auto"`, restoring focus to the popover opener. A standalone plain-HTML probe (no custom elements) confirmed the same native event order in Chrome Canary `162.0.8227.0`: `["tip:open->closed", "pop:open->closed"]` with focus returned to the popover opener. This native dismissal behavior is intentionally preserved without custom `Escape` interception; it is documented as an exception in [openspec/changes/add-headless-ui-primitives/specs/tooltip/spec.md](openspec/changes/add-headless-ui-primitives/specs/tooltip/spec.md) and covered by a regression test in [tests/browser/tooltip.test.ts](tests/browser/tooltip.test.ts).
- **Issue caught and resolved in the Select recipe**: typing `k` did not reach **Kiwi**, because native typeahead matched the leading emoji of each option. The icon options now repeat their text in `label`, and [tests/browser/recipes.test.ts](tests/browser/recipes.test.ts) covers it.
- **Screen reader verification (NVDA `2026.3.2` via Guidepup `0.41.0`, `2026-12-20`)**: Verified against both [examples/index.html](examples/index.html) and [examples/recipes.html](examples/recipes.html) over HTTP in a visible Chrome Canary `162.0.8228.0` window (`win32`, `x64`, clean temporary profile, baseline args `--no-first-run --no-default-browser-check`, **no experimental flags**):
  - Combined page:
    - `ngui-toggle` (`Mute`): `"Toggle, region, Mute, toggle button, pressed"` → `Space` → `"not pressed"` → `Enter` → `"pressed"`.
    - `ngui-dialog` (`Settings`): `"Settings, dialog, Modal dialog content.. Done, button"` → `Escape` → `"Dialog, region, Open dialog, button"`.
    - `ngui-popover` (`Toggle popover`): `"Popover, region, Toggle popover, button, collapsed"` → `Space` → `"expanded"` → `Escape` → `"collapsed"`.
    - `ngui-tooltip` (`Info`): `"Tooltip, region, Info, button, Supplemental tooltip text."`.
    - `ngui-tabs` (`Example tabs`): `"Example tabs, tab control. One, tab, selected, 1 of 2"`; `ArrowRight`/`ArrowLeft` announced `"Two, tab, selected, 2 of 2"` / `"One, tab, selected, 1 of 2"`; `Tab` entered `"One, property page, First panel content."`; `Shift+Tab` returned to tab `One`.
    - `ngui-accordion` (standalone independent): `"First section, button, expanded"` → `Space` → `"collapsed"`; `"Second section, button, collapsed"` → `Enter` → `"expanded"`.
    - `ngui-checkbox` and `ngui-checkbox-group`: `"Select all notifications, check box, half checked"` → `Space` → `"checked"`; `"Channels, grouping, Email, check box, checked"` → `Space` → `"not checked"`; parent re-announced `"Select all notifications, check box, half checked"`; `"Project updates, grouping, Select all project updates, check box, checked"` with `Comments` and `Mentions` checked; mixed standalone `"Mixed selection, check box, half checked"` → `Space` → `"checked"`.
    - `ngui-radio-group`: `"Delivery speed, grouping. Standard, radio button, checked, 1 of 3"` → `ArrowRight` → `"Express, radio button, checked, 2 of 3"` → `ArrowLeft` → `"Standard, radio button, checked, 1 of 3"`.
    - `ngui-switch`: `"Product updates, switch, on"` → `Space` → `"off"` → `Space` → `"on"`.
    - `ngui-slider`: `"Price range, grouping. Minimum price, slider, $100.00"`; `ArrowRight` → `"$105.00–$400.00. $105.00"` (the `output` is announced as a status, then the thumb); `"Maximum price, slider, $400.00"`; after **Reset**, `"$100.00–$400.00"`.
    - `ngui-number-field`: `"Decrease quantity, button"`; `"Quantity, spin button, editable, 1"`; `ArrowUp` → `"2"`; `"Increase quantity, button"`. Activating a stepper button announces nothing; the new value is read on returning to the input (`"3"`). In the dialog, the first `Escape` in focus mode may be consumed by NVDA before the dialog closes and focus returns to the opener.
    - `ngui-password-field`: `"New password, edit, protected, blank"`; `"Show password, toggle button, not pressed"` → `Space` → `"pressed"`, after which the input is read in plain text → `Space` → `"not pressed"`.
    - `ngui-otp-field`: `"Six-digit code, edit, blank"`, then the typed `"123456"`; the slots are not announced; blank again after reset.
    - `ngui-listbox`: `"Toppings, list. Basil, 1 of 4"`; `ArrowDown` → `"Mushroom, not selected, 2 of 4"`; `Space` → `"selected"` → `Space` → `"not selected"`; `Shift+ArrowDown` → `"Olive, 3 of 4"`; `End` → `"Pineapple (sold out), unavailable, 4 of 4"`. NVDA announces only the unselected state when focus moves, so a selected option is read without a state.
    - `ngui-autocomplete`: `"Search seas, combo box, collapsed, has auto complete, editable, blank"`; typing `b` → `"altic Sea selected. expanded"`; `ArrowDown` → `"Seas, list. Baltic Sea, 1 of 2"` → `ArrowDown` → `"Black Sea, 2 of 2"`; `Enter` → `"Search seas, combo box, collapsed, ... Black Sea"`.
    - `ngui-combobox`: `"Country, combo box, collapsed, has auto complete, editable, blank"`; `ArrowDown` → `"Countries, list. Canada, 1 of 4"` → `ArrowDown` → `"Cameroon, 2 of 4"`; `Enter` → `"Country, combo box, collapsed, ... Cameroon"`. The first `Escape` is consumed by NVDA leaving focus mode; the second closes the popup and keeps the dialog open.
    - `ngui-toggle-group`: `"Toggle Group, region, Text style, grouping, Bold, toggle button, not pressed"`; with NVDA focus mode enabled for arrow keys, `ArrowRight` → `"Italic, toggle button, pressed"` → `ArrowRight` → `"Underline, toggle button, not pressed"` → `Space` → `"pressed"`. Inside the modal dialog, `Left, toggle button, pressed` → `ArrowRight` → `"Center, toggle button, not pressed"` → `Space` → `"pressed"` → `Tab` → `"Done, button"` → `Enter` → `"Open dialog with toggle group, button"`.
    - Nested `ngui-popover` → `ngui-tooltip`: `Enter` → `"expanded"`; `Tab` to trigger → `"Nested info, button, Additional help text. Hint inside open popover."` (no duplicate text); `Escape` → `"Open popover with tooltip, button, collapsed"`.
    - Nested `ngui-tabs` → `ngui-toggle`: `"Nested control tabs, tab control. Controls, tab, selected, 1 of 2"` → `Tab` → `"Enable notifications, toggle button, not pressed"` → `Space` → `"pressed"` → `Shift+Tab` → selected `Controls` tab.
    - Nested `ngui-dialog` → `ngui-accordion[exclusive]`: `"Preferences, dialog ... Display name, edit, blank"` → `Tab` → `"General, button, expanded"` → `Tab` → `"Privacy, button, collapsed"` → `Space` → `"expanded"` → `Space` → `"collapsed"` → `Tab` → `"Close preferences, button"` → `Enter` → `"Open dialog with accordion, button"`.
  - Native recipes page:
    - Button: `"Run action, button"`, `"Submit order, button"`, `"Save changes, button"` → `Enter` → `"Loading request 1. Saving.... unavailable"` / `"Saving..., button, unavailable"` → reset → `"Save changes, button"`, `"Link-styled action, same page, link"`.
    - Input: initial `"Work email, edit, required, We only use this address for receipts., ... blank"` without the hidden error; empty submit → `"Work email, edit, required, invalid entry, We only use this address for receipts. Enter a valid work email."`; valid entry announced `"Work email, edit, required, We only use this address for receipts., selected person at example dot com"`.
    - Field: initial `"Full name, edit, required, Shown on your public profile., ..."` without the hidden error; empty submit → `"Full name, edit, required, invalid entry, Shown on your public profile. Enter your full name."`; valid entry announced `"Full name, edit, required, Shown on your public profile., selected Ada Lovelace"` without the error.
    - Separator: NVDA browse-mode separator navigation announced `"Separator, region, separator"` and `"separator"` for the two recipe separators.
    - Fieldset: `"Billing details, grouping. Company name, edit, blank"`, `"Email receipts, check box, not checked"`, `"Send invoice copies, check box, not checked"` (library-wrapped native input), `"Disable billing details, check box, not checked"`; after disabling, `Tab` skipped every fieldset control to the Form recipe email and `Shift+Tab` returned to `"Disable billing details, check box, checked"`, then `Space` re-enabled the fieldset.
    - Form: server error via `reportValidity()` focused the email and announced `"Work email, edit, required, invalid entry, We only use this address for receipts. This email is already registered."`; after clearing, the email was announced as `"Work email, edit, required, We only use this address for receipts., selected person at example dot com"` without the server error.
    - Meter: `"Storage used, progress bar, 6 GB of 10 GB used"`; `"Room humidity, progress bar, 45 percent relative humidity"`, then `46` after the reading changes. NVDA calls a Canary `meter` a progress bar.
    - Progress: indeterminate `"Upload report, busy indicator"`; `Enter` on **Advance upload** → `"Uploading: 30 percent"`; the progress element then reads `"Upload report, progress bar, Uploading: 30 percent"`.
    - Select: `"Fruit, combo box, Choose a fruit, collapsed, required, invalid entry"`; `Enter` → `"expanded. list. Choose a fruit, 1 of 6"`; `ArrowDown` → `"Citrus, grouping. Lemon, not selected, 2 of 6"` → `ArrowDown` → `"Orange, not selected, 3 of 6"`; `Enter` → `"Fruit, combo box, Orange, collapsed, required"`; typing `k` in the reopened picker → `"Kiwi, not selected, 6 of 6"`.
- **Issue caught and resolved during earlier NVDA testing**: Before the fix, pressing `Escape` while focus was inside an open `ngui-popover` caused Chrome to fire `beforetoggle` (`open->closed`), restore focus to the invoker while `:popover-open` was already `false`, and only later fire `toggle` — so NVDA announced stale `"Open popover with tooltip, button, expanded"`. Fixed in [src/popover.js](src/popover.js) by handling `beforetoggle` (`event.newState === 'closed'`) to clear `:state(open)` and `aria-expanded="false"` before native focus restoration runs (with `toggle` still reconciling final state). Added a regression check in [tests/browser/popover.test.ts](tests/browser/popover.test.ts); the automated suite (`17` files / `243` tests passed) and the NVDA re-check on `162.0.8227.0` confirm `Escape` announces `"Open popover with tooltip, button, collapsed"`.
