# Spec Delta

## Purpose

Let users reveal and hide what they typed in a native password input with a toggle button, hiding it again on form submission that fires a `submit` event, on reset and on release.

## ADDED Requirements

### Requirement: Reveal toggle
`ngui-password-field` SHALL enhance one direct `input type="password"` with an `id`. A direct `button type="button"` child whose `commandfor` names that input and whose `command` is `--toggle-reveal` SHALL switch the input between hidden and revealed. The button SHALL report its pressed state and control the input. `:state(revealed)` SHALL match while revealed.

#### Scenario: Reveal and hide
- **WHEN** a user types a password and activates the toggle with Space, then activates it again
- **THEN** the input shows plain text and the button reports pressed, then the input hides the text and the button reports not pressed, and the input's value, selection and focus target stay unchanged

#### Scenario: Keep the toggle name stable
- **WHEN** the toggle has the accessible name "Show password" and the user reveals the password
- **THEN** the toggle keeps the name "Show password" and only its pressed state changes

### Requirement: Revealed property and notification
The boolean `revealed` property SHALL read and set the visibility without dispatching events. A user toggle, form submission or form reset that changes visibility SHALL dispatch one bubbling `revealchange` event from the host after synchronization.

#### Scenario: Set from script
- **WHEN** script sets `revealed` to true
- **THEN** the input shows plain text, `:state(revealed)` matches and no `revealchange` event fires

#### Scenario: Notify on user toggle
- **WHEN** a user activates the toggle
- **THEN** exactly one `revealchange` event reaches listeners on the host, and they read the new `revealed` value

### Requirement: Form-safe visibility
A `submit` event on the owning form, as fired by a submit button, implicit submission or `form.requestSubmit()`, SHALL hide the password before submission. `form.submit()` fires no `submit` event and is not a supported submission path for automatic hiding: an author who calls it SHALL first set `revealed` to false. Resetting the form SHALL hide the password. Disconnecting the host or replacing the input SHALL leave every released input hidden. The boolean `disabled` attribute SHALL disable the input and toggle and restore their own states when removed.

#### Scenario: Submit while revealed
- **WHEN** a user reveals the password and submits the form with a submit button, implicit submission or `form.requestSubmit()`
- **THEN** the input is hidden before the submission completes, the submission contains the typed value under the input's name, and one `revealchange` event fires

#### Scenario: Submit with `form.submit()`
- **WHEN** script calls `form.submit()` while the password is revealed
- **THEN** the input stays revealed and no `revealchange` event fires

#### Scenario: Hide before `form.submit()`
- **WHEN** script sets `revealed` to false and then calls `form.submit()`
- **THEN** the input is hidden before the submission and no `revealchange` event fires

#### Scenario: Remove a revealed field
- **WHEN** script moves a revealed input out of its host
- **THEN** the moved input is hidden, and the toggle no longer reports controlling it or being pressed
