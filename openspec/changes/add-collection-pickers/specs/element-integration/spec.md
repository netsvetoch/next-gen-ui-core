# Spec Delta

## MODIFIED Requirements

### Requirement: Explicit browser registration
The package SHALL expose `defineAll()` in a browser ES module with no runtime dependencies. Importing it SHALL leave the custom element registry unchanged. Registration SHALL be repeatable for the same definitions and report conflicting definitions by name.

#### Scenario: Load from plain HTML
- **WHEN** a page imports the built module by URL and calls `defineAll()` twice
- **THEN** `ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, `ngui-tooltip`, `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-toggle-group`, `ngui-slider`, `ngui-number-field`, `ngui-password-field`, `ngui-otp-field`, `ngui-listbox`, `ngui-combobox` and `ngui-autocomplete` each have one definition and existing matching hosts upgrade without errors

#### Scenario: Name collision
- **WHEN** an unrelated definition already owns `ngui-tabs` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-tabs` before registering any additional tags and the original definition remains intact

#### Scenario: Collision on a new tag
- **WHEN** an unrelated definition already owns `ngui-switch` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-switch` and none of the other seventeen tags becomes newly defined

#### Scenario: Collision on a value input tag
- **WHEN** an unrelated definition already owns `ngui-otp-field` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-otp-field` and none of the other seventeen tags becomes newly defined

#### Scenario: Collision on a collection picker tag
- **WHEN** an unrelated definition already owns `ngui-combobox` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-combobox` and none of the other seventeen tags becomes newly defined

### Requirement: Consumer-owned HTML and CSS
Each primitive SHALL enhance its light DOM children in place and work without a library stylesheet. The module SHALL inject no visual styles, resets or theme. Inline styles a host writes SHALL be limited to `--ngui-*` custom properties on the host itself, and text it writes SHALL be limited to `output` and mirror parts its spec designates. An optional `positioning.css` export SHALL limit its effects to positioning the library's popover, tooltip, combobox and autocomplete surfaces.

#### Scenario: Style a native child
- **WHEN** a page styles a button before upgrade and attaches a listener to it
- **THEN** the same node, listener, author styles and browser focus indication remain available after upgrade and interaction

#### Scenario: Opt into anchor positioning
- **WHEN** an author loads `positioning.css` and opens a library surface near a viewport edge with sufficient room on the opposite side
- **THEN** the surface flips to fit beside its invoker and unrelated native popovers retain their original positioning

#### Scenario: Position a picker popup
- **WHEN** an author loads `positioning.css` and a combobox or autocomplete popup opens near the bottom of the viewport
- **THEN** the popup sits below its input, matches the input's width, and flips above the input when there is not enough room below

#### Scenario: Render without author CSS
- **WHEN** a page uses every element without any author or library stylesheet
- **THEN** no element has a library-written inline style other than `--ngui-*` custom properties on hosts, every control is operable, and the only library-written text is in designated `output` and mirror parts

### Requirement: Native form participation
Every form-control element except `ngui-combobox` SHALL keep its native inputs as the controls that submit, reset, validate, take labels and respond to `fieldset[disabled]`, and its host SHALL add no submitted values or form-associated state. Read-only and group disabling SHALL apply only through library-added associations that are released on removal.

#### Scenario: Use library controls in a native form
- **WHEN** a form containing named library form controls with author `label` elements is submitted, reset and then placed in a disabled fieldset
- **THEN** submission contains exactly the native inputs' entries and the combobox hosts' entries, reset restores their default states with host states following, clicking each label toggles, selects or focuses its control, and the disabled fieldset disables every input

#### Scenario: Reset value inputs
- **WHEN** a form containing a two-thumb slider, a number field, a revealed password field and a complete OTP field is reset
- **THEN** each native input returns to its default value, slider outputs and positions follow, the password is hidden, and `:state(complete)` and slot mirrors follow the reset value

#### Scenario: Reset collection pickers
- **WHEN** a form containing a changed autocomplete, a changed multiple combobox and a recipe select is reset
- **THEN** the autocomplete input returns to its default text, the combobox returns to its authored selection with an empty input, the select returns to its default option, and the autocomplete and combobox popups are closed. The select's picker is left to the browser

## ADDED Requirements

### Requirement: Form-associated combobox host
`ngui-combobox` SHALL be the only form-associated host, because no native control can submit a selection that differs from its visible text. Its host SHALL be the only part of the element that submits a value. Labels SHALL stay on its native input, and a disabled ancestor `fieldset` SHALL disable it through the platform's form-associated callbacks.

#### Scenario: Count submitting parts
- **WHEN** a form contains every library form control, each with a `name` and a value
- **THEN** each native input inside a non-combobox element contributes its own entries, each combobox host contributes one entry per selected value, and no other host or combobox input contributes any entry
