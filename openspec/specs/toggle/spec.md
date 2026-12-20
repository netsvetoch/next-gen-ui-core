# toggle Specification

## Purpose

Let users switch a persistent button state on or off while keeping its accessible name stable.

## Requirements

### Requirement: Synchronized pressed state
`ngui-toggle` SHALL enhance one native `button type="button"`. Its boolean `pressed` property and attribute, `:state(pressed)` selector and button's `aria-pressed` SHALL represent the same state. Absence of `pressed` SHALL mean off.

#### Scenario: Initialize and update
- **WHEN** a host starts with `pressed` present
- **THEN** the property is true, the selector matches and the button exposes `aria-pressed="true"`
- **AND** setting the property to false removes the attribute, clears the selector and sets `aria-pressed="false"` without emitting `change`

#### Scenario: Update through HTML attributes
- **WHEN** script adds or removes `pressed` on a connected host
- **THEN** the property, accessible state and selector follow the attribute without emitting `change`

### Requirement: User activation
Each enabled activation SHALL invert the state once and dispatch one bubbling, composed `change` event from the host after synchronization. The boolean `disabled` property SHALL reflect the host attribute and disable activation when true.

#### Scenario: Operate inside a form
- **WHEN** a user clicks the button or activates it with Enter or Space
- **THEN** the event listener reads the new pressed state, the button retains its accessible name and the form does not submit

#### Scenario: Block disabled interaction
- **WHEN** the host is disabled and the user attempts to activate its button
- **THEN** the button is natively disabled, its pressed state is unchanged and no `change` event fires
