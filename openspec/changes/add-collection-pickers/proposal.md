# Proposal

## Why

After `add-value-inputs`, the library covers 23 of Base UI's 39 components. The next gap is choosing from a collection: Listbox, Select, Combobox and Autocomplete. The README lists all four as `planned: add-collection-pickers`. They share one model: a list of authored options, a highlighted or focused option, and typeahead or filtering by option label. Chrome Canary now ships customizable select, so Select can be plain HTML. The other three have no native equivalent: base-select list mode has no keyboard support in this build, and `datalist` can't be styled or filtered.

## What Changes

- Add a **Select** recipe: a native `select` styled with `appearance: base-select`, a `button` with `selectedcontent`, rich option content, `option::checkmark`, `optgroup` and `hr`. It adds no new element, and native keyboard, typeahead, form submission, reset and `required` validation stay as they are.
- Add three autonomous elements. Each works on author-written `role="listbox"` and `role="option"` markup and uses no generated content:
  - **`ngui-listbox`**: an always-visible list.
    - The host exposes the listbox role, and native `focusgroup="listbox"` gives arrow keys, Home and End, and a single tab stop.
    - The library adds single selection, `multiple` (toggle) selection, `multiple="opt-in"` selection, Shift range selection, typeahead, `activate-on-focus`, a silent `value` property and one `change` event per user action.
    - It has no form value, matching Base UI.
  - **`ngui-combobox`**: an input that filters a popup list of predefined options.
    - The host is a **form-associated custom element**: it submits the selected options' values under its `name`, validates `required` and follows form reset, `fieldset[disabled]` and state restore.
    - It adds Intl-collated filtering, an active option highlighted through `aria-activedescendant`, an empty-state part, `multiple` with Backspace removal, a `--clear` command, and a `--deselect` command for author-rendered chips.
    - It adds `:state(user-invalid)`, because Canary doesn't apply `:user-invalid` to form-associated hosts.
  - **`ngui-autocomplete`**: a native text input that suggests completions from a popup list.
    - The input keeps its value, name and validation.
    - It adds the `mode` values `list`, `both`, `inline` and `none` (mapped to `aria-autocomplete`), `auto-highlight`, `open-on-click`, `submit-on-select` and a `--clear` command.
- Popups are native `popover="manual"` surfaces that the host opens and dismisses. The optional `positioning.css` export gains anchor rules for them.
- `defineAll()` registers the three new tags under the existing collision rules. The README coverage table, probes and verification report are updated.
- Base UI features out of scope, each listed in its element's or recipe's documentation:
  - **Select:** multiple selection in a dropdown, filterable select, item alignment with the trigger and scroll arrows.
  - **All three elements:** virtualization, grid layout, creatable items and a Status part that the library fills.

## Capabilities

### New Capabilities

- `listbox`: Selecting one or more options from an always-visible list with roving focus, typeahead and range selection.
- `combobox`: Choosing one or more predefined options by filtering a popup list from a text input, with the selection submitted as form values.
- `autocomplete`: Completing free text in a native input from a filtered popup list of suggestions.

### Modified Capabilities

- `native-recipes`: Adds the Select recipe to the published recipe set.
- `element-integration`:
  - Registration covers the three new tags.
  - Form participation adds `ngui-autocomplete` through its native input and `ngui-combobox` as the one form-associated host.
  - `positioning.css` covers the picker popups.

## Impact

- **Code:**
  - New `src/listbox.js`, `src/combobox.js` and `src/autocomplete.js`.
  - Shared option-collection and popup helpers in `src/collection.js` and `src/picker-popup.js`.
  - Updated `src/index.js` and `src/positioning.css`. Reuses `src/lifecycle.js`.
- **Tests and tooling:**
  - New browser test files.
  - Extended `recipes.test.ts`, `registration.test.ts`, `readme-coverage.test.ts`, `form-participation.test.ts`, `consumer-owned.test.ts` and `positioning.test.ts`.
  - New probes in `tests/browser/capability-probes.ts`.
  - A regenerated `reports/canary-environment.json`.
- **Docs and examples:** Storybook stories for each element and the Select recipe, plus updates to `examples/index.html`, `examples/recipes.html` and the README (coverage, probes and verification).
- **API:** Additive only, with three new exported classes and tags. Pages that already define a new tag name get the existing collision error.
- **Dependencies:** None at runtime. The browser target is still the documented Chrome Canary build with no experimental flags.
