# Spec Delta

## Purpose

Let users choose one or more predefined options by typing to filter a popup list, and submit the chosen options' values with a form, while authors write the input, popup and options as their own markup.

## ADDED Requirements

### Requirement: Combobox parts
`ngui-combobox` SHALL enhance one direct text-entry `input` and one direct `popover` surface that is, or contains, an element with `role="listbox"`. Options SHALL be descendants of that listbox with `role="option"` and a non-empty `data-value`. An option's label SHALL be its `data-label`, or else its trimmed text.

#### Scenario: Late popup
- **WHEN** a combobox host connects with only its input and later receives the popup surface with options
- **THEN** typing in the input opens and filters the new popup without manual initialization

### Requirement: Combobox semantics
The input SHALL expose the combobox role unless it has an author `role`, and SHALL expose list autocompletion, its expanded state and control of the listbox. The highlighted option SHALL be the input's active descendant. Options SHALL never receive focus: while bound, a sequentially focusable option SHALL be taken out of the tab order, and its authored `tabindex` SHALL be restored on release. Each option's `aria-selected` SHALL match its selection state.

#### Scenario: Inspect a closed combobox
- **WHEN** a combobox whose input is labeled "Country" upgrades with its popup closed
- **THEN** assistive technology reports a collapsed combobox named "Country" with list autocompletion that controls the listbox and has no active descendant

### Requirement: Filtering
Typing in the input SHALL open the popup and show only options whose label contains the input text. Matching SHALL ignore case and accents, using `Intl.Collator` with the nearest `lang`. `filter="starts-with"` SHALL match label prefixes. `filter="none"` SHALL show every option and leave filtering to the author. Options added or removed while the popup is open SHALL be filtered as they arrive.

#### Scenario: Filter by typing
- **WHEN** a user types "can" into a combobox with options "Canada", "Cameroon" and "Mexico", inside a host with `lang="en"`
- **THEN** the popup opens, only "Canada" is visible and the input reports expanded

#### Scenario: Match without accents
- **WHEN** a user types "sao" into a combobox with the option "São Tomé"
- **THEN** "São Tomé" stays visible

### Requirement: Filtered visibility
The host SHALL hide non-matching options, and groups with no visible options, with the `hidden` attribute, and restore them when the popup closes. A descendant of the surface with the `data-empty` attribute SHALL be hidden unless no option is visible.

#### Scenario: Show the empty state
- **WHEN** a user types "zz" so that no option matches, and then closes the popup
- **THEN** while open, every option and group is hidden and the `data-empty` part is visible, and after closing, the options and groups lose the library's `hidden` attribute

### Requirement: Highlight navigation
ArrowDown and ArrowUp SHALL open a closed popup and highlight the selected option, or else the first (ArrowDown) or last (ArrowUp) visible option. While the popup is open, they SHALL move the highlight through visible enabled options. Moving past either end SHALL clear the highlight, and the next key SHALL wrap around. Pointer movement over an option SHALL highlight it. The highlighted option SHALL carry `data-highlighted` and be scrolled into view.

#### Scenario: Wrap through the input
- **WHEN** the last visible option is highlighted and the user presses ArrowDown twice
- **THEN** the first press clears the highlight and the active descendant, and the second highlights the first visible option

### Requirement: Combobox keys
Enter SHALL select the highlighted option without submitting the form. With no highlighted option, Enter SHALL keep its native behavior. Escape from the input or any other control inside the host SHALL close an open popup, keep the input text, its selection and the value, and leave an enclosing dialog or popover open. Focus inside the popup SHALL return to the input. Options with `aria-disabled="true"` SHALL be skipped by arrow keys and SHALL NOT be selectable. This applies to clicks and keys, script, authored markup, form reset and state restoration. An option disabled after it was selected SHALL stay selected. When several options share a `data-value`, the first enabled one SHALL stand for the value: only it reports selected.

#### Scenario: Choose with the keyboard
- **WHEN** a user focuses an empty combobox inside a form, presses ArrowDown twice and then Enter
- **THEN** the first option is highlighted, then the second, and Enter selects the second, closes the popup and does not submit the form

### Requirement: Single selection
Without `multiple`, selecting an option SHALL make it the value, write its label into the input, close the popup and clear the filter. When the popup closes or focus leaves the host while the input text differs from the selected label, the text SHALL return to that label. Committing an empty input by Enter or by leaving the host SHALL clear the value.

#### Scenario: Revert unmatched text
- **WHEN** "Canada" is selected, and the user types "Mex", selects nothing and tabs away
- **THEN** the input reads "Canada" again, the value is unchanged and the popup is closed

