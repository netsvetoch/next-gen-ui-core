# Design

## Context

Eleven elements and six recipes are in place (see `openspec/specs/`). The relevant building blocks are:

- `src/lifecycle.js`: connection and binding signals, `createAttributeTracker` for library-added attributes that are restored on release, and `syncCustomState`.
- `src/checkable.js`: binds one native input and resyncs on the owning form's `reset` event in a microtask. This is precedent for listening to the owning `form`, outside the host, with a connection-scoped signal.
- Groups reconcile user changes in **capture-phase** listeners on the host, so bubble listeners read settled state.
- Recipes live in `src/stories/recipes/`, `examples/recipes.html` and `tests/browser/recipes.test.ts`, with AXTree checks.
- `tests/browser/readme-coverage.test.ts` parses the README coverage table against the exports.

The user chose native recipes for Meter and Progress, a native `input type="number"` for Number Field, and a single native input for OTP Field. See proposal.md.

## Goals / Non-Goals

**Goals:**
- A native input remains the value owner for every new element, as in form foundations.
- Declarative wiring through platform features: custom invoker commands, `writing-mode`, `output[for]` and `autocomplete="one-time-code"`.
- No layout measurement. Geometry reaches CSS only as host custom properties.

**Non-Goals:**
- **Slider:** `thumbCollisionBehavior` `push` and `swap` (thumbs stop at neighbors), `thumbAlignment="edge"` (author CSS), clicking the track to move the nearest thumb in multi-thumb sliders, neighbor-aware `aria-valuemin`/`aria-valuemax`, and a marks API (authors position marks with the same custom-property math).
- **Number Field:** locale formatting and parsing while editing, `smallStep` (Alt), `snapOnStep`, and pointer-lock scrubbing. `allowOutOfRange` is the native default, since typed values may leave the range and match `:out-of-range`.
- **Password Field:** a `ToggleIndicator` part. Authors style icons through `:state(revealed)`.
- **OTP Field:** one input per slot, a `normalizeValue` function, an `onValueInvalid` event, a `Separator` part (author markup inside the slot container), and non-ASCII letters for `alpha`.
- **Meter and Progress:** Intl formatting and a completion state.

## Decisions

### 1. Custom invoker commands for stepper and reveal buttons

Number Field buttons use `command="--step-up"` / `--step-down`, and the Password Field toggle uses `--toggle-reveal`. Each has `commandfor` pointing at the host's input. The host listens for `command` events on its bound input and acts only when `event.source` is a direct child button of the host, which keeps the rule against binding to parts outside the host.

Alternatives considered:
- Identifying buttons by order or by a `data-action` attribute. This would invent a vocabulary the platform already has.
- Plain `click` listeners. These would duplicate the keyboard and disabled handling that invokers already give.

Custom commands are inert before upgrade, which is the correct no-script state. A new `custom-commands` probe verifies that `--`-prefixed commands dispatch `command` on an `input` target for click, Enter and Space, that `source` is the button, and that disabled buttons dispatch nothing.

### 2. Number Field stepping

- **Stepping.** Steps use `input.stepUp(n)` and `input.stepDown(n)`, so `min`, `max`, `step` and step-base snapping stay native. The host then dispatches bubbling `input` and `change` events, as the native stepper does. For `step="any"`, where `stepUp` throws, the host adds or subtracts 1 and clamps to the bounds. `large-step` is converted to a multiple of `step`, and Shift+Arrow in the input calls `preventDefault()` and steps by it.
- **Press-and-hold.** `pointerdown` with the primary button on an available stepper steps immediately, then repeats (400 ms delay, 60 ms interval) until `pointerup`, `pointercancel`, `pointerleave` or a bound is reached. The `command` event from the release click is swallowed for that press. One `change` is dispatched at the end if the value changed. Keyboard activation does not repeat: one command gives one step.
- **Availability.** Availability is recomputed after `input`, `change`, reset and attribute changes (`disabled`, `readonly`, `min`, `max`, `step`, `value`) on the input.
  - While the input has its own `disabled` attribute, the buttons get `disabled` through the tracker.
  - A disabled `fieldset` is left to the browser: the buttons sit in the same fieldset as the input, so they are disabled and re-enabled natively. Tracking is limited to the input's own attribute because the host does not observe ancestor fieldsets, so a mirrored `disabled` would stay on the buttons after the fieldset is enabled. Stepping still checks `matches(':disabled')`, which covers both cases.
  - At a bound, or when the input is read-only, the button that would move toward the bound gets `aria-disabled="true"` instead. This keeps focus on the button during press-and-hold, following the Button recipe's focusable-disabled pattern.
