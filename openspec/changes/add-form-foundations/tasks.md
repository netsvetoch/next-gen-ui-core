# Tasks

## 1. Probe the new platform dependencies

- [x] 1.1 Add the `canceled-activation`, `internals-aria`, `focus-group-axis` and `user-validity` probes to `tests/browser/capability-probes.ts`, each naming its dependent primitives or recipes. Extend the `custom-states` primitive list. Verify with `pnpm run test:canary` that each probe passes on the documented Canary build, or fails with the feature and the affected primitive named.
- [x] 1.2 Use the `focus-group-axis` probe to choose the toggle-group `focusgroup` behavior token and decide whether an explicit `role="group"` fallback is needed. Use `user-validity` and AXTree checks to decide whether the Field recipe needs author script. Record both decisions in design.md Open Questions as resolved.

## 2. Register the new elements and document coverage

- [x] 2.1 Add placeholder exports for `NguiCheckboxElement`, `NguiCheckboxGroupElement`, `NguiRadioGroupElement`, `NguiSwitchElement` and `NguiToggleGroupElement`, plus five new entries in `ELEMENT_DEFINITIONS` in `src/index.js`. Extend `tests/browser/registration.test.ts` for eleven tags and add a collision test on `ngui-switch`. Verify that `pnpm run test:canary` passes the registration file and `pnpm run typecheck` passes.
- [x] 2.2 Add the README coverage table for all 39 Base UI components (element, recipe or planned change name) and update the registration and migration text that lists tags and exported classes. Add a test that parses the table and checks element rows against `defineAll()` registrations. Verify that the test passes.

## 3. Native recipes

- [x] 3.1 Write Button, Input, Separator, Fieldset, Form and Field recipes as Storybook stories under `src/stories/recipes/` and in `examples/recipes.html`, which does not import the package. Each recipe lists its Base UI parity gaps. Verify that `pnpm build-storybook` succeeds and the example page loads with no console errors.
- [x] 3.2 Add `tests/browser/recipes.test.ts` covering every native-recipes scenario. Include Enter/Space on `type="button"` inside a form, focusable `aria-disabled` loading buttons, quiet initial state and `:user-invalid` after edited blur or submit, quiet untouched blur, error text present in the description only while visible, `setCustomValidity()` round-trips, `fieldset[disabled]` and separator AX roles and orientation. Verify that the file passes in `pnpm run test:canary`.

## 4. Checkbox and switch

- [x] 4.1 Implement the shared checkable-input helper and `ngui-checkbox` in `src/checkbox.js` (`checked`, `indeterminate`, `readonly`, `:state(checked|indeterminate|readonly)`, capture-phase `input` clearing and form `reset` resync). Add `tests/browser/checkbox.test.ts` for every checkbox scenario, plus the shared lifecycle cases from `tests/browser/lifecycle.ts`. Verify that the file passes.
- [x] 4.2 Implement `ngui-switch` in `src/switch.js` on the same helper, with a `role="switch"` default that keeps the author's role and a never-mixed state. Add `tests/browser/switch.test.ts` for every switch scenario and the lifecycle cases. Verify that the file passes.
- [x] 4.3 Add Checkbox and Switch Storybook stories showing `appearance: none` styling with `:state()`-driven indicator and thumb markup, enclosing and sibling labels, and read-only and mixed examples. Verify that `pnpm build-storybook` succeeds and the stories pass the a11y addon.

## 5. Checkbox group

- [x] 5.1 Implement `ngui-checkbox-group` in `src/checkbox-group.js`: live `value` getter and silent setter, nested-group isolation, parent state and capture-phase parent and member reconciliation, and group `disabled` with authored-state restore. Add `tests/browser/checkbox-group.test.ts` for every scenario, including duplicate member values, members added while disabled and bubble listeners seeing settled state. Verify that the file passes.
- [x] 5.2 Add a Storybook story with a labeled group, a parent checkbox and a nested group. Verify that `pnpm build-storybook` succeeds and that `Tab`, `Space` and screen-reader-visible mixed state work in the story.

## 6. Radio group

- [x] 6.1 Implement `ngui-radio-group` in `src/radio-group.js`: `internals.role` and `ariaReadOnly`, owned names released on removal, live `value` with a silent setter, `disabled`, and read-only canceled clicks with scripted arrow focus movement. Add `tests/browser/radio-group.test.ts` for every scenario plus mixed author names, nested groups and lifecycle cases. Verify that the file passes.
- [x] 6.2 Add a Storybook story with a labeled group, a required group inside a form and a read-only example. Verify that `pnpm build-storybook` succeeds and that arrow keys and the single tab stop work in the story.

## 7. Toggle group

- [x] 7.1 Implement `ngui-toggle-group` in `src/toggle-group.js`: item detection from direct `ngui-toggle[value]` children, live `value` with a silent setter, single and `multiple` modes keeping the most recently pressed item for script writes and the first in document order on upgrade or when `multiple` is removed, capture-phase unpressing, the managed `focusgroup` attribute from `orientation` and `noloop`, the group role and `disabled` propagation. Add `tests/browser/toggle-group.test.ts` for every scenario plus lifecycle cases. Confirm `tests/browser/toggle.test.ts` still passes unchanged. Verify that both files pass.
- [x] 7.2 Add horizontal single-selection and vertical `multiple` Storybook stories. Verify that `pnpm build-storybook` succeeds and that arrow navigation, wrapping and `noloop` behave as specified.

## 8. Integration and release checks

- [x] 8.1 Extend `examples/index.html` with all five new elements, including a form with fieldset nesting, and a toggle group inside an `ngui-dialog`. Run `pnpm build`, `pnpm typecheck`, `pnpm build-storybook` and `pnpm run test:canary`. Inspect `pnpm pack` output for the new modules and confirm there are no runtime dependencies.
- [x] 8.2 On the documented Canary build, check the combined page and `examples/recipes.html` with keyboard, pointer, axe-core and a screen reader. Regenerate `reports/canary-environment.json` and update the README Verified Environment, Probed Capabilities and Combined Page Verification sections for all eleven elements and six recipes. Resolve any failed capability before claiming support.

## Workflow follow-up

- Archive `add-form-foundations` after review, then propose `add-value-inputs`, `add-collection-pickers`, `add-menus-and-navigation` and `add-overlays-and-feedback` as separate changes, updating the README coverage table as each one lands.
