# Design

## Context

There are fifteen elements and eight recipes (see `openspec/specs/`). The building blocks this change reuses:

- `src/lifecycle.js`: connection and binding signals, `observeDirectChildren`, `observeFormReset`, `createAttributeTracker` (with `defaultOnly`, `restoreAuthored` and `getBeforeBinding`) and `syncCustomState`.
- `ngui-tabs` and `ngui-toggle-group` get arrow keys from native `focusgroup`, written through the tracker. `ngui-radio-group` and `ngui-toggle-group` expose their roles through `ElementInternals`.
- `ngui-number-field` and `ngui-password-field` use custom invoker commands (`--step-up`, `--toggle-reveal`) and act only on `command` events whose source is one of their own buttons.
- `ngui-popover` syncs host state from native `beforetoggle` and `toggle` events. `positioning.css` holds the opt-in anchor rules, scoped with `:where()`.

Probes run on Chrome Canary `162.0.8228.0` (Windows, no flags) while this change was planned:

- **Customizable select:** `appearance: base-select`, `::picker(select)`, `selectedcontent`, `option::checkmark`, `::picker-icon` and `:open` are all supported. Rich option content, `optgroup` and `hr` render and are exposed. Keyboard, typeahead and `required` validation are native.
- **Base-select list mode is not usable.** `select multiple` or `select size` with `appearance: base-select` renders rich options and accepts pointer selection. However, arrow keys, Home, End, Space and typeahead do nothing, and neither `--enable-experimental-web-platform-features` nor guessed Blink feature flags change that. Classic `select multiple` works but can't render rich content.
- **`<option>` outside `select`:** keeps `value`, `label`, `disabled` and its role, but its child elements are not rendered, so it can't serve as styled item markup.
- **`focusgroup="listbox"`:** gives vertical arrows, Home and End, optional `wrap` and a single tab stop with memory, but only when every item has `tabindex="0"`. Items with `tabindex="-1"` are skipped entirely.
- **ARIA element reflection:** `ariaActiveDescendantElement` and `ariaControlsElements` reach the accessibility tree without IDs. Setting them writes empty content attributes.
- **Form-associated custom elements:** `setFormValue(FormData)` submits several entries under one name. `setValidity(…, anchor)` makes the host `:invalid`, and the disabled, reset and restore callbacks fire. The host never matches `:user-invalid`, even after a failed submission.

The user chose a Select recipe, an ARIA-based `ngui-listbox`, a form-associated `ngui-combobox`, and multiple selection with author-rendered chips (see proposal.md).

## Goals / Non-Goals

**Goals:**
- Author-written markup throughout. Options are elements with `role="option"`, and the library writes only attributes (`aria-selected`, `data-highlighted`, `hidden`, `tabindex`), reflected ARIA element references, the combobox input's value and the combobox host's form value.
- Native behavior wherever it works: customizable select, `focusgroup`, popovers, invoker commands, the native input for Autocomplete and form-associated custom elements for Combobox.
- One shared option model, so Listbox, Combobox and Autocomplete find options, read labels and match text the same way.
- No layout measurement. Popup placement is CSS anchor positioning.

