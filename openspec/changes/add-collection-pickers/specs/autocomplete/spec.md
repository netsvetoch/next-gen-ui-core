# Spec Delta

## Purpose

Let users type free text in a native input and complete it from a popup list of suggestions, while the input keeps its native value, form submission and validation.

## ADDED Requirements

### Requirement: Autocomplete parts
`ngui-autocomplete` SHALL enhance one direct text-entry `input` and one direct `popover` surface that is, or contains, an element with `role="listbox"`. Options SHALL be descendants of that listbox with `role="option"`. An option's completion text SHALL be its `data-value`, or else its trimmed text.

#### Scenario: Complete from text-only options
- **WHEN** a user chooses an option that has no `data-value` and reads "Red Sea"
- **THEN** the input reads "Red Sea"

### Requirement: Native autocomplete value
The native input SHALL own the value: it submits, resets and validates natively, and the host SHALL add no form value.

#### Scenario: Submit free text
- **WHEN** a user types "pineapple pizza" into an autocomplete whose input has `name="q"` and no matching option, and submits the form
- **THEN** the submission contains `q` with "pineapple pizza" and no other entry from the autocomplete

### Requirement: Autocomplete semantics
The input SHALL expose the combobox role unless it has an author `role`, and SHALL expose its expanded state, control of the listbox and an `aria-autocomplete` value that matches `mode`. The highlighted option SHALL be the input's active descendant, and options SHALL never receive focus: while bound, a sequentially focusable option SHALL be taken out of the tab order, and its authored `tabindex` SHALL be restored on release.

#### Scenario: Inspect an open autocomplete
- **WHEN** a user types into an autocomplete with `mode="both"` and `auto-highlight`
- **THEN** assistive technology reports an expanded combobox with `both` autocompletion whose active descendant is the first visible option

### Requirement: Autocomplete modes
The `mode` attribute SHALL accept `list` (default), `both`, `inline` or `none`. In `list` and `both`, typing SHALL filter options by label as `ngui-combobox` does, including hiding empty groups and showing a `data-empty` part. In `inline` and `none`, every option SHALL stay visible.

#### Scenario: Keep a static list
- **WHEN** a user types "ca" into an autocomplete with `mode="none"` and the options "Canada" and "Mexico"
- **THEN** both options stay visible and the input reads "ca"

### Requirement: Inline completion
In `both` and `inline` modes, inserting text at the end of the input SHALL complete it with the rest of the first option whose completion text starts with the typed text. The added part SHALL be selected so further typing replaces it. Deleting SHALL NOT trigger completion. Only input types with a text selection (`text`, `search`, `tel` and `url`) can show a completion. On other text types, such as `email`, `both` SHALL behave and be reported as `list` and `inline` as `none`: the input's `aria-autocomplete` SHALL report this effective mode, and SHALL follow a change of the input's `type`.

#### Scenario: Request inline completion on an email input
- **WHEN** a user types "can" into an autocomplete with `mode="both"` whose input has `type="email"`
- **THEN** the input reads "can", the options are filtered, and the input reports `aria-autocomplete="list"`

#### Scenario: Complete inline
- **WHEN** a user types "can" at the end of an empty input of an autocomplete with `mode="both"` and the options "Canada" and "Cameroon"
- **THEN** the input reads "Canada" with "ada" selected, only "Canada" is visible in the popup, and pressing Backspace leaves "can" without completing again

### Requirement: Autocomplete opening and highlight
Typing SHALL open the popup. Clicking the input SHALL open it only with the boolean `open-on-click` attribute. Arrow keys, wrapping through the input, pointer highlighting, `data-highlighted`, scrolling into view, Escape and dismissal SHALL behave as in `ngui-combobox`. With `auto-highlight`, the first visible option SHALL be highlighted after each text change. With `auto-highlight="always"`, the highlight SHALL also return to it when the pointer leaves the popup.

#### Scenario: Open on click
- **WHEN** a user clicks the empty input of an autocomplete with `open-on-click`, and then clicks the input of another autocomplete without it
- **THEN** the first popup opens showing every option, and the second stays closed until the user types

#### Scenario: Keep free text on Enter
- **WHEN** a user types "re" in an autocomplete without `auto-highlight` and presses Enter with no option highlighted
- **THEN** the input keeps "re" and Enter keeps its native behavior

### Requirement: Choosing a suggestion
Choosing an option by click or Enter SHALL write its completion text into the input, place the caret at the end, close the popup, and dispatch one `input` event and one `change` event from the input. Leaving the input afterwards SHALL NOT produce a second `change` for listeners on the input or bubbling-phase listeners above it, including when the input sanitizes the completion text. Capturing listeners above the host are not covered: they see the native `change` before the host can stop it. With the boolean `submit-on-select` attribute, choosing SHALL then request submission of the owning form.

#### Scenario: Choose a suggestion and submit
- **WHEN** a user types "re" in an autocomplete with `auto-highlight` and `submit-on-select` inside a form, then presses Enter
- **THEN** the first matching option's text fills the input, the popup closes, the input fires one `input` and one `change` event, and the form's `submit` event fires once

### Requirement: Autocomplete clear command
A `button` in the host, outside the surface, with `command="--clear"` and `commandfor` naming the input SHALL empty the input, focus it, close the popup, and dispatch one `input` event and one `change` event when the input had text.

#### Scenario: Clear the query
- **WHEN** a user activates the `--clear` button of an autocomplete containing "red"
- **THEN** the input is empty and focused, the popup is closed, and one `input` and one `change` event fire
