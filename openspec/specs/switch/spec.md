# switch Specification

## Purpose

Let authors present an on/off setting with switch semantics and state exposed to CSS, built on a native checkbox so labeling, form submission and validation stay native.

## Requirements

### Requirement: Switch semantics and state
`ngui-switch` SHALL enhance one direct native `input type="checkbox"` and expose it to assistive technology with the switch role, keeping any author-provided role. Its `checked` property SHALL read and write the input's live checked state without dispatching events, and `:state(checked)` SHALL track it. The switch SHALL never report a mixed state.

#### Scenario: Inspect an upgraded switch
- **WHEN** a host upgrades around a labeled, checked input
- **THEN** assistive technology reports a switch with the label's name in the on state, and the host matches `:state(checked)`

#### Scenario: Write a mixed state from script
- **WHEN** script sets `indeterminate` to true on the input of an upgraded switch and dispatches no event
- **THEN** the input stays not mixed and assistive technology still reports the on or off state

#### Scenario: Release on replacement
- **WHEN** the input is replaced by an equivalent input
- **THEN** the removed input loses the switch role the library added and the replacement gains it

### Requirement: Switch activation
A user activation SHALL toggle the input natively and fire its native `change` event once, with no extra host event. The boolean `readonly` property and attribute SHALL block user changes, keep the input focusable and submittable, report the switch as read-only and match `:state(readonly)`.

#### Scenario: Toggle with the keyboard
- **WHEN** a user focuses an off switch and presses Space
- **THEN** the switch turns on, assistive technology reports the on state, `:state(checked)` matches and exactly one `change` event bubbles from the input

#### Scenario: Submit a read-only switch
- **WHEN** a user clicks a read-only, named, on switch and then submits its form
- **THEN** the switch stays on, no `change` event fires and the submission includes the input's value
