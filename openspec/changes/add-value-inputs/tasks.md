# Tasks

## 1. Probe the new platform dependencies

- [x] 1.1 Add the `custom-commands`, `vertical-range` and `input-selectionchange` probes to `tests/browser/capability-probes.ts`, each naming its dependent primitives. Add the four new tags to the `custom-states` primitive list. Verify with `pnpm run test:canary` that each probe passes on the documented Canary build, or fails with the feature and primitive named.

## 2. Registration, coverage and shared rules

- [x] 2.1 Add placeholder exports for `NguiSliderElement`, `NguiNumberFieldElement`, `NguiPasswordFieldElement` and `NguiOtpFieldElement`, plus four entries in `ELEMENT_DEFINITIONS` in `src/index.js`. Extend `tests/browser/registration.test.ts` for fifteen tags and the `ngui-otp-field` collision. Verify that the registration file passes and `pnpm run typecheck` succeeds.
- [x] 2.2 Update the README coverage table (four element rows and two recipe rows) and the registration, export, custom-state and form-participation text. Extend `tests/browser/readme-coverage.test.ts` if needed, and add a cross-element test that checks for no library inline style other than host `--ngui-*` properties and no library text outside designated parts. Verify that both tests pass once elements land, and that the table check passes now.

## 3. Meter and Progress recipes

- [x] 3.1 Add the Meter and Progress recipes to `src/stories/recipes/` and `examples/recipes.html`, with labels, author value text, `low`/`high`/`optimum`, the indeterminate state, `aria-busy`, `appearance: none` styling and parity gaps. Verify that `pnpm build-storybook` succeeds and `examples/recipes.html` loads with no console errors.
- [x] 3.2 Extend `tests/browser/recipes.test.ts` with every Meter and Progress scenario, including AXTree role, name and value, `:indeterminate`, and range-state rendering changes. Record whether Canary honors `aria-valuetext` on `meter` and `progress`, adjust the recipe snippet, and mark the design Open Question as resolved. Verify that the file passes in `pnpm run test:canary`.

## 4. Password field

- [x] 4.1 Implement `ngui-password-field` in `src/password-field.js`: `--toggle-reveal` command binding restricted to direct child buttons, tracked `type`, `aria-pressed` and `aria-controls`, selection preservation, `revealed` with silent writes, `revealchange`, hiding on form submit and reset, `disabled` propagation and `:state(revealed)`. Add `tests/browser/password-field.test.ts` for every scenario plus the shared lifecycle cases, including buttons outside the host being ignored. Verify that the file passes.
- [x] 4.2 Add a Storybook story with an eye icon styled through `:state(revealed)` and sign-in and sign-up (`new-password`) examples. Verify that `pnpm build-storybook` succeeds and the a11y addon reports no violations.

## 5. Number field

- [x] 5.1 Implement stepping in `src/number-field.js`: `--step-up` and `--step-down` commands, `stepUp`/`stepDown` with the `step="any"` fallback, native-like `input` and `change` dispatch, `large-step` on Shift+Arrow, and availability (`disabled` mirroring and `aria-disabled` at bounds and when read-only). Add the stepping, availability and Shift-step scenarios to `tests/browser/number-field.test.ts`. Verify that they pass.
- [x] 5.2 Add press-and-hold repeat with a swallowed release click, `wheel-scrub`, and the `data-scrub-area` pointer-capture scrubber with `:state(scrubbing)` and `scrub-distance`. Test the hold, wheel and scrub scenarios, stop conditions (`pointercancel`, `pointerleave`, `blur`, disconnect) and the lifecycle cases. Record native wheel behavior without `wheel-scrub`. Verify that the file passes.
- [x] 5.3 Add a Storybook story with stepper buttons, a scrub-area label, a read-only field and a field inside a form with `min`/`max` validation. Verify that `pnpm build-storybook` succeeds and that keyboard and pointer flows behave as specified.

## 6. Slider

- [x] 6.1 Implement thumbs and values in `src/slider.js`: direct range thumbs, host `min`/`max`/`step` defaults, the `value` getter and silent clamping and sorting setter, capture-phase ordering with `min-steps-between`, swallowed no-op events, `large-step` keys, `disabled` propagation and form-reset resync. Add `tests/browser/slider.test.ts` for the thumb, ordering and large-step scenarios, including keyboard and real pointer drags. Verify that they pass.
- [x] 6.2 Add `output` writing with `Intl.NumberFormat` and `formatOptions`, tracked `aria-valuetext`, the `--ngui-slider-start` and `--ngui-slider-end` properties, `:state(dragging)`, and vertical behavior. Test the value-text, position, dragging and vertical scenarios plus the lifecycle cases. Verify that the file passes.
- [x] 6.3 Add single, range (with the overlaid-thumb pointer CSS), vertical and price-formatted Storybook stories, with fills drawn from the custom properties. Verify that `pnpm build-storybook` succeeds and that both thumbs of the range story are draggable and keyboard operable.

## 7. OTP field

- [ ] 7.1 Implement `ngui-otp-field` in `src/otp-field.js`: `length`-driven constraint attributes, `validation` defaults with author hints kept, `beforeinput` filtering with the `input` fallback, caret placement, `:state(complete)`, the `complete` event and `auto-submit` through `requestSubmit()`. Add `tests/browser/otp-field.test.ts` for the length, filtering and completion scenarios, plus drop, IME composition and an autofill-style value write. Verify that they pass.
- [ ] 7.2 Add slot mirroring: the `[data-otp-slots][aria-hidden="true"]` container, the "•" mask for `type="password"`, `data-filled` and `data-active` from `selectionchange`, and release of written text and attributes. Test the mirroring scenarios and lifecycle cases. Verify that the file passes.
- [ ] 7.3 Add Storybook stories for a numeric six-digit code with slots, an alphanumeric code with a visual separator, a masked code and `auto-submit`. Verify that `pnpm build-storybook` succeeds and that the a11y addon shows only the input as exposed.

## 8. Integration and release checks

- [ ] 8.1 Add all four elements to `examples/index.html` inside a form (including a fieldset nesting, a reset button and a number field in an `ngui-dialog`). Cover the "Reset value inputs" and "Render without author CSS" scenarios in tests. Run `pnpm build`, `pnpm typecheck`, `pnpm build-storybook` and `pnpm run test:canary`, and inspect `pnpm pack` for the new modules with no runtime dependencies.
- [ ] 8.2 On the documented Canary build, check both example pages with keyboard, pointer, axe-core, a screen reader and Chrome's password manager (reveal, submit and save prompt). Regenerate `reports/canary-environment.json` and update the README Verified Environment, Probed Capabilities, Manual Checks and Combined Page Verification sections for fifteen elements and eight recipes. Resolve any failed capability before claiming support.

## Workflow follow-up

- Archive `add-value-inputs` after review, then propose `add-collection-pickers`.
