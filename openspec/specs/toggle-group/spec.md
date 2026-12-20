# toggle-group Specification

## Purpose

Coordinate a row or column of toggle buttons as one group with single or multiple pressed values and a single arrow-key navigable tab stop.

## Requirements

### Requirement: Grouped toggle value
`ngui-toggle-group` SHALL treat direct `ngui-toggle` children with a non-empty `value` attribute as items, and SHALL expose the group role unless the author provides another role. Its `value` property SHALL return the values of pressed items in document order. Setting `value` SHALL press exactly the listed items without dispatching events.

#### Scenario: Read the value after activation
- **WHEN** a user activates an unpressed item and a listener on the group handles the item's `change` event
- **THEN** the group's `value` already reflects the activation, and exactly one `change` event reached the group

#### Scenario: Set the value from script
- **WHEN** script sets `value` to a list naming two items in a group with `multiple`
- **THEN** both items become pressed, the others unpressed, and no `change` event fires

### Requirement: Single and multiple selection
Without `multiple`, at most one item SHALL be pressed: pressing an item SHALL unpress the others, and activating the pressed item SHALL leave none pressed. With `multiple`, items SHALL toggle independently.

#### Scenario: Switch the pressed item
- **WHEN** a user activates a different item in a single-selection group
- **THEN** the previously pressed item becomes unpressed without its own `change` event and the new item is the only pressed one

### Requirement: Script selection in single mode
When a script presses an item while another item is pressed in single-selection mode, the most recently pressed item SHALL stay pressed and the others SHALL become unpressed without dispatching events.

#### Scenario: Script presses another item in single mode
- **WHEN** a single-selection group has one pressed item and a script sets another item's `pressed` property or attribute to true
- **THEN** the newly pressed item stays pressed, the previous item becomes unpressed, and no `change` event fires

### Requirement: Single-selection mode transition
When `multiple` is removed or the group upgrades with several pressed items, only the first in document order SHALL stay pressed.

#### Scenario: Leave multiple mode
- **WHEN** an author removes `multiple` from a group with three pressed items
- **THEN** only the first pressed item in document order stays pressed and no `change` event fires

### Requirement: Group keyboard navigation
The group's items SHALL form one sequential focus stop, except where a focusable non-item child sits between them and splits them into separate stops. Arrow keys SHALL move focus between enabled items along the `orientation` axis (`horizontal` by default, or `vertical`), without changing pressed state, and wrap at the ends unless `noloop` is present.

#### Scenario: Navigate a horizontal group
- **WHEN** a user tabs into a horizontal group, presses ArrowRight on the last enabled item, then presses Tab
- **THEN** focus wraps to the first enabled item, no pressed state changes, and Tab leaves the group

#### Scenario: Stop at the ends
- **WHEN** a vertical group has `noloop` and a user presses ArrowDown on its last enabled item
- **THEN** focus stays on that item and ArrowRight does not move focus

### Requirement: Non-item children
Arrow keys SHALL skip direct children that are not items, including everything inside them, while those children stay reachable with Tab. A child that declares its own `focusgroup` SHALL keep it.

#### Scenario: Skip non-item children
- **WHEN** a toggle without a value sits between two items and a user presses ArrowRight on the first item
- **THEN** focus moves to the second item, and the unvalued toggle is still reachable with Tab

### Requirement: Toggle group disabling
The boolean `disabled` attribute SHALL disable every item and restore each item's own state when removed.

#### Scenario: Disable and re-enable a toggle group
- **WHEN** an author disables a group containing one item already disabled by its own markup, then removes `disabled`
- **THEN** all items are unavailable while the group is disabled, and afterwards only the item authored as disabled stays disabled
