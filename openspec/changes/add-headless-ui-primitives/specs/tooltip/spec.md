# Spec Delta

## Purpose

Provide a short, non-interactive description for a named button or link on pointer hover and keyboard focus.

## ADDED Requirements

### Requirement: Supplemental description
`ngui-tooltip` SHALL associate a named `button` or `a[href]` with a text-only `popover="hint"` via `interestfor`. The hint SHALL expose the tooltip role and contribute its description once, preserving the trigger's existing name, description references and activation behavior.

#### Scenario: Inspect before opening
- **WHEN** a trigger already has an accessible name and a description referencing other help text
- **THEN** the accessible name is unchanged and both the help text and supplemental hint are available as descriptions without duplicate references

#### Scenario: Follow a link
- **WHEN** the user activates a link while its tooltip is visible
- **THEN** the link performs its normal navigation and the tooltip introduces no additional tab stop

### Requirement: Interest and dismissal
The hint SHALL open on hover or keyboard focus without moving focus. It SHALL remain hoverable and close on loss of interest or Escape. The host's read-only `open` property and `:state(open)` SHALL follow actual visibility after native events settle.

#### Scenario: Hover over the hint
- **WHEN** a pointer hovers over the trigger and moves onto the displayed hint
- **THEN** the hint stays visible and the host reports open until the pointer leaves both elements with no remaining keyboard interest

#### Scenario: Dismiss from the keyboard
- **WHEN** a user tabs to the trigger, waits for the hint to appear and presses Escape
- **THEN** the hint closes, the host reports closed and focus remains on the trigger

#### Scenario: Use within a popover
- **WHEN** a user focuses a tooltip trigger inside an open auto popover
- **THEN** the hint opens without dismissing the containing popover
