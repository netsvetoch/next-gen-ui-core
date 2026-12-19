# Tasks

## 1. Establish the Canary test target

- [x] 1.1 Add a dedicated Vitest browser project and pnpm script using an explicit Canary executable and flags. Verify the report records browser version, platform and launch options and a missing executable fails clearly.
- [ ] 1.2 Add small browser fixtures for custom states, invoker commands, focus group wrapping and entry, search reveal, grouped disclosures, hint interest and anchor flipping. Run in Canary, identify any required flags and verify a failed probe names its feature and affected primitive.
- [ ] 1.3 Document the dated build, required experiments or defaults, test command and manual checks in the README. Reproduce the setup using a clean profile before relying on these APIs.

## 2. Package and register the elements

- [ ] 2.1 Replace the starter entry and `fn()` test with a plain JS entry, six autonomous element definitions and `defineAll()`. Test import without registration, late upgrade, repeated calls and conflict detection in isolated registries or pages.
- [ ] 2.2 Update the package description, tsdown entry and JS/DOM type-checking configuration. Run `pnpm build` and `pnpm typecheck`; inspect the output for browser ESM, no stale starter declarations and no runtime imports of development tools.
- [ ] 2.3 Add a plain HTML example and README migration note for `fn()`. Serve the built entry by URL and verify all six names upgrade with no global CSS, theme or consumer build step.

## 3. Toggle and lifecycle

- [ ] 3.1 Implement `ngui-toggle` and reusable connection cleanup where needed. Test `pressed` and `disabled` reflection, `:state(pressed)`, `aria-pressed`, native keyboard and pointer activation, one composed bubbling event per activation, silent script writes and form safety.
- [ ] 3.2 Add an HTML Storybook example and reusable lifecycle tests. Verify late child insertion, replacement and reconnection preserve author styling, listeners and focus indication, and removed buttons no longer affect their former host.

## 4. Dialog

- [ ] 4.1 Implement `ngui-dialog` state synchronization around a native modal. Test commands, `showModal()`, autofocus, background inertness, prevented cancellation, successful Escape and close, focus restoration and `:state(open)`.
- [ ] 4.2 Add a Storybook example documenting IDs, names, opener and close controls. Run the lifecycle checks and verify the dialog's accessible name and keyboard flow in Canary.

## 5. Popover and optional positioning

- [ ] 5.1 Implement `ngui-popover` with a native auto popover. Test trigger and script toggling, accessible expansion, host state, Escape focus return, outside input focus and the shared lifecycle cases.
- [ ] 5.2 Export `./positioning.css` and document opt-in placement in a Storybook example. Verify implicit anchoring and flipping near the viewport edge, unchanged unrelated popovers and working controls with CSS omitted.

## 6. Tooltip

- [ ] 6.1 Implement `ngui-tooltip` using interest invokers and hint popovers. Test description merging, stable names and link actions, hover transfer, focus, Escape, host state and lifecycle cleanup.
- [ ] 6.2 Document a text-only hint in Storybook and extend the positioning checks to hints. Verify the hint flips when needed, leaves keyboard focus on its trigger and coexists with an open parent popover.

## 7. Tabs

- [ ] 7.1 Implement `ngui-tabs` selection and native focus navigation. Test initial selection, `selectedId`, click, arrow wrapping, disabled options, Tab and Shift+Tab, replacement, removal, empty state and reconnection.
- [ ] 7.2 Wire `beforematch` to selection and add a Storybook example with labeled panels and searchable hidden content. Verify a real Find in Page match reveals one panel and changes keyboard entry; record the result.

## 8. Accordion

- [ ] 8.1 Implement `ngui-accordion` with native disclosures and isolated exclusive names. Test initial open items, keyboard and script changes, `:state(open)`, mode changes, item transfers and the shared lifecycle cases.
- [ ] 8.2 Document both modes in adjacent Storybook examples. Verify each summary stays keyboard accessible, opening an item leaves the other group unchanged and all items can close.

## 9. Integration and release checks

- [ ] 9.1 Run `pnpm build`, `pnpm typecheck`, `pnpm build-storybook` and the browser suites. Inspect `pnpm pack` output and load its JS and optional CSS in a static page containing all six primitives; verify no external runtime dependencies or sample styles are required.
- [ ] 9.2 Exercise the combined page on the documented Canary build with keyboard, pointer, accessibility tooling and a screen reader. Record build, flags and results for all six primitives, including nested controls, and resolve any failed capability checks before claiming support.
