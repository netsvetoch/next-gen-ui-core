# Spec Delta

## MODIFIED Requirements

### Requirement: Explicit browser registration
The package SHALL expose `defineAll()` in a browser ES module with no runtime dependencies. Importing it SHALL leave the custom element registry unchanged. Registration SHALL be repeatable for the same definitions and report conflicting definitions by name.

#### Scenario: Load from plain HTML
- **WHEN** a page imports the built module by URL and calls `defineAll()` twice
- **THEN** `ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, `ngui-tooltip`, `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-toggle-group`, `ngui-slider`, `ngui-number-field`, `ngui-password-field` and `ngui-otp-field` each have one definition and existing matching hosts upgrade without errors

#### Scenario: Name collision
- **WHEN** an unrelated definition already owns `ngui-tabs` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-tabs` before registering any additional tags and the original definition remains intact

#### Scenario: Collision on a new tag
- **WHEN** an unrelated definition already owns `ngui-switch` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-switch` and none of the other fourteen tags becomes newly defined

#### Scenario: Collision on a value input tag
- **WHEN** an unrelated definition already owns `ngui-otp-field` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-otp-field` and none of the other fourteen tags becomes newly defined

### Requirement: Consumer-owned HTML and CSS
Each primitive SHALL enhance its light DOM children in place and work without a library stylesheet. The module SHALL inject no visual styles, resets or theme. Inline styles a host writes SHALL be limited to `--ngui-*` custom properties on the host itself, and text it writes SHALL be limited to `output` and mirror parts its spec designates. An optional `positioning.css` export SHALL limit its effects to positioning the library's popover and tooltip surfaces.

#### Scenario: Style a native child
- **WHEN** a page styles a button before upgrade and attaches a listener to it
- **THEN** the same node, listener, author styles and browser focus indication remain available after upgrade and interaction

#### Scenario: Opt into anchor positioning
- **WHEN** an author loads `positioning.css` and opens a library surface near a viewport edge with sufficient room on the opposite side
- **THEN** the surface flips to fit beside its invoker and unrelated native popovers retain their original positioning

#### Scenario: Render without author CSS
- **WHEN** a page uses every element without any author or library stylesheet
- **THEN** no element has a library-written inline style other than `--ngui-*` custom properties on hosts, every control is operable, and the only library-written text is in designated `output` and mirror parts

### Requirement: Native form participation
Form-control elements (`ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-slider`, `ngui-number-field`, `ngui-password-field` and `ngui-otp-field`) SHALL keep their native inputs as the controls that submit, reset, validate, take labels and respond to `fieldset[disabled]`. Hosts SHALL add no duplicate submitted values or form-associated state. Read-only and group disabling SHALL apply only through library-added associations that are released on removal.

#### Scenario: Use library controls in a native form
- **WHEN** a form containing named library form controls with author `label` elements is submitted, reset and then placed in a disabled fieldset
- **THEN** submission contains exactly the native inputs' entries, reset restores their default states with host states following, clicking each label toggles or selects its control, and the disabled fieldset disables every input

#### Scenario: Reset value inputs
- **WHEN** a form containing a two-thumb slider, a number field, a revealed password field and a complete OTP field is reset
- **THEN** each native input returns to its default value, slider outputs and positions follow, the password is hidden, and `:state(complete)` and slot mirrors follow the reset value
