# checkbox-group Specification

## Purpose

Give a set of checkboxes one scriptable value and an optional parent checkbox that reflects and controls its children, while each checkbox stays native.

## Requirements

### Requirement: Shared group value
`ngui-checkbox-group` SHALL treat each descendant `ngui-checkbox` as a member, unless it belongs to a nested group or has `parent`. Its `value` property SHALL return the input values of checked members in document order. Setting `value` SHALL check exactly the members whose input value is listed, without dispatching events. Setting `value` is a script write and SHALL still reach read-only members.

#### Scenario: Read the value after user input
- **WHEN** a user checks a member and a listener on the group handles the resulting `change` event
- **THEN** the group's `value` already includes that member's input value, and exactly one `change` event reached the group

#### Scenario: Set the value from script
- **WHEN** script sets `value` to a list naming one existing member and one unknown value
- **THEN** only the named member is checked, the unknown value is ignored, the getter returns the named member's value and no `change` event fires

### Requirement: Parent checkbox state
A descendant `ngui-checkbox` with `parent` SHALL reflect and control the writable members: those that are enabled and not read-only. It SHALL be checked when all writable members are checked, unchecked when none is or there is no writable member, and mixed otherwise. Adding or removing a member's `readonly` SHALL recalculate the parent. Writing a checkbox host's `checked` property from script SHALL recalculate the parent without dispatching events.

#### Scenario: Disable and enable the members from outside
- **WHEN** the group or an enclosing `fieldset` of a group with every member checked is disabled and then enabled
- **THEN** the parent is unchecked and not mixed while disabled, checked again afterwards, and its first activation unchecks every writable member

#### Scenario: Check members from script
- **WHEN** script checks some and then all writable members through their host `checked` property
- **THEN** the parent becomes mixed and then checked, no `change` event fires, and activating the parent unchecks every writable member

#### Scenario: Reflect partial selection
- **WHEN** a user checks one of three writable members
- **THEN** the parent checkbox reports a mixed state and its host matches `:state(indeterminate)`

### Requirement: Parent checkbox activation
Activating the parent checkbox SHALL uncheck every writable member when all are checked, and check every writable member otherwise, judged from the members at the time of activation rather than from the parent's own toggled state. Disabled and read-only members SHALL keep their state.

#### Scenario: Toggle all from the parent
- **WHEN** a user activates a mixed parent checkbox and then activates it again
- **THEN** the first activation checks every writable member and the parent, the second unchecks them, each activation produces exactly one `change` event (from the parent's input), and a disabled member keeps its original state throughout

#### Scenario: Toggle all around read-only and disabled members
- **WHEN** a group mixes unchecked writable members with checked and unchecked read-only and disabled members, and a user activates the parent twice
- **THEN** the first activation checks only the writable members and leaves the parent checked and not mixed, the second unchecks only the writable members and leaves the parent unchecked, and every read-only and disabled member keeps its original state

### Requirement: Group disabling
The boolean `disabled` property and attribute SHALL disable every member and parent input while present, match `:state(disabled)`, and restore each input's own disabled state when removed. Members added while the group is disabled SHALL become disabled.

#### Scenario: Disable and re-enable a group
- **WHEN** an author disables a group containing one member already disabled by its own markup, then removes `disabled`
- **THEN** all members are unavailable while the group is disabled, and afterwards only the member authored as disabled stays disabled