- **Wheel scrubbing.** With `wheel-scrub`, a non-passive `wheel` listener on the input acts only while the input is focused. It calls `preventDefault()` and steps once per event by the sign of `deltaY`. Without the attribute, the library adds no wheel handling. The browser's native wheel behavior on focused number inputs is recorded by a test but is not relied on. On Canary 162 a focused number input steps on the wheel by itself, so `wheel-scrub` mainly guarantees one step per event, `input` and `change`, and no page scroll.
- **Scrub area.** A `data-scrub-area` direct child uses pointer capture rather than pointer lock. Pointer lock needs extra gestures, hides the cursor and is unreliable in headless runs. Accumulated horizontal movement divided by `scrub-distance` gives the step count. `:state(scrubbing)` is set from capture until `lostpointercapture`. The cost is that scrubbing stops at the screen edge, which is documented.

### 3. Slider over native range inputs

- **Shared attributes.** Each direct `input type="range"` is a thumb. Host `min`, `max` and `step` are applied with the tracker's `defaultOnly` option.
- **Ordering.** Ordering is enforced in a capture-phase `input` listener on the host. It clamps the target's value to its neighbors ± `min-steps-between × step`. If the clamped value equals the thumb's last value, it calls `stopImmediatePropagation()` so listeners see no event for that input. A capture-phase `change` listener does the same against the last committed value. Changing each thumb's `min`/`max` to the neighbor values was rejected because it rescales the native track and moves the thumbs visually.
- **Large step.** Handled in `keydown` on the thumbs: `preventDefault()`, then compute, snap to step, clamp, write, and dispatch `input` and `change` if the value changed. Plain arrows stay native.
- **Value text.** For each direct `output` child, the host reads `output.htmlFor` and writes `output.value` when it names one thumb, or both thumbs joined by an en dash. The formatter is `Intl.NumberFormat(closest('[lang]')?.lang, formatOptions)`, and values are passed as-is, so percent style multiplies by 100, as documented. While `formatOptions` is set, `aria-valuetext` is written through the tracker and released when it is cleared.
- **Positions.** The host writes `--ngui-slider-start` and `--ngui-slider-end` as unitless 0–100 numbers via `style.setProperty`. For one thumb, the start is 0. Authors write `calc(var(--ngui-slider-end) * 1%)`. The properties are removed on disconnect.
- **Multi-thumb pointer input.** This relies on author CSS (`pointer-events: none` on the inputs and `auto` on `::-webkit-slider-thumb`), which the story demonstrates. Hit-testing the track in script was rejected because it measures layout.
- **Dragging state.** `pointerdown` on a thumb sets `:state(dragging)`. While it is set, `pointerup` and `pointercancel` listeners on the document, using the connection signal, clear it.
- **Vertical sliders.** Entirely native through author `writing-mode`. A `vertical-range` probe checks arrow-key direction and the vertical orientation in the accessibility tree.

### 4. Password Field visibility through tracked `type`

- **Switching type.** Revealing sets `type="text"` through the attribute tracker, so releasing the input (on removal, replacement or disconnect) restores `type="password"` by construction. Before switching, the host saves `selectionStart`, `selectionEnd` and `selectionDirection` and restores them afterwards.
- **Toggle semantics.** The toggle gets `aria-pressed` and `aria-controls` (the input ID) through the tracker.
- **Submit and reset.** The host listens for `submit` and `reset` on the owning form, as `checkable.js` does for reset. `submit` hides the password even when another listener calls `preventDefault()`, matching Base UI. `reset` hides it. `form.submit()` fires no `submit` event, so it leaves a revealed password revealed; authors set `revealed = false` first or use `requestSubmit()`. Patching `submit()` would change a native method the library does not own. The `formdata` event does fire for `form.submit()`, but also for every `new FormData(form)`, so hiding on it would hide the password whenever a script only reads the form.
- **Notification.** `revealchange` is a plain bubbling `Event` dispatched after synchronization, only for user, submit and reset changes. Script writes are silent, as elsewhere in the library.

### 5. OTP Field sanitizing at `beforeinput`

Native `maxlength` truncates pasted text before `input` fires, so "123-456 7" would become "12345" once sanitized afterwards. For `insertText`, `insertFromPaste`, `insertFromDrop` and `insertReplacementText`, the host therefore handles `beforeinput`:

