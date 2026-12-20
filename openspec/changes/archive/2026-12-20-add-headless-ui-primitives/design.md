# Design

## Context

The current `src/index.ts` and `tests/index.test.ts` contain only the `fn()` starter. The package exports `dist/index.mjs`, tsdown generates declarations and exports, and `tsconfig.json` lists ES and Node types without the DOM. Storybook already discovers JavaScript stories through HTML Vite and includes the accessibility addon. Vitest currently defines only a Storybook project running Playwright's Chromium. That run cannot establish Chrome Canary compatibility.

## Goals / Non-Goals

**Goals:** Keep the published module directly usable from a static HTML page. Make each state observable through platform selectors or properties. Preserve native controls, author-provided content, focus and event listeners across upgrades.

**Non-Goals:** Server rendering infrastructure, framework bindings, a general component base class, theme tokens, form submission by Toggle, interactive tooltips and compatibility layers for older engines.

## Decisions

### 1. Explicit registration and browser distribution

Use `src/index.js` as the plain JavaScript entry and one autonomous `HTMLElement` subclass per primitive. Export `defineAll()` without running it during import. Check all six names in `customElements` first. Reuse matching constructors and reject a different constructor under any reserved name before defining missing tags. A side-effect import would take that decision away from the page and make collisions harder to handle.

Keep the existing ESM output path. Make tsdown consume the JS entry, ship the optional `./positioning.css` asset separately and verify both exports in the packed file list. Keep TypeScript for development configuration and optional checking of JavaScript with DOM types and JSDoc. Verify declaration generation from JS or remove stale starter declarations; consumers need only a browser. Package naming and publishing remain separate release decisions.

Example of the proposed author experience, assuming the built files are served under `/dist/`:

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

### 2. Enhance light DOM in place

Use direct children for each host's parts, with explicit nested structures for the tablist and dialog contents. Authors provide names, unique IDs and ID references within one tree. Keep native buttons `type="button"` and leave the wrapper out of the tab order. Shadow roots would complicate author styling and references between controls and labels. The cost of light DOM is a documented markup contract.

Attach `ElementInternals` once per instance for primitives that expose derived custom states; `ngui-tabs` is the exception, exposing selection through `aria-selected` on its tab buttons and its read-only `selectedId` property without `ElementInternals` or `:state()`. Read children on connection and reconcile relevant changes using narrowly scoped mutation observers. Abort previous listeners on rebind, disconnect observers on removal and avoid writing unchanged attributes. Handle missing parts by waiting for valid markup; never bind a target outside the host or rewrite its children. Native invoker attributes (`commandfor`, `command` and `interestfor`) remain the author's responsibility even before upgrade; the library does not strip them or intercept native activation on removed triggers, so a removed trigger reinserted with the same target ID continues to operate that surface natively while the host only reflects the surface's native state. Limit cleanup to associations added by the library.

Represent derived states with `ElementInternals.states`; keep accessible state on the actual control. Reflect public boolean inputs by presence. Read the current native state on connection and after native events, which can be coalesced. Direct listeners on surfaces catch non-bubbling `toggle` events. A second event system mirroring every native event would introduce conflicting state and duplicate notifications.

### 3. Let the browser own the top layer

- **Dialog:** Use the illustrated `commandfor` pattern. Read `dialog.open` and synchronize `:state(open)` from native lifecycle events. Preserve the browser's modal inertness, autofocus, `cancel` and `close` behavior. Avoid document-wide key handlers and scripted focus traps.
- **Popover:** Pair a direct button using `command="toggle-popover"` with a direct `[popover="auto"]`. Read `:popover-open` for visibility and synchronize `aria-expanded`. Use the native invoker relationship for focus restoration. If Canary needs help after Escape, restore only when focus was inside and no other destination acquired focus.
- **Tooltip:** Pair a named button or link using `interestfor` with a direct, uniquely identified `[popover="hint"]`. Add `role="tooltip"` and merge its ID into `aria-describedby` once before interaction. Keep author tokens on replacement. Use native interest timing and dismissal; verify hover transfer, description and Escape in Canary. Restrict hints to supplemental text.

