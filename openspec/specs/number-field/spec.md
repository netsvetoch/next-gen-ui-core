# number-field Specification

## Purpose

Let users enter and adjust a number with the keyboard, stepper buttons or pointer scrubbing, on a native number input that keeps native validation and form submission.

## Requirements

### Requirement: Command-driven stepper buttons
`ngui-number-field` SHALL enhance one direct `input type="number"` with an `id`. A direct `button type="button"` child whose `commandfor` names that input and whose `command` is `--step-up` or `--step-down` SHALL change the value by one `step` within `min` and `max`. Each change SHALL fire one `input` and one `change` event from the input, as the native stepper does.

#### Scenario: Step with buttons
- **WHEN** a field with `min="0"`, `max="10"` and `step="2"` holds 8 and a user activates the `--step-up` button twice with Enter
- **THEN** the value becomes 10 and stays there, the first activation fires one `input` and one `change` event, and the second fires none

#### Scenario: Start from empty
- **WHEN** the input is empty and a user activates the `--step-up` button
- **THEN** the value becomes the result of the input's native `stepUp()` from an empty value, and focus stays on the button

### Requirement: Stepper availability
While the input is disabled, its stepper buttons SHALL be disabled, and their own disabled state SHALL be restored afterwards. While it is read-only, or its value is at the bound a button moves toward, that button SHALL be reported as unavailable while staying focusable, and its commands SHALL be ignored.

#### Scenario: Reach the maximum
- **WHEN** a user steps a field up to its `max` with the keyboard focus on the `--step-up` button
- **THEN** focus stays on the button, assistive technology reports it as unavailable, further activations change nothing, and the `--step-down` button stays available

#### Scenario: Read-only field
- **WHEN** the input has `readonly` and a user activates either stepper button or presses ArrowUp in the input
- **THEN** the value does not change and no `input` or `change` event fires

### Requirement: Press-and-hold and large steps
Holding a primary pointer on an available stepper button SHALL step once on press and then repeat after a delay until release or bound. Each step fires one `input` event and the release fires one `change` event, with no extra step from the release click. With `large-step` set, Shift+ArrowUp and Shift+ArrowDown in the input SHALL step by that amount.

#### Scenario: Hold the increment button
- **WHEN** a user holds the pointer on the `--step-up` button of a field holding 0 until three repeats occur, then releases
- **THEN** the value is 4 (one press step plus three repeats), four `input` events fired, and exactly one `change` event fired after release

#### Scenario: Shift-step from the keyboard
- **WHEN** a field with `step="1"` and `large-step="10"` holds 5 and a user presses Shift+ArrowUp in the input
- **THEN** the value becomes 15 with one `input` and one `change` event

### Requirement: Scrubbing
With the boolean `wheel-scrub` attribute, each wheel notch over the focused input SHALL step the value once without scrolling the page. A direct child with the `data-scrub-area` attribute SHALL step the value by one step for every `scrub-distance` CSS pixels (default 2) of horizontal pointer movement while pressed, matching `:state(scrubbing)` until release, with one `change` event at release.

#### Scenario: Scrub with the wheel
- **WHEN** a user focuses a field with `wheel-scrub`, hovers it and scrolls the wheel up two notches
- **THEN** the value grows by two steps and the page does not scroll

#### Scenario: Drag a scrub area
- **WHEN** a user presses on the scrub area and moves the pointer 10 CSS pixels to the right, then releases
- **THEN** the value grows by five steps, the host matches `:state(scrubbing)` until release, and one `change` event fires after release
