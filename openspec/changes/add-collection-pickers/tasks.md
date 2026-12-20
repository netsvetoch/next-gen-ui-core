# Tasks

## 1. Probe the new platform dependencies

- [x] 1.1 Add the `customizable-select`, `focus-group-listbox`, `aria-element-reflection`, `form-associated` and `popover-source-anchor` probes to `tests/browser/capability-probes.ts`, each naming its dependent primitives or recipe.
  - Add the three new tags to the `custom-states` primitive list, `ngui-listbox` to `internals-aria`, and `ngui-combobox` and `ngui-autocomplete` to `custom-commands`.
  - Record whether `focusgroup="listbox"` moves focus on Shift+Arrow, and resolve that design Open Question.
  - Verify with `pnpm run test:canary` that each probe passes on the documented build, or fails with the feature and primitive named.

## 2. Registration, coverage and shared rules

- [x] 2.1 Add placeholder exports for `NguiListboxElement`, `NguiComboboxElement` and `NguiAutocompleteElement`, plus three entries in `ELEMENT_DEFINITIONS` in `src/index.js`. Extend `tests/browser/registration.test.ts` for eighteen tags and the `ngui-combobox` collision. Verify that the registration file passes and `pnpm run typecheck` succeeds.
- [x] 2.2 Update the README:
  - the coverage table: three element rows and the Select recipe row;
  - the registration, export, custom-state and form-participation text, including the form-associated combobox exception.

  Extend `tests/browser/readme-coverage.test.ts` if needed. Verify that the table check passes.

## 3. Select recipe

- [x] 3.1 Add the Select recipe to `src/stories/recipes/Select.stories.js` and `examples/recipes.html`. Include:
  - a label, `appearance: base-select` on the select and its picker, and `button > selectedcontent`;
  - icon options, `optgroup`, `hr`, `option::checkmark`, `::picker-icon` and `:open` styling;
  - anchor placement on `::picker(select)`, and a required placeholder styled through `:has()`;
  - the parity gap list.

  Verify that `pnpm build-storybook` succeeds and `examples/recipes.html` loads with no console errors.
- [x] 3.2 Extend `tests/browser/recipes.test.ts` with every Select scenario: keyboard choice with event counts, `selectedcontent` mirroring, the AXTree combobox name and value, required placeholder validation, and reset. Record whether the AX node reports `expanded=true` while the picker is open, update the recipe text, and resolve that Open Question. Verify that the file passes in `pnpm run test:canary`.

## 4. Shared option model and popup controller

- [x] 4.1 Implement `src/collection.js`: option discovery that skips nested `ngui-*` hosts, label resolution, the `Intl.Collator` contains and starts-with matcher, the typeahead buffer and the subtree option observer. Cover them through the element test files below rather than separately, and verify with `pnpm run typecheck`.
- [x] 4.2 Implement `src/picker-popup.js`:
  - opening with `showPopover({ source: input })`, and trigger `command` interception;
  - focus retention on `pointerdown`;
  - outside-press, `focusout` and Escape dismissal;
  - the combobox role, `aria-expanded` and `aria-autocomplete` written through the tracker, and reflected `ariaControlsElements` and `ariaActiveDescendantElement`;
  - `data-highlighted` with scroll into view, highlight navigation that wraps through the input, and pointer highlighting;
  - filtered `hidden` on options, empty groups and `[data-empty]`;
  - `:state(open)` and `open`.

  Verify with `pnpm run typecheck`.

## 5. Listbox

- [x] 5.1 Implement `ngui-listbox` in `src/listbox.js`. It covers:
  - the internals role, multiselectable, orientation and disabled state;
  - `focusgroup` with `loop` and horizontal tokens, and `tabindex` management including `disabled`;
  - the authored initial selection, `value` with silent writes, and `aria-selected`;
  - single, `multiple` and `multiple="opt-in"` selection, the Shift range and its anchor, `activate-on-focus`, typeahead with Space continuation, `change` events and dynamic options.

  Add `tests/browser/listbox.test.ts` for every scenario plus the shared lifecycle cases. Verify that the file passes.
