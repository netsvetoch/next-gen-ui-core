# tsdown-starter

A starter for creating a TypeScript package.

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

The primitive verification suite targets an explicit Chrome Canary executable (no other browser is substituted and no polyfills are used). Every run launches Canary via Playwright's `browserType.launch()`, which starts from a fresh temporary profile rather than your personal browser profile, and writes the detected build, platform, user agent, and launch options to [reports/canary-environment.json](reports/canary-environment.json).

### Verified Environment

| Field | Value |
| --- | --- |
| Verified date (UTC) | `2026-12-19` (`2026-12-19T21:28:29.865Z`) |
| Browser | Chrome Canary `162.0.8227.0` |
| Platform | `Windows` (`win32`, `x64`) |
| Executable | `%LOCALAPPDATA%\Google\Chrome SxS\Application\chrome.exe` |
| Required experimental flags | **None** — all probed features pass with browser defaults (`CANARY_EXPERIMENT_ARGS` is `[]`) |
| Baseline launch args | `--no-first-run --no-default-browser-check` |
| Headless | `true` |
| Test command | `pnpm run test:canary` |
| Latest result | 2 test files passed, 10 tests passed (`tests/browser/canary-environment.test.ts`, `tests/browser/capabilities.test.ts`) |

### Probed Capabilities

| Feature | Probe ID | Required Flags | Affected Primitives |
| --- | --- | --- | --- |
| Custom states (`:state()` and `ElementInternals.states`) | `custom-states` | None (default) | `ngui-toggle`, `ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-tooltip` |
| Invoker commands (`commandfor` and `command`) | `invoker-commands` | None (default) | `ngui-dialog`, `ngui-popover` |
| Focus group navigation (`focusgroup` and `focusgroupstart`) | `focus-group` | None (default) | `ngui-tabs` |
| Search reveal (`hidden="until-found"` and `beforematch`) | `search-reveal` | None (default) | `ngui-tabs` |
| Grouped disclosures (`details name`) | `grouped-disclosures` | None (default) | `ngui-accordion` |
| Hint interest (`interestfor` and `popover="hint"`) | `hint-interest` | None (default) | `ngui-tooltip` |
| Anchor flipping (`position-area` and `position-try-fallbacks`) | `anchor-flipping` | None (default) | `ngui-popover`, `ngui-tooltip` |

### Environment Overrides

- `NGUI_CANARY_PATH`: Override the Chrome Canary executable path. Standard Windows, macOS, and Linux Canary install locations are checked automatically; if no executable is found, the suite fails explicitly instead of falling back to bundled Chromium.
- `NGUI_CANARY_FLAGS`: Space-separated extra Chrome launch flags appended after `CANARY_BASELINE_ARGS` and `CANARY_EXPERIMENT_ARGS`. Do not pass `--user-data-dir` here; Playwright rejects it under `browserType.launch()` and manages an isolated temporary profile automatically.

### Reproducing With a Clean Profile

1. Run the automated verification suite (uses a fresh temporary profile automatically):

   ```bash
   pnpm run test:canary
   ```

2. Inspect `reports/canary-environment.json` and confirm the reported `browser.version`, `browser.platform`, and `launchOptions.args` match the expected build and flags.
3. For manual checks in a clean visible window (with no saved `chrome://flags` or extensions), launch Canary with a fresh temporary profile directory:

   ```powershell
   $profileDir = Join-Path $env:TEMP ('ngui-canary-' + [guid]::NewGuid().ToString('N'))
   & "$env:LOCALAPPDATA\Google\Chrome SxS\Application\chrome.exe" --user-data-dir="$profileDir" --no-first-run --no-default-browser-check
   ```

### Manual Checks

Automated probes do not cover browser UI chrome or assistive-technology announcements. Before claiming support for the implemented primitives (and whenever advancing the target Canary build), manually verify on the clean profile above:

- **Find in Page (`Ctrl+F` / `Cmd+F`)**: Confirm searching for text inside an inactive `hidden="until-found"` tab panel reveals the matching panel and fires `beforematch` (the automated `search-reveal` probe uses fragment navigation to exercise the reveal path).
- **Screen reader & accessibility tooling**: Check accessible names, roles, descriptions, and state announcements across `ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, and `ngui-tooltip` (including merged `aria-describedby` descriptions on tooltip triggers).
- **Real keyboard & pointer flows**: Verify focus order, `Escape` dismissal and focus return, hover transfer onto `popover="hint"` tooltips, and coexistence of nested controls (such as a tooltip inside an open auto popover).