**Non-Goals:**
- **Select:** multiple selection in a dropdown, a filterable select, `alignItemWithTrigger`, scroll arrows, a backdrop, `modal` scroll locking, and an `items` or `itemToStringLabel` API.
- **Listbox:** a form value (Base UI's Listbox has none) and `onItemHighlighted`. Focus events serve that purpose.
- **Combobox and Autocomplete:**
  - virtualization, `grid` rows, `inline` (always-open) popups, `limit`, creatable items and a `createItems` or `itemToString*` API;
  - a library-filled Status part. Authors write live status text, and the story shows a count example.
- **Combobox:** chip markup (author-rendered), `openOnInputClick=false`, and `autoHighlight` (the first ArrowDown highlights).
- **All:** Base UI's change-reason details, `onOpenChangeComplete`, `actionsRef`, side and align attributes on the popup, and the animation-state attributes. Authors use `@starting-style` and `:popover-open`.

## Decisions

### 1. Select is a customizable-select recipe

The recipe uses `select`, `button > selectedcontent`, options with rich content, `optgroup`, `hr`, `option::checkmark`, `::picker-icon` and `:open`. Placement uses `position-area` and `position-try-fallbacks` on `::picker(select)`. A placeholder is an empty-value option combined with `required`, and `select:has(option[value=""]:checked)` styles it.

Alternatives considered:
- A thin `ngui-select` element. It would add code for features (placeholder state, side attributes) that CSS selectors already cover.
- Base-select list mode for multiple selection. Its keyboard doesn't work in this build, so the gap points to Combobox and Checkbox Group.

A `customizable-select` probe guards the recipe.

### 2. Shared option model (`src/collection.js`)

- **Finding options and labels.** `getOptions(root)` returns descendants with `role="option"`, skipping options inside a nested `ngui-*` host. Listbox and Combobox also require a non-empty `data-value`. `labelOf(option)` returns `data-label`, or else the trimmed `textContent`.
- **Matching.**
  - `createMatcher(lang, mode)` uses one `Intl.Collator(lang, { usage: 'search', sensitivity: 'base', ignorePunctuation: true })` per host.
  - For `contains` it compares the query against each window of the label with the same length, and for `starts-with` against the prefix.
  - Base UI also builds on `Intl.Collator`. Unlike stripping diacritics with a regular expression, this handles locale-specific folding.
- **Typeahead.** `createTypeahead()` keeps a buffer that resets after 500 ms and searches from the option after the current one. A repeated single character cycles through options with that initial.
- **Watching options.** A single `MutationObserver` per host watches its list subtree (`childList` plus `role`, `data-value`, `data-label` and `aria-disabled`) and reconciles in a microtask. This covers async option loading.

### 3. Listbox: ElementInternals plus `focusgroup="listbox"`

- **Host semantics.** `internals.role = 'listbox'` unless the author sets `role`. `ariaMultiSelectable`, `ariaOrientation` and `ariaDisabled` are set through internals, so the host carries no ARIA attributes.
- **Focus.** The host gets `focusgroup="listbox"`, plus `inline` for horizontal and `wrap` with `loop`, through the tracker with `defaultOnly`. Every option gets `tabindex="0"`, because the probe showed `focusgroup` skips `tabindex="-1"` items. While `disabled` is set, every option gets `tabindex="-1"`, which takes the whole listbox out of sequential focus.
- **Selection.**
  - Selection uses `click` and `keydown` listeners (Space and Enter) on the host, plus typeahead keys.
  - Shift+Arrow is handled by the library: it calls `preventDefault`, focuses the neighboring option and extends the range. The `focus-group-listbox` probe showed that `focusgroup` does not move focus on Shift+Arrow by itself, so this movement is required.
  - The anchor is the last option selected without Shift.
  - `activate-on-focus` selects on `focusin` caused by navigation keys, not by Tab or a pointer press.
- **State and events.** The selection is stored as values. `aria-selected` is written through the tracker, so authored values are restored on release. `change` is a plain bubbling `Event` dispatched after `aria-selected` is in sync. Script writes are silent.
- **Eligibility.** Every path into the selection skips disabled options, in Listbox and Combobox. Existing selections survive disabling. Options sharing a value are represented by the first enabled one (`canonicalOptions`), rather than requiring unique values.

### 4. Picker popup controller (`src/picker-popup.js`), shared by Combobox and Autocomplete

- **Surface.** The surface is author `popover="manual"`.
  - `auto` was rejected: light dismiss would close it on every press on the input, which is outside the surface, and it would compete in the auto-popover stack with an enclosing `ngui-popover`.
  - The host opens the surface with `showPopover({ source: input })`, which makes the input the implicit anchor for `positioning.css`.
- **Trigger.** The trigger uses native `command="toggle-popover"`. The host listens for the cancelable `command` event on the surface, calls `preventDefault()` and toggles it with the input as source. That keeps the anchor and the reasons consistent. `pointerdown` on the trigger and inside the surface calls `preventDefault()`, so focus stays in the input. Keyboard activation of a focusable trigger moves focus to the input after opening.
- **Dismissal.**
  - A capture-phase `pointerdown` on the host's root node closes the popup when the press lands outside the host and the surface.
  - `focusout` closes it when `relatedTarget` is outside both.
  - Escape anywhere in the host closes it, moving focus from inside the popup to the input. Manual popovers don't close on Escape natively.
  - All of these listeners use the connection signal.
- **Semantics.** The input gets `role="combobox"` (with `defaultOnly`), `aria-expanded` and `aria-autocomplete` through the tracker. `ariaControlsElements` and `ariaActiveDescendantElement` use element reflection, so options and lists need no IDs, and they are set to `null` on release.
- **Highlight.** The highlighted option gets `data-highlighted` through the tracker and `scrollIntoView({ block: 'nearest' })`.
- **Filtering.** Filtering writes `hidden` through the tracker on non-matching options, on groups (`role="group"` ancestors inside the list) with no visible options, and on the `[data-empty]` part. All of them are released when the popup closes.
- **Open state.** `:state(open)` and the `open` getter follow native `beforetoggle` and `toggle`, as in `ngui-popover`.

### 5. Combobox value lives on a form-associated host

- **Form association.** `static formAssociated = true`. The selection is an ordered list of values, plus a label cache, so a selected option removed by async filtering still has its text.
- **Form value.** `setFormValue()` receives `null`, the single value, or a `FormData` with one entry per value under the host's `name`. The serialized values are passed as the restore state.
- **Validity.** With `required` and no value, the host calls `setValidity({ valueMissing: true }, message, input)`. The message is read once from a detached, required, empty `select`, so it is the browser's own localized "Please select an item in the list." text and the library ships no strings.
- **User-invalid state.** A "user interacted" flag is set when a user commits a change or the host receives `invalid`, and cleared on reset. While the flag is set and the host is invalid, the host gets `:state(user-invalid)` and the input gets `aria-invalid="true"` through the tracker. The probe showed the native pseudo-class never matches form-associated hosts.
- **Form callbacks.**
  - `formResetCallback` restores the authored `aria-selected` values via `tracker.getBeforeBinding(option, 'aria-selected', { ignoreOwnChanges: true })`.
  - `formDisabledCallback` mirrors `disabled` onto the input and buttons through the tracker.
  - `formStateRestoreCallback` parses the saved state.
- **Read-only.** `readonly` is mirrored onto the input. It also gates opening and every selection path.
- **Single-mode text.** On close or `focusout`, the input text returns to the selected label. Committing an empty text clears the selection.
- **Multiple mode.** The input text is the filter only. Backspace in an empty input removes the last value.
- **Chips.** `--deselect` reads `event.source.value`. Command sources may be any button inside the host outside the surface. This relaxes the earlier "direct child button" rule, because chips sit inside author chip containers.

Alternatives considered:
- An author hidden input. It can't be validated as required, and its reset semantics differ.
- Visible text as the value. It allows no value/label split and no multiple selection.

### 6. Autocomplete keeps the native input as owner

- **Modes.** `mode` maps directly to `aria-autocomplete`.
- **Inline completion.** Runs on `input` events whose `inputType` starts with `insert` and whose caret is at the end. The host writes the completed value and calls `setSelectionRange(typedLength, value.length)`. Deletions never complete.
- **Choosing a suggestion.** Choosing sets `input.value` and dispatches `input` and then `change`. On the documented Canary build, a script write to an edited input does not cancel its pending native `change`, so the host swallows that one matching event in capture. A test asserts that leaving the input fires no second `change`.
- **Submit on select.** `submit-on-select` calls `form.requestSubmit()` after the events.
- **Highlight.** `auto-highlight` highlights the first visible option after filtering, and `"always"` also restores it on `pointerleave` from the surface.

### 7. Positioning, registration, coverage and probes

- **Positioning.** `positioning.css` adds `:where(ngui-combobox, ngui-autocomplete) > [popover="manual" i]` with `position-area: block-end span-inline-end`, `inline-size: anchor-size(inline)` with `overflow-wrap: anywhere` (so long labels wrap rather than widen the surface), `position-try-fallbacks: flip-block`, `inset: auto` and `margin: 0`, inside the existing `@supports` block.
- **Registration.** `ELEMENT_DEFINITIONS` gains `ngui-listbox`, `ngui-combobox` and `ngui-autocomplete` after the existing fifteen.
- **README coverage.** The four rows become `element` or `recipe`, and coverage reaches 27 of 39.
- **New probes:**
  - `customizable-select` for the Select recipe.
  - `focus-group-listbox` for `ngui-listbox`: arrows, Home and End, a single stop with memory, `wrap`, the `inline` axis, and recording how Shift+Arrow behaves.
  - `aria-element-reflection` for `ngui-combobox` and `ngui-autocomplete`.
  - `form-associated` for `ngui-combobox`: multiple `FormData` entries, the validity anchor, and the reset, disabled and restore callbacks.
  - `popover-source-anchor` for `ngui-combobox` and `ngui-autocomplete`: `showPopover({ source })` anchors `position-area`.
- **Existing probes.** The `custom-states` list gains `ngui-listbox`, `ngui-combobox` and `ngui-autocomplete`. `internals-aria` gains `ngui-listbox`. `custom-commands` gains `ngui-combobox` and `ngui-autocomplete`.

## Risks / Trade-offs

- [`focusgroup="listbox"` is still evolving. Requiring `tabindex="0"` on every option means the listbox becomes many tab stops if `focusgroup` stops working] → The probe fails loudly with `ngui-listbox` named, and the tests assert the single tab stop.
- [The form-associated host breaks the "native input owns the value" convention] → It is limited to `ngui-combobox` and recorded in `element-integration`. The library supplies `:state(user-invalid)` because `:user-invalid` doesn't apply.
- [Manual popovers need library-managed dismissal, which may miss cases such as iframes or window blur] → Close on `focusout` as a backstop, and test nesting inside `ngui-dialog` and `ngui-popover`.
- [`pointerdown` `preventDefault()` inside the surface blocks text selection] → Accepted. It does not block scrollbar drags on the documented Canary build, so every press inside the surface calls it: an exception for the surface itself would let a press on its padding close the popup. Test scrollbar dragging.
- [Element reflection writes empty `aria-activedescendant` and `aria-controls` content attributes, which author CSS might target] → Document styling through `[data-highlighted]` instead.
- [Filtering cost grows with collator windows on large lists] → Acceptable up to about 1,000 options. Virtualization is a non-goal, and `filter="none"` hands large lists to the author.
- [Customizable select is new, and recipe behavior may shift between Canary builds] → The probe and recipe tests pin the documented build.

## Migration Plan

The change is additive. `defineAll()` defines three more tags, and existing collision handling names any conflicting tag. The Select recipe needs no migration. To roll back, restore the previous package version. The markup stays inert but readable: an input, an unopened popover and a static list.

## Open Questions

None.

Resolved: the customizable select's accessibility node reports `expanded=true` while its picker is open and `expanded=false` once it closes (documented Canary build). `tests/browser/recipes.test.ts` asserts both, and the recipe documents the result.