### Requirement: Clear command
A `button` in the host, outside the surface, with `command="--clear"` and `commandfor` naming the input SHALL clear the selection and the input text and focus the input.

#### Scenario: Clear with the button
- **WHEN** a user activates the `--clear` button of a combobox holding "Canada"
- **THEN** the input is empty and focused and `value` is null

### Requirement: Combobox change events
Every selection change made by a user, including clearing and removal, SHALL dispatch exactly one bubbling `change` event from the host after `value` has settled. Text edits alone SHALL dispatch none. The input's own `input` events stay native.

#### Scenario: Count events
- **WHEN** a user types "Mex", selects "Mexico", types more text, tabs away so the text reverts, and then activates `--clear`
- **THEN** the host fires exactly two `change` events, one for the selection and one for the clear

### Requirement: Multiple selection
With the boolean `multiple` attribute, `value` SHALL be an array of selected values in selection order. Selecting an option SHALL toggle it, clear the input text and keep the popup open. Backspace in an empty input SHALL remove the last value.

#### Scenario: Build and trim a selection
- **WHEN** a user selects "Canada" and then "Mexico" and presses Backspace in the empty input
- **THEN** `value` becomes `["ca"]`, then `["ca", "mx"]`, then `["ca"]`, and the popup stays open while selecting

### Requirement: Deselect command for chips
In multiple mode, a `button` in the host, outside the surface, with `command="--deselect"`, `commandfor` naming the input and a `value` attribute SHALL remove that value. The library SHALL write no chip markup: authors render chips from `value` when `change` fires.

#### Scenario: Remove a chip
- **WHEN** `value` is `["ca", "mx"]` and the user activates an author chip button with `command="--deselect"` and `value="ca"`
- **THEN** `value` becomes `["mx"]` and one `change` event fires

### Requirement: Combobox popup
Clicking the input SHALL open the popup. A direct child `button type="button"` with `command="toggle-popover"` targeting the surface SHALL toggle it natively, and the host SHALL keep or move focus to the input. A pointer press outside both the host and the surface, or focus leaving both, SHALL close the popup. The host SHALL match `:state(open)` while the surface is open, and its read-only `open` property SHALL agree.

#### Scenario: Open from the trigger
- **WHEN** a user clicks the trigger button of a closed combobox
- **THEN** the popup opens, focus is in the input, the input reports expanded and the host matches `:state(open)`

#### Scenario: Dismiss from outside
- **WHEN** the popup is open and the user clicks a text field elsewhere on the page
- **THEN** the popup closes, the text field receives focus and the input reports collapsed

### Requirement: Form-associated value
The host SHALL be a form-associated custom element. With a `name`, the owning form's submission SHALL contain one entry per selected value under that name, and nothing for an empty value. The documented markup gives the visible input no `name`. Setting `value` from script SHALL update the selection, input text, form value and validity without dispatching events.

#### Scenario: Submit several values
- **WHEN** a form contains a combobox with `name="countries"` and `multiple`, whose value is `["ca", "mx"]`
- **THEN** the form data contains exactly two `countries` entries, "ca" and "mx", and no entry for the visible input

### Requirement: Required validation
With the boolean `required` attribute and no value, the host SHALL be invalid with the browser's own message for an unselected list, anchored to the input. After the user commits a selection change, or a submission attempt fails validation, the host SHALL match `:state(user-invalid)` while invalid, and the input SHALL report itself invalid.

#### Scenario: Require a selection
- **WHEN** a user submits a form whose `required` combobox has no value
- **THEN** submission is blocked, the validation message points at the input, the host matches `:invalid` and `:state(user-invalid)`, and assistive technology reports the input as invalid

### Requirement: Combobox form lifecycle
Form reset SHALL restore the selection from options marked `aria-selected="true"` in the author's markup, close the popup and clear `:state(user-invalid)`. The boolean `disabled` attribute or a disabled ancestor `fieldset` SHALL disable the input and the host's buttons and restore them afterwards. Browser form-state restoration SHALL restore the value.

#### Scenario: Reset and disable
- **WHEN** a combobox whose markup preselects "Canada" is changed to "Mexico", its form is reset, and the form is then placed in a disabled fieldset
- **THEN** the value returns to "ca" with the input reading "Canada", and the input and the host's buttons become unavailable

### Requirement: Read-only combobox
The boolean `readonly` attribute SHALL make the input read-only, keep the popup closed and prevent every selection change, while the input stays focusable.

#### Scenario: Try to change a read-only combobox
- **WHEN** a user focuses a read-only combobox, presses ArrowDown and Backspace and clicks its trigger
- **THEN** the popup stays closed, the value and text are unchanged and no `change` event fires
