# dialog Specification

## Purpose

Let users complete a modal interaction and return to the invoking control without losing their keyboard position.

## Requirements

### Requirement: Modal activation
`ngui-dialog` SHALL support a labeled native `dialog` and a button targeting it with `command="show-modal"`. The host's read-only `open` property and `:state(open)` SHALL reflect the dialog's open state after native events settle.

#### Scenario: Open by keyboard
- **WHEN** a user presses Enter on the opener of a closed dialog with a labeled title and an autofocus input
- **THEN** the named dialog opens modally, focus reaches the input, the background is inert, and the host reports open

#### Scenario: Open from script
- **WHEN** a consumer calls `showModal()` on the native dialog
- **THEN** the host reports open and its open state selector matches

### Requirement: Modal dismissal
The dialog SHALL support a `close` command and native Escape cancellation. On dismissal it SHALL restore focus to the previously focused opener when it remains connected and focusable.

#### Scenario: Close successfully
- **WHEN** a user activates the close button or presses Escape without cancellation
- **THEN** the dialog closes, the host stops reporting open, background controls become operable and focus returns to the opener

#### Scenario: Reject dismissal
- **WHEN** a consumer prevents the native `cancel` event on Escape
- **THEN** the dialog remains modal with focus inside and the host continues to report open
