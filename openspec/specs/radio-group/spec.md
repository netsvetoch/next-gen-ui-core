# radio-group Specification

## Purpose

Expose a set of native radio buttons as one named, scriptable radio group with group-level disabled and read-only states, while keeping native arrow-key selection and form submission.

## Requirements

### Requirement: Grouped native radios
`ngui-radio-group` SHALL expose the radiogroup role, accept an author-provided name through `aria-label` or `aria-labelledby`, and treat descendant `input type="radio"` elements not inside a nested group as members. If no member has a `name`, the host SHALL give members a unique name for that instance and SHALL remove that name from any input that leaves the group.

#### Scenario: Navigate with arrow keys
- **WHEN** a user tabs into a group of three members without author names, the second already checked, and presses ArrowDown
- **THEN** focus enters on the second member, ArrowDown checks and focuses the third, and the members share a single tab stop

#### Scenario: Keep author names
- **WHEN** the members carry an author-provided shared `name` and their form is submitted
- **THEN** the host leaves the name unchanged and the submission contains that name with the checked member's value

### Requirement: Group value
The `value` property SHALL return the checked member's value, or `null` when none is checked. Setting `value` SHALL check the matching member without dispatching events, and setting `null` or an unknown value SHALL clear the selection. User selection SHALL fire the native `change` event once, with no extra host event.

#### Scenario: Observe a user selection
- **WHEN** a user clicks an unchecked member and a listener on the group handles the resulting `change` event
- **THEN** the group's `value` equals that member's value and exactly one `change` event reached the group

#### Scenario: Clear from script
- **WHEN** script sets `value` to `null`
- **THEN** no member is checked, no `change` event fires and a required group fails constraint validation on the next submission

### Requirement: Group disabled and read-only states
The boolean `disabled` attribute SHALL disable all members and restore each member's own disabled state when removed. The boolean `readonly` attribute SHALL keep the checked member unchanged under pointer and keyboard input, report the group as read-only to assistive technology and still allow arrow-key focus movement. `:state(disabled)` and `:state(readonly)` SHALL match accordingly.

#### Scenario: Browse a read-only group
- **WHEN** a user tabs into a read-only group and presses ArrowDown, then clicks another member
- **THEN** focus moves between members while the originally checked member stays checked and no `change` event fires

#### Scenario: Disable the group
- **WHEN** an author adds `disabled` to the host
- **THEN** every member matches `:disabled`, the group is skipped in sequential focus order and the host matches `:state(disabled)`
