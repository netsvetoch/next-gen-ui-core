# Spec Delta

## Purpose

Let users select one or more options from an always-visible list with the keyboard or pointer, while authors write the list, options and groups as their own markup.

## ADDED Requirements

### Requirement: Listbox options
`ngui-listbox` SHALL expose the listbox role unless the author provides another `role`, and SHALL take its name from author `aria-label` or `aria-labelledby`. Its options SHALL be descendants with `role="option"` and a non-empty `data-value`, including options inside `role="group"` elements. An option's label SHALL be its `data-label`, or else its trimmed text.

#### Scenario: Inspect a grouped listbox
- **WHEN** a listbox named "Fruits" upgrades with one ungrouped option and two options inside a `role="group"` element named "Citrus"
- **THEN** assistive technology reports a listbox named "Fruits" with three options, two of them inside the group "Citrus"

### Requirement: Listbox value
Options with `aria-selected="true"` in the author's markup SHALL form the initial selection, and the library SHALL keep each option's `aria-selected` equal to its selection state. Without `multiple`, the `value` property SHALL return the selected value or null. With `multiple`, it SHALL return the selected values in document order. Setting `value` SHALL select exactly the matching options without dispatching events.

#### Scenario: Upgrade with an authored selection
- **WHEN** a listbox upgrades around three options, the second of which has `aria-selected="true"`
- **THEN** assistive technology reports a single-select listbox with only the second option selected, and `value` returns that option's `data-value`

#### Scenario: Set the value from script
- **WHEN** script sets `value` to a list naming two options of a listbox with `multiple`
- **THEN** exactly those options report selected, and no `change` event fires

### Requirement: Listbox focus navigation
The listbox SHALL be one sequential focus stop that returns to the last focused option, and its options SHALL take real focus. ArrowUp and ArrowDown, or ArrowLeft and ArrowRight with `orientation="horizontal"`, plus Home and End, SHALL move focus between options. Focus SHALL stop at the ends unless the boolean `loop` attribute is present. Options with `aria-disabled="true"` SHALL stay focusable.

#### Scenario: Arrow through a list
- **WHEN** a user tabs into a listbox with no selection, presses ArrowDown twice, presses End, and then presses Tab and Shift+Tab
- **THEN** focus moves from the first option to the third and then to the last, leaves the listbox, and returns to the last option, with no selection change

#### Scenario: Loop at the end
- **WHEN** focus is on the last option of a listbox with `loop` and the user presses ArrowDown
- **THEN** focus moves to the first option

### Requirement: Listbox typeahead
Typing printable characters SHALL move focus to the next option whose label starts with the typed text, ignoring case. The typed text SHALL reset after a short pause, and Space SHALL extend it while a typeahead is in progress.

#### Scenario: Typeahead to an option
- **WHEN** focus is on "Apple" in a list containing "Apple", "Banana" and "Blueberry", and the user types "bl" quickly
- **THEN** focus moves to "Blueberry" without changing the selection

### Requirement: Single and multiple selection
Without `multiple`, clicking an option or pressing Space or Enter on it SHALL make it the only selected option. With `multiple`, those actions SHALL toggle that option alone. With `multiple="opt-in"`, a plain click or keypress SHALL replace the selection, and Ctrl+click or Cmd+click SHALL toggle one option. Options with `aria-disabled="true"` SHALL never become selected. This applies to clicks and keys, script, authored markup. An option disabled after it was selected SHALL stay selected. When several options share a `data-value`, the first enabled one SHALL stand for the value: only it reports selected.

#### Scenario: Select in single mode
- **WHEN** "Apple" is selected and a user presses ArrowDown and then Space on "Banana"
- **THEN** only "Banana" is selected and `value` returns its value

#### Scenario: Add with a modifier in opt-in mode
- **WHEN** "Apple" is selected in a listbox with `multiple="opt-in"`, and the user Ctrl+clicks "Cherry" and then clicks "Banana"
- **THEN** after the Ctrl+click "Apple" and "Cherry" are selected, and after the plain click only "Banana" is selected

### Requirement: Range selection
In both multiple modes, Shift+click and Shift+Arrow SHALL select the enabled options between the anchor and the target. The anchor is the last option selected without Shift. Enabled options that leave the range SHALL be deselected.

#### Scenario: Select a range
- **WHEN** a user clicks the second option of a listbox with `multiple`, then presses Shift+ArrowDown twice and Shift+ArrowUp once
- **THEN** the second and third options are selected and the fourth is not

### Requirement: Activate on focus
With the boolean `activate-on-focus` attribute, moving focus by arrow keys, Home, End or typeahead SHALL select the focused option and replace the selection, unless the option is disabled.

#### Scenario: Select by moving focus
- **WHEN** a single-select listbox has `activate-on-focus` and a user presses ArrowDown from the selected first option
- **THEN** the second option is focused and selected

### Requirement: Listbox change events
Each user action that changes the selection SHALL dispatch exactly one bubbling `change` event from the host after `value` has settled. Actions that change nothing SHALL dispatch none.

#### Scenario: Count events for a range
- **WHEN** a user extends a range with three Shift+ArrowDown presses, the last of which reaches a disabled option, and then presses Space on an already selected option in single mode
- **THEN** each of the first two presses fires one `change` event, and the third press and the Space press fire none

### Requirement: Listbox disabling
The boolean `disabled` attribute SHALL remove the listbox from sequential focus, expose it as disabled and ignore selection input. Removing it SHALL restore everything.

#### Scenario: Disable a listbox
- **WHEN** an author adds `disabled` to a listbox and a user tabs through the page and clicks an option
- **THEN** focus skips the listbox, the click changes nothing and assistive technology reports the listbox as unavailable, and removing `disabled` restores focus and selection behavior

### Requirement: Dynamic options
Options added, removed or changed after upgrade SHALL take part from the next interaction. Removing a selected option SHALL drop its value from `value` without an event.

#### Scenario: Remove a selected option
- **WHEN** script removes the selected option from a single-select listbox
- **THEN** `value` returns null, no `change` event fires, and the remaining options stay navigable