- [x] 5.2 Add Storybook stories for a single list, a grouped multiple list, an opt-in list and a horizontal list, with `:focus-visible` and `[aria-selected="true"]` styling. Verify that `pnpm build-storybook` succeeds and the a11y addon reports no violations.

## 6. Combobox

- [x] 6.1 Implement filtering, highlight and single selection in `src/combobox.js` on top of the shared modules:
  - the `filter` modes and `lang` lookup;
  - Enter and Escape handling, label writing, reverting text, clearing on an empty commit, `--clear`, and `change` events.

  Add the parts, semantics, filtering, visibility, highlight, keys, single-selection, clear, event and popup scenarios to `tests/browser/combobox.test.ts`, including nesting inside `ngui-dialog` and `ngui-popover` and dragging the popup scrollbar. Verify that they pass.
- [ ] 6.2 Add form association:
  - `setFormValue` with single and `FormData` values;
  - `required` validity with the browser message anchored to the input, the user-interacted flag, `:state(user-invalid)` and `aria-invalid`;
  - the reset, disabled and state-restore callbacks, and `readonly`.

  Test the form-associated, required, lifecycle and read-only scenarios plus the shared lifecycle cases. Verify that they pass.
- [ ] 6.3 Add `multiple`: the ordered value array, toggling, keeping the popup open, clearing the text, Backspace removal and `--deselect` from descendant buttons. Test the multiple and chip scenarios. Verify that the file passes.
- [ ] 6.4 Add Storybook stories:
  - a country picker with a trigger, clear button and empty state;
  - a grouped, accent-insensitive list;
  - an async `filter="none"` example with an author-written live status count;
  - a multiple picker with author chips;
  - a required combobox in a form.

  Verify that `pnpm build-storybook` succeeds and that the a11y addon exposes only the input as focusable.

## 7. Autocomplete

- [ ] 7.1 Implement `ngui-autocomplete` in `src/autocomplete.js`: `mode` and its `aria-autocomplete` mapping, list filtering, inline completion for `both` and `inline`, `open-on-click`, `auto-highlight` and `"always"`, choosing with one `input` and one `change` event (and no second native `change` on blur), `submit-on-select` and `--clear`. Add `tests/browser/autocomplete.test.ts` for every scenario plus the lifecycle cases. Verify that the file passes.
- [ ] 7.2 Add Storybook stories for a search box in `list` mode, `both` with inline completion, `submit-on-select` in a search form, and `none` with a static list. Verify that `pnpm build-storybook` succeeds and that keyboard and pointer flows behave as specified.

## 8. Integration and release checks

- [ ] 8.1 Add the picker anchor rules to `src/positioning.css` and cover "Position a picker popup" in `tests/browser/positioning.test.ts`. Add all three elements to `examples/index.html` inside the existing form, with a combobox in `ngui-dialog`. Cover "Reset collection pickers", "Count submitting parts" and "Render without author CSS" in `form-participation.test.ts` and `consumer-owned.test.ts`. Run `pnpm build`, `pnpm typecheck`, `pnpm build-storybook` and `pnpm run test:canary`, and inspect `pnpm pack` for the new modules with no runtime dependencies.
- [ ] 8.2 On the documented Canary build, check both example pages with keyboard, pointer, axe-core and a screen reader: combobox active-descendant announcements, listbox selection announcements and the select picker. Regenerate `reports/canary-environment.json`. Update the README Verified Environment, Probed Capabilities, Manual Checks and Combined Page Verification sections for eighteen elements and nine recipes. Resolve any failed capability before claiming support.

## Workflow follow-up

- Archive `add-collection-pickers` after review, then propose `add-menus-and-navigation`.