1. It calls `preventDefault()` and filters `event.data` (or the `dataTransfer` text).
2. It inserts the result with `document.execCommand('insertText')`, truncated to the space left after the selection is replaced. `setRangeText` was rejected: on Canary, native `change` no longer fires on blur after it.
3. The command dispatches one native `input` event. Nothing is inserted when every character is rejected.

Autofill and IME composition do not give a cancelable `beforeinput`, so a capture-phase `input` fallback re-filters the whole value and swallows the event if nothing remains. Constraint attributes (`maxlength`, `minlength`, `pattern` and `inputmode`) are written through the tracker. `autocomplete`, `inputmode` and `pattern` use `defaultOnly`, and the length attributes always follow `length`. Patterns are `[0-9]{n}`, `[A-Za-z]{n}` and `[A-Za-z0-9]{n}`, with none for `none`.

- **Completion.** On each user `input`, the host compares the previous and current completeness. On a transition to complete, it dispatches `complete` and then, with `auto-submit`, calls `form.requestSubmit()`, which runs validation and `submit` listeners. A composing `input` never completes; `compositionend` compares the final value with the one saved at `compositionstart`.
- **Slot mirroring.** The host writes `textContent` and `data-filled` / `data-active` on the container's element children. It tracks what it wrote, so release clears only its own text and attributes. It also sets `inert` on the container, because `aria-hidden` does not stop focus. The caret comes from `selectionchange` on the input. A new `input-selectionchange` probe checks it, with `input`, `keyup`, `pointerup`, `focus` and `blur` as fallbacks.

### 6. Meter and Progress recipes

The markup goes in `src/stories/recipes/Meter.stories.js` and `Progress.stories.js`, as new sections of `examples/recipes.html`, and is covered by new cases in `tests/browser/recipes.test.ts`. Styling examples use `appearance: none` with the `::-webkit-meter-*` and `::-webkit-progress-*` pseudo-elements. The recipe tests check whether Canary uses `aria-valuetext` on `meter` and `progress`. The documented sync snippet sets it only if it is honored, and otherwise relies on the visible text.

### 7. Registration, coverage and probes

- **Registration.** `ELEMENT_DEFINITIONS` gains `ngui-slider`, `ngui-number-field`, `ngui-password-field` and `ngui-otp-field` after the existing eleven.
- **README coverage.** Rows switch from `planned: add-value-inputs` to `element` or `recipe`, and the coverage test follows.
- **New probes:**
  - `custom-commands` for `ngui-number-field` and `ngui-password-field`.
  - `vertical-range` for `ngui-slider`.
  - `input-selectionchange` for `ngui-otp-field`.
- **Existing probe.** The `custom-states` primitive list gains all four elements.
- **Inline styles and text.** A cross-element test enforces the new `Consumer-owned HTML and CSS` rule by checking inline styles and library-written text.

## Risks / Trade-offs

- [Capture-phase clamping and swallowed events run after author capture listeners on `window` or `document`] → Use the same documented rule as form foundations. Tests assert what bubble listeners on the thumb and host see.
- [Native range `change` timing during a clamped drag may differ between builds] → Compare against the last committed value in capture rather than relying on native timing. Test pointer drags in Canary.
- [Press-and-hold timers can leave repeats running if the pointer stream is lost] → Stop on `pointerup`, `pointercancel`, `pointerleave`, `blur` and disconnect, and test each.
- [Switching `type` can reset selection or trigger password-manager prompts] → Save and restore the selection, and keep `autocomplete` author-owned. Verify manually with Chrome's password manager in the combined-page check.
- [`beforeinput` coverage varies across input methods] → Use the `input` fallback, and test paste, drop, autofill simulation and IME composition.
- [Overlaid multi-thumb inputs depend on author CSS for pointer access] → Ship the pattern in the story and document the track-click gap.
- [Writing into `output` elements interacts with form reset, which restores `output.defaultValue`] → Resync after `reset` in a microtask, as `checkable.js` does.

## Migration Plan

The change is additive. `defineAll()` defines four more tags, and existing collision handling names any conflicting tag. Recipes need no migration. To roll back, restore the previous package version and reload. Native inputs, recipes and invoker buttons stay usable, and custom commands become inert.

## Open Questions

- ~~Does Canary honor `aria-valuetext` on native `meter` and `progress`?~~ **Resolved: yes.** On Canary 162.0.8228.0 (Windows), MSAA reports the author text as the value of both elements, and the number without the attribute. The recipes therefore set `aria-valuetext`, and `meter` no longer points `aria-describedby` at the same text. The CDP accessibility tree does not surface author `aria-valuetext` on any element, `role="slider"` included, so browser tests assert the attribute, not the tree.
