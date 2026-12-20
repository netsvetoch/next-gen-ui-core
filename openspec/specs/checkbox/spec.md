# checkbox Specification

## Purpose

Let authors style and script a native checkbox with declarative mixed and read-only states while the checkbox keeps native labeling, form submission and validation.

## Requirements

### Requirement: Synchronized checked and mixed state
`ngui-checkbox` SHALL enhance one direct native `input type="checkbox"`. Its `checked` property SHALL read and write the input's live checked state. Its boolean `indeterminate` property and attribute SHALL drive the input's mixed state. `:state(checked)` and `:state(indeterminate)` SHALL track the input. Script writes SHALL NOT dispatch events.

#### Scenario: Initialize from markup
- **WHEN** a host with `indeterminate` upgrades around an input with `checked`
- **THEN** the host's `checked` property is true, the input reports a mixed state, assistive technology reports the checkbox as mixed and both `:state(checked)` and `:state(indeterminate)` match

#### Scenario: Write state from script
- **WHEN** script sets the host's `checked` property to false and removes `indeterminate`
- **THEN** the input and the host states update, no `change` or `input` event fires and assistive technology reports the checkbox as not checked

### Requirement: Native user activation
A user activation SHALL toggle the input natively, clear any mixed state and remove the host's `indeterminate` attribute before listeners observe the input's native `change` event. The host SHALL NOT dispatch a second `change` event of its own.

#### Scenario: Activate a mixed checkbox
- **WHEN** a user clicks a mixed checkbox or presses Space on it
- **THEN** its checked state flips (unchecked becomes checked, checked becomes unchecked), it is no longer mixed, the host loses `indeterminate` and `:state(indeterminate)`, and exactly one bubbling `change` event reaches listeners on the host

#### Scenario: Submit and reset a form
- **WHEN** a form containing a named host is submitted, then reset
- **THEN** submission includes the input's value only while it is checked, and reset restores the input's default checked state with the host states following it

### Requirement: Read-only checkbox
The boolean `readonly` property and attribute SHALL block user changes to the checked and mixed state while the checkbox stays focusable, submittable and reported as read-only to assistive technology. `:state(readonly)` SHALL match while it applies. User changes include bulk changes made by activating a group's parent checkbox. Script writes SHALL still apply.

#### Scenario: Attempt to change a read-only checkbox
- **WHEN** a user clicks or presses Space on a read-only checkbox
- **THEN** its checked and mixed state stay the same, no `change` event fires and focus stays on the input

#### Scenario: Activate a parent over a read-only member
- **WHEN** a user activates the parent checkbox of a group that contains a read-only checkbox
- **THEN** the read-only checkbox keeps its checked and mixed state

#### Scenario: Leave read-only mode
- **WHEN** script removes `readonly` from the host
- **THEN** the next user activation toggles the input and the read-only indication the library added is removed from the input
