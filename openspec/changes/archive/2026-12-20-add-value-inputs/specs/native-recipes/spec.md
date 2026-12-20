# Spec Delta

## MODIFIED Requirements

### Requirement: Verified recipe documentation
The project SHALL publish a recipe for Button, Input, Separator, Fieldset, Form, Field, Meter and Progress. Each recipe SHALL include runnable markup that needs no library module or stylesheet, a browser check on the documented Canary build and a list of Base UI features it does not reproduce. The package SHALL register no tag for these components.

#### Scenario: Run recipes without the library
- **WHEN** a page contains every recipe's markup and does not import the package
- **THEN** each recipe's documented keyboard, accessible name and validation checks pass on the documented Canary build

#### Scenario: Review a parity gap
- **WHEN** a developer reads a recipe for a Base UI feature with no native equivalent
- **THEN** the recipe names the feature as unsupported or gives the author-side script that covers it

## ADDED Requirements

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