The optional stylesheet uses low-specificity selectors scoped to direct surfaces, implicit invoker anchors, `position-area` and `position-try-fallbacks: flip-block`. Reset UA centering only inside the supported positioning rules. Prefer block-end for popovers and block-start for hints. This avoids JS layout measurements and scroll listeners. Without the stylesheet, the browser and consumer determine placement.

### 4. Coordinate selection and disclosure locally

- **Tabs:** Use a named direct `[role="tablist"]` containing `button[role="tab"][id]` controls. Pair each with a direct `[role="tabpanel"][aria-labelledby]` using the tab ID. Use `focusgroup="tablist nomemory wrap"` and place `focusgroupstart` on the selected tab. Confirm the syntax and keyboard behavior in the target build before relying on them. One selection operation handles focus, click, `beforematch` and pair changes; update `aria-selected`, keyboard entry and panel visibility together. Use `hidden="until-found"` for inactive enabled panels and plain `hidden` for unavailable ones. Give a visible text-only panel `tabindex="0"`. A separate roving-tabindex handler would compete with native focus navigation.
- **Accordion:** Accept direct `details` children with plain-text `summary` labels and no author grouping names. For `exclusive`, keep the first open item when switching modes, then assign a unique per-instance `details.name` to the group. Release owned names on mode exit. On transfer, release or reassign owned names during mutation-observer reconciliation. Until then, the browser can still group an item by its source name, so consumers must wait for reconciliation before opening the item to guarantee isolation. Derive `:state(open)` from direct items. Native grouping also handles programmatic opens; a click-only loop would miss them.
- **Toggle:** Use host `pressed` as the single source for the button's `aria-pressed` and host `:state(pressed)`. Reflect `disabled` onto the button. Handle native click once, including keyboard-generated clicks, then emit the specified `change`. A checkbox or switch would imply a form or setting contract outside this button's scope.

### 5. Verify Canary behavior at the browser boundary

Add a dedicated browser test project alongside Storybook. Launch an explicitly selected Chrome Canary executable with a clean profile and recorded flags. Record actual product version, platform, launch arguments, date and test results. Start with defaults; enable individual experiments when required and document their exact names. Accept an API only after the interaction works on that build. A draft specification, an attribute that parses, or bundled Chromium alone cannot establish support.

Exercise native command activation, focus group navigation, search reveal, disclosure grouping, custom state selectors, interest invokers, hint isolation and anchor flipping. Use real keyboard and pointer input. Include manual Find in Page and screen-reader checks when automation cannot verify browser UI or announcements. If a capability fails, report it against the affected primitive and block the support claim until resolved. Keep browser probes in verification tooling so one missing experiment cannot disable unrelated primitives at import time.

## Risks / Trade-offs

- **Canary behavior changes between builds** → Keep a dated, reproducible support record; rerun the checks when advancing the target. No specific build or flag is claimed verified during planning.
- **Author CSS can override visibility or focus** → Demonstrate safe styling using `:state()`, `:focus-visible`, native attributes and `::details-content`. Document the layout implications of `hidden="until-found"` and test the unstyled case.
- **Late markup or nested hosts can create duplicate actions** → Exercise partial connection, replacement, repeated attachment and nested instances with event counts and focus assertions.
- **Accessible names and native semantics vary across assistive technologies** → Inspect computed names, roles and states, and manually check representative keyboard and screen-reader flows alongside automated checks.

## Migration Plan

Replace the starter entry and its test together. Update README examples and package metadata to describe the browser API and the removal of `fn()`. Exercise the packed output from a plain HTML fixture before release. To roll back, restore the previous package and remove the new module and stylesheet references, then reload the page; registered custom elements cannot be unregistered in place.
