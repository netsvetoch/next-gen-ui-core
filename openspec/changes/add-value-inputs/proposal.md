# Proposal

## Why

`add-form-foundations` gave the library labels, validation and checkable controls, covering 17 of Base UI's 39 components. The next gap is numeric and text value entry: Slider, Number Field, Password Field and OTP Field, plus the read-only value displays Meter and Progress. The README coverage table lists all six as `planned: add-value-inputs`. They share one model: a native input owns the value, and the library adds the interaction Base UI provides on top.

## What Changes

- Add four autonomous elements, each built on native inputs that keep form submission, reset, labels, `fieldset[disabled]` and constraint validation:
  - **`ngui-slider`**: one or more `input type="range"` thumbs. Adds multi-thumb ordering with a minimum gap, a large step, formatted value text in `output` parts, a dragging state and position custom properties for author-drawn tracks and fills. Vertical sliders use author `writing-mode` and native behavior.
  - **`ngui-number-field`**: an `input type="number"` with stepper buttons wired through custom invoker commands (`--step-up`, `--step-down`), press-and-hold repeat, a large step, optional wheel scrubbing and an optional scrub area.
  - **`ngui-password-field`**: a password input with a reveal button wired through a custom invoker command (`--toggle-reveal`). It hides on the form's `submit` and `reset` events (not on `form.submit()`) and never leaves an input as `type="text"` after release.
  - **`ngui-otp-field`**: one native input with `autocomplete="one-time-code"`. Adds code length, character filtering by type, a completion state and event, optional auto-submit, and mirroring of characters into author-provided, `aria-hidden` slot boxes.
- Add **Meter** and **Progress** recipes, using native `meter` and `progress` with no new element.
- Allow hosts to write `--ngui-*` custom properties on themselves and to write text into designated output or mirror parts. No other inline styles or content rewriting is allowed.
- Extend `defineAll()` to register the four new tags under the existing collision rules. Update the README coverage table, probes and the verification report.
- Locale-formatted editing in Number Field, per-slot OTP inputs and the remaining Base UI parity gaps are out of scope, and each is listed in its element's documentation.

## Capabilities

### New Capabilities

- `slider`: Single and multi-thumb range selection over native range inputs, with ordered thumbs, value text and positions exposed to CSS.
- `number-field`: Numeric entry on a native number input, with command-driven stepper buttons, press-and-hold repeat and pointer scrubbing.
- `password-field`: Revealing and hiding a native password input, with a pressed toggle and form-safe visibility resets.
- `otp-field`: One-time code entry in a single native input, with length, character filtering, completion and decorative slot mirroring.

### Modified Capabilities

- `native-recipes`: Adds the Meter and Progress recipes to the published recipe set.
- `element-integration`: Registration covers the four new tags. Native form participation extends to them. Consumer-owned CSS allows host custom properties and designated text parts.

## Impact

- **Code**: New `src/slider.js`, `src/number-field.js`, `src/password-field.js` and `src/otp-field.js`. Updated `src/index.js` with exports and registration. Reuses `src/lifecycle.js`.
- **Tests and tooling**: New browser test files, extended `tests/browser/recipes.test.ts`, `registration.test.ts` and `readme-coverage.test.ts`, new probes in `tests/browser/capability-probes.ts`, and a regenerated `reports/canary-environment.json`.
- **Docs and examples**: Storybook stories for each element, Meter and Progress recipe stories, and updates to `examples/index.html`, `examples/recipes.html` and the README (coverage, probes and verification).
- **API**: Additive only, with four new exported classes and tags. Pages that already define a new tag name get the existing collision error.
- **Dependencies**: None at runtime. The browser target is still the documented Chrome Canary build.
