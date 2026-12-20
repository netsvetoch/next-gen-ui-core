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
The hint SHALL open on hover or keyboard focus without moving focus. It SHALL remain hoverable and close on loss of interest or Escape using native top-layer dismissal. The host's read-only `open` property and `:state(open)` SHALL follow actual visibility after native events settle.

For a standalone tooltip, Escape leaves focus on the trigger. As an intentional exception when nested inside an open `popover="auto"`, `ngui-tooltip` does not intercept Escape; it preserves native browser dismissal, which in Chrome Canary `162.0.8227.0` closes both the hint and the containing auto popover and restores focus to the popover's invoker.

#### Scenario: Hover over the hint
- **WHEN** a pointer hovers over the trigger and moves onto the displayed hint
- **THEN** the hint stays visible and the host reports open until the pointer leaves both elements with no remaining keyboard interest

#### Scenario: Dismiss from the keyboard
- **WHEN** a user tabs to a standalone tooltip trigger, waits for the hint to appear and presses Escape
- **THEN** the hint closes, the host reports closed and focus remains on the trigger

#### Scenario: Use within a popover
- **WHEN** a user focuses a tooltip trigger inside an open auto popover
- **THEN** the hint opens without dismissing the containing popover

#### Scenario: Dismiss nested tooltip with Escape
- **WHEN** a tooltip hint is open inside an open auto popover with focus on the nested tooltip trigger and the user presses Escape once
- **THEN** native dismissal is not intercepted, both the hint and the containing auto popover close (hint first, then parent popover), both hosts report closed, the popover invoker exposes `aria-expanded="false"`, and focus returns to the popover's invoker
