# otp-field Specification

## Purpose

Let users type, paste or autofill a fixed-length one-time code into a single native input, while authors can present it as separate character boxes.

## Requirements

### Requirement: Code length and native hints
`ngui-otp-field` SHALL enhance one direct text-entry `input`. Its required positive integer `length` attribute SHALL set the input's maximum and minimum length. The host SHALL default the input's `autocomplete` to `one-time-code`, and its `inputmode` and `pattern` to match the `validation` attribute. Author-provided values for those three attributes SHALL be kept.

#### Scenario: Upgrade a six-digit field
- **WHEN** a host with `length="6"` upgrades around a labeled input without hints
- **THEN** the input has a 6-character limit, `autocomplete="one-time-code"`, numeric `inputmode` and a pattern requiring six digits, and a required input with three digits fails constraint validation

### Requirement: Character filtering
The `validation` attribute SHALL accept `numeric` (default), `alpha`, `alphanumeric` or `none`. Typed, pasted or autofilled text SHALL drop whitespace, hyphens and characters the type disallows, keep the remaining characters in order up to `length`, and place the caret after the last inserted character. Fully rejected input SHALL leave the value unchanged without an `input` event.

#### Scenario: Paste a formatted code
- **WHEN** a user pastes "123-456 7" into an empty numeric field with `length="6"`
- **THEN** the value becomes "123456", one `input` event fires and the caret sits at the end

#### Scenario: Reject a letter
- **WHEN** a user types "a" into a numeric field
- **THEN** the value stays the same, the caret stays where it was and no `input` event reaches listeners

### Requirement: Completion
`:state(complete)` SHALL match while the value has `length` characters. When user input makes the value complete, the host SHALL dispatch one bubbling `complete` event after synchronization. With the boolean `auto-submit` attribute, it SHALL then request submission of the owning form, so that form validation and `submit` listeners run. Text that is still being composed SHALL NOT dispatch `complete` or request submission; the host SHALL decide from the value left when composition ends.

#### Scenario: Complete and auto-submit
- **WHEN** a user types the last digit in a field with `auto-submit` inside a form
- **THEN** the host matches `:state(complete)`, one `complete` event fires, and then the form's `submit` event fires once

#### Scenario: Compose the last digit
- **WHEN** a user composes the last digit with an input method and changes it before confirming
- **THEN** nothing is announced or submitted during composition, and one `complete` event fires for the confirmed code

#### Scenario: Cancel a composition
- **WHEN** a user cancels the composition of the last digit
- **THEN** no `complete` event fires and the form is not submitted

#### Scenario: Edit after completion
- **WHEN** a user deletes a character from a complete code and retypes it
- **THEN** `:state(complete)` clears and then matches again, and a second `complete` event fires

### Requirement: Decorative slot mirroring
A direct child with `aria-hidden="true"` and the `data-otp-slots` attribute SHALL act as the slot container. The host SHALL write the character at each position into the container's matching element child, or "•" when the input's `type` is `password`, and mark each slot with `data-filled` and the slot at the caret with `data-active` while the input is focused. Slots SHALL never be focusable or exposed.

#### Scenario: Focusable slot content
- **WHEN** a slot or its descendant is focusable and a user presses Tab from the input
- **THEN** focus skips the slot container

#### Scenario: Mirror typing into slots
- **WHEN** a user focuses a six-slot field and types "12"
- **THEN** the first two slots show "1" and "2" and have `data-filled`, the third slot has `data-active`, and the accessibility tree exposes only the input with value "12"

#### Scenario: Remove the slot container
- **WHEN** the slot container is removed from the host
- **THEN** the library removes the text and attributes it wrote from the removed slots and the input keeps working

### Requirement: Inert slot container
The host SHALL keep the slot container `inert` while it mirrors, even after an author removes `inert`. When the container stops mirroring, because the container, the input or the host is removed or the container loses `aria-hidden="true"`, the host SHALL restore the container's authored `inert` state.

#### Scenario: Remove inert from a mirroring container
- **WHEN** script removes `inert` from a slot container that the host mirrors into
- **THEN** the host makes the container `inert` again

#### Scenario: Release a container
- **WHEN** a slot container authored without `inert` is removed from its host, and a slot container authored with `inert="author"` is released when its host is removed
- **THEN** the first container has no `inert` attribute and the second keeps `inert="author"`
