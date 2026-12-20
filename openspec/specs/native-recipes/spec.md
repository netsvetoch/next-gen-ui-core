# native-recipes Specification

## Purpose

Cover Base UI components that need no custom element with documented, runnable and verified plain-HTML patterns, and state how each one differs from its Base UI counterpart.

## Requirements

### Requirement: Verified recipe documentation
The project SHALL publish a recipe for Button, Input, Separator, Fieldset, Form, Field, Meter and Progress. Each recipe SHALL include runnable markup that needs no library module or stylesheet, a browser check on the documented Canary build and a list of Base UI features it does not reproduce. The package SHALL register no tag for these components.

#### Scenario: Run recipes without the library
- **WHEN** a page contains every recipe's markup and does not import the package
- **THEN** each recipe's documented keyboard, accessible name and validation checks pass on the documented Canary build

#### Scenario: Review a parity gap
- **WHEN** a developer reads a recipe for a Base UI feature with no native equivalent
- **THEN** the recipe names the feature as unsupported or gives the author-side script that covers it

### Requirement: Button recipe
The Button recipe SHALL use a native `button` with an explicit `type`. It SHALL document a disabled state that stays focusable, using `aria-disabled="true"` with an author guard against activation, and SHALL direct link-styled actions to a styled `a` element.

#### Scenario: Prevent accidental submission
- **WHEN** a user activates a recipe button with `type="button"` inside a form using Enter or Space
- **THEN** the button's action runs and the form does not submit

#### Scenario: Keep a loading button focusable
- **WHEN** a focused recipe button changes to `aria-disabled="true"` while loading
- **THEN** focus stays on the button, assistive technology reports it as unavailable and the guarded handler ignores further activation

### Requirement: Input and Field recipe
The Field recipe SHALL associate a native control with a `label`, a description and an error message. Visible valid and invalid styling SHALL use `:user-valid` and `:user-invalid`. The error text SHALL reach assistive technology only while it is visible, using native invalid state where Canary exposes it, or else the smallest author script the recipe documents. The Input recipe SHALL be a native `input` within that pattern.

#### Scenario: Show an error after interaction
- **WHEN** a user edits a required recipe input, leaves it empty and moves focus away, or submits its form while it is empty
- **THEN** the control matches `:user-invalid`, the author-written error becomes visible, and assistive technology reports the control as invalid with the description and error text

#### Scenario: Stay quiet after an untouched blur
- **WHEN** a user focuses an empty required recipe input and moves focus away without editing it
- **THEN** the control matches `:invalid` but not `:user-invalid`, the error stays hidden and the error text is not part of the control's accessible description

#### Scenario: Stay quiet before interaction
- **WHEN** a page loads with an empty required recipe input
- **THEN** the control does not match `:user-invalid`, the error stays hidden and the error text is not part of the control's accessible description

### Requirement: Fieldset and Form recipe
The Fieldset recipe SHALL group controls with native `fieldset` and `legend`, using `fieldset[disabled]` to disable the group. The Form recipe SHALL use native constraint validation and document how to show server-returned errors with `setCustomValidity()` and `reportValidity()`.

#### Scenario: Disable a group of library controls
- **WHEN** an author disables a recipe fieldset that contains native inputs and library form-control elements
- **THEN** every contained control, including the native inputs inside library elements, matches `:disabled` and is unavailable to pointer, keyboard and assistive technology

#### Scenario: Display a server error
- **WHEN** script applies a server-returned message to a named control with `setCustomValidity()` and calls `reportValidity()`
- **THEN** the message becomes visible and the control is exposed as invalid with it, the form does not submit while the message is set, and clearing the message lets the next submission proceed

#### Scenario: Keep a reported server error visible before user validity applies
- **WHEN** `reportValidity()` reports a server error on a control the user has not edited and then left, whose form has not had a submission attempt, and focus then moves away
- **THEN** the control does not match `:user-invalid`, and the message stays visible, referenced by the control and exposed as invalid until it is cleared

#### Scenario: Match user validity with a server error
- **WHEN** a server error is set and, since the last form reset, the user has attempted to submit the form or has edited the value and then left the control
- **THEN** the control matches `:user-invalid`; calling `setCustomValidity()` and `reportValidity()` without either of these does not make it match

#### Scenario: Resynchronize after reset
- **WHEN** a form showing a recipe error is reset
- **THEN** an error for a native constraint is hidden and removed from the accessible description, and a reported server error that has not been cleared stays exposed

### Requirement: Separator recipe
The Separator recipe SHALL use `hr` for horizontal separators and an element with `role="separator"` and `aria-orientation="vertical"` for vertical separators. Neither SHALL be focusable.

#### Scenario: Inspect separator semantics
- **WHEN** the accessibility tree is inspected for both recipe separators
- **THEN** each exposes the separator role with the correct orientation and neither is a sequential focus stop

### Requirement: Meter recipe
The Meter recipe SHALL use a native `meter` with `min`, `max` and `value`, and with `low`, `high` and `optimum` where ranges matter. It SHALL be named through a `label` or `aria-labelledby` and show author-written value text. The recipe SHALL list Intl value formatting as a parity gap, and SHALL show the author's script for keeping a value text in sync.

#### Scenario: Inspect a labeled meter
- **WHEN** the accessibility tree is inspected for a recipe meter labeled "Storage used" with `value="0.6"`
- **THEN** it exposes the meter role, the name "Storage used" and the current value within its range, and it is not a sequential focus stop

#### Scenario: Style meter ranges
- **WHEN** an author changes the recipe meter's value from inside its optimum range to beyond `high`
- **THEN** the meter's rendering changes from the optimum to the suboptimum range state without any script beyond setting `value`

### Requirement: Progress recipe
The Progress recipe SHALL use a native `progress`, named through a `label` or `aria-labelledby`, with author-written status text. Omitting `value` SHALL represent an indeterminate task, styled through `:indeterminate`. The recipe SHALL show the area being updated marked `aria-busy="true"` while the task runs, and SHALL list Intl formatting and a completion state as parity gaps.

#### Scenario: Move from indeterminate to determinate
- **WHEN** script sets `value="30"` on a recipe progress element that had no `value`
- **THEN** it stops matching `:indeterminate`, and assistive technology reports a progress bar with the recipe's name and 30 percent

#### Scenario: Finish a task
- **WHEN** the author script sets the value to `max` and removes `aria-busy` from the updated area
- **THEN** the progress bar reports 100 percent and the updated area is no longer reported as busy
