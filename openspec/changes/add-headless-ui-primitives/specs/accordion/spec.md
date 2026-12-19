# Spec Delta

## Purpose

Let authors group native disclosures for independent expansion or allow only one open item per group.

## ADDED Requirements

### Requirement: Native disclosure interaction
`ngui-accordion` SHALL enhance direct `details` children with named `summary` controls, preserving initial `open` values in default mode. Its `:state(open)` SHALL match when any direct item is open after disclosure events settle.

#### Scenario: Compare two items
- **WHEN** one item starts open and a user activates another summary by click, Enter or Space
- **THEN** both items remain open, their summaries expose expanded state and both summaries remain in normal keyboard order

#### Scenario: Close the final item
- **WHEN** a consumer clears the last open item's `open` property
- **THEN** its content collapses, the summary exposes collapsed state and the host ceases matching `:state(open)`

### Requirement: Exclusive groups
The boolean `exclusive` attribute SHALL limit expansion to at most one direct item per host. Changing one group's disclosures SHALL leave other groups' open states intact.

#### Scenario: Switch modes
- **WHEN** an author enables `exclusive` with several items open
- **THEN** only the first open item in document order stays open, and removing `exclusive` allows multiple items to open again

#### Scenario: Change the open item
- **WHEN** a user opens a different item in an exclusive group alongside another exclusive group
- **THEN** its previously open sibling closes, the other group retains its open item and the user can collapse the new item to leave the first group empty
