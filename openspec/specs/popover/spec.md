# popover Specification

## Purpose

Let users reveal nearby interactive content while keeping the rest of the page available.

## Requirements

### Requirement: Non-modal popover state
`ngui-popover` SHALL support a button with `command="toggle-popover"` targeting a `popover="auto"` surface. After native toggle events settle, the button's accessible expanded state, host's read-only `open` property and `:state(open)` SHALL agree with the surface's actual visibility.

#### Scenario: Toggle from the button
- **WHEN** the user activates the button by pointer or keyboard
- **THEN** the surface toggles once, its state is exposed consistently and background controls remain operable

#### Scenario: Native state changes
- **WHEN** a consumer opens or hides the surface with the native Popover API
- **THEN** the trigger and host reflect the resulting state without requiring an additional button activation

### Requirement: Light dismissal and focus
The popover SHALL close on Escape or outside activation and preserve the user's intended focus destination.

#### Scenario: Keyboard dismissal
- **WHEN** focus has moved from the invoker into the open popover and the user presses Escape
- **THEN** the popover closes and focus returns to the available invoker

#### Scenario: Outside activation
- **WHEN** the user clicks a focusable input elsewhere on the page
- **THEN** the popover closes and the input receives focus
