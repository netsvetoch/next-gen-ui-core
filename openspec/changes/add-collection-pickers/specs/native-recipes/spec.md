# Spec Delta

## MODIFIED Requirements

### Requirement: Verified recipe documentation
The project SHALL publish a recipe for Button, Input, Separator, Fieldset, Form, Field, Meter, Progress and Select. Each recipe SHALL include runnable markup that needs no library module or stylesheet, a browser check on the documented Canary build and a list of Base UI features it does not reproduce. The package SHALL register no tag for these components.

#### Scenario: Run recipes without the library
- **WHEN** a page contains every recipe's markup and does not import the package
- **THEN** each recipe's documented keyboard, accessible name and validation checks pass on the documented Canary build

#### Scenario: Review a parity gap
- **WHEN** a developer reads a recipe for a Base UI feature with no native equivalent
- **THEN** the recipe names the feature as unsupported or gives the author-side script that covers it

## ADDED Requirements

### Requirement: Select recipe markup
The Select recipe SHALL use a native `select`, named through a `label`, with `appearance: base-select` on the select and its `::picker(select)`. Its first child SHALL be a `button` containing `selectedcontent`. It SHALL show options with rich content, `optgroup`, `hr`, `option::checkmark`, `::picker-icon`, open-state styling through `:open`, and popup placement with anchor-positioning CSS on `::picker(select)`.

#### Scenario: Mirror rich content
- **WHEN** a user selects an option containing an icon and a text label
- **THEN** the button's `selectedcontent` shows a copy of that option's icon and label, and assistive technology reports a collapsed combobox named "Fruit" whose value is the option's text

#### Scenario: Choose with the keyboard
- **WHEN** a user focuses a recipe select labeled "Fruit", presses Enter, presses ArrowDown and then Enter
- **THEN** the picker opens with focus on the selected option, focus moves to the next option, and Enter selects it, closes the picker and returns focus to the select, which fires one `input` and one `change` event

### Requirement: Select recipe forms
A placeholder SHALL be an `option` with an empty `value`, combined with `required` for validation. Submission and reset SHALL stay native, so a reset from script SHALL NOT be expected to close an open picker. The recipe SHALL say so.

#### Scenario: Require a choice
- **WHEN** a form with a required recipe select still on its empty-value placeholder is submitted
- **THEN** submission is blocked, the select reports a missing value, and selecting a real option lets the next submission include it

#### Scenario: Reset a select
- **WHEN** a user changes a recipe select and its form is reset
- **THEN** the select returns to its default option and `selectedcontent` shows that option's content

#### Scenario: Reset from script while the picker is open
- **WHEN** a script resets the form of a recipe select whose picker is open on a chosen option
- **THEN** the select returns to its default option, the picker stays open with focus on the chosen option, and pressing Enter selects that option again

### Requirement: Select recipe parity gaps
The recipe SHALL list these as parity gaps:
- multiple selection in a dropdown, with Combobox or Checkbox Group as alternatives;
- a filterable select, with Combobox as the alternative;
- item alignment with the trigger;
- scroll arrows;
- a backdrop.

#### Scenario: Look for multiple selection
- **WHEN** a developer reads the Select recipe for multiple selection in a dropdown
- **THEN** the recipe states that it is unsupported and points to `ngui-combobox` with `multiple` and to the Checkbox Group element
