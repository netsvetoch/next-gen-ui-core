# accordion Specification

## Purpose

Let authors group native disclosures for independent expansion or allow only one open item per group.

## Requirements

### Requirement: Native disclosure interaction
`ngui-accordion` SHALL enhance direct `details` children with named `summary` controls, preserving initial `open` values in default mode. Its `:state(open)` SHALL match when any direct item is open after disclosure events settle.

#### Scenario: Compare two items
- **WHEN** one item starts open and a user activates another summary by click, Enter or Space
- **THEN** both items remain open, their summaries expose expanded state and both summaries remain in normal keyboard order

#### Scenario: Close the final item
- **WHEN** a consumer clears the last open item's `open` property
- **THEN** its content collapses, the summary exposes collapsed state and the host ceases matching `:state(open)`

### Requirement: Exclusive groups
Once membership is reconciled, `exclusive` SHALL limit expansion to at most one direct item per host, and opening or closing an item SHALL leave other groups' open states intact. After a DOM move, the accordion SHALL release or reassign the moved item's managed `name` during mutation-observer reconciliation. Consumers must wait for reconciliation before opening a moved item to guarantee isolation; until then, its old `name` can cause the source group's open item to close.

#### Scenario: Switch modes
- **WHEN** an author enables `exclusive` with several items open
- **THEN** only the first open item in document order stays open, and removing `exclusive` allows multiple items to open again

#### Scenario: Change the open item
- **WHEN** a user opens a different item in an exclusive group alongside another exclusive group
- **THEN** its previously open sibling closes, the other group retains its open item and the user can collapse the new item to leave the first group empty

#### Scenario: Open a transferred item after reconciliation
- **WHEN** a consumer moves a closed item between two exclusive groups, each with an open item, waits for mutation-observer reconciliation and then sets the moved item's `open` property to `true`
- **THEN** the moved item stays open, the destination group's previously open item closes and the source group's open item stays open
