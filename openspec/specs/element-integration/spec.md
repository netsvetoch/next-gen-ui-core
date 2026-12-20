# element-integration Specification

## Purpose

Let authors add headless controls to ordinary HTML, retain ownership of markup and appearance, and reproduce the browser environment required by the controls.

## Requirements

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

### Requirement: Independent lifecycle
Each host SHALL handle late insertion and replacement of its required children, limit its enhancements and cleanup to its own parts and library-added associations, and release its listeners on disconnection. Native invoker relationships (`commandfor`, `command` and `interestfor`) remain author-owned.

#### Scenario: Children arrive after connection
- **WHEN** an empty host connects and later receives the documented markup
- **THEN** the primitive becomes operable without manual initialization

#### Scenario: Reconnect and replace
- **WHEN** a host reconnects twice and a required child is replaced with an equivalent node
- **THEN** a single activation on the replacement produces one action, library listeners and library-added associations are released from the removed node, and activating a removed node cannot change the host through library behavior

#### Scenario: Replaced overlay trigger retains target ID
- **WHEN** a `ngui-dialog`, `ngui-popover` or `ngui-tooltip` trigger is replaced while its surface retains the original `id`, and the removed trigger is reinserted elsewhere with its original `commandfor` or `interestfor` attribute
- **THEN** the host releases any library-added attributes from the removed trigger and tracks only the replacement pair, while the author-owned native invoker relationship continues to operate the surface natively and the host reflects the surface's resulting native state

### Requirement: Reproducible Canary compatibility
The library SHALL work on a documented Chrome Canary build with its stated experimental flags. Each required feature MUST have a behavior check on that build. Documentation SHALL identify the build, platform, required flags or absence of flags, and the affected primitives and native recipes.

#### Scenario: Reproduce the supported environment
- **WHEN** a developer follows the documented setup and runs the browser checks
- **THEN** the report identifies the tested browser version and flags and covers every registered primitive and every native recipe

#### Scenario: Missing browser capability
- **WHEN** a required feature is unavailable or fails its behavior check
- **THEN** verification fails with the affected feature and primitive or recipe identified, without substituting another browser or a polyfill

### Requirement: Native form participation
Form-control elements (`ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch`, `ngui-slider`, `ngui-number-field`, `ngui-password-field` and `ngui-otp-field`) SHALL keep their native inputs as the controls that submit, reset, validate, take labels and respond to `fieldset[disabled]`. Hosts SHALL add no duplicate submitted values or form-associated state. Read-only and group disabling SHALL apply only through library-added associations that are released on removal.

#### Scenario: Use library controls in a native form
- **WHEN** a form containing named library form controls with author `label` elements is submitted, reset and then placed in a disabled fieldset
- **THEN** submission contains exactly the native inputs' entries, reset restores their default states with host states following, clicking each label toggles or selects its control, and the disabled fieldset disables every input

#### Scenario: Reset value inputs
- **WHEN** a form containing a two-thumb slider, a number field, a revealed password field and a complete OTP field is reset
- **THEN** each native input returns to its default value, slider outputs and positions follow, the password is hidden, and `:state(complete)` and slot mirrors follow the reset value

### Requirement: Documented component coverage
The README SHALL list each of the 39 components in Base UI's component index and state how it is covered: a registered `ngui-*` element, a native recipe, or the name of a planned change. Every listed element or recipe SHALL link to its example.

#### Scenario: Audit coverage
- **WHEN** a developer compares the README coverage table with Base UI's component index
- **THEN** every component appears exactly once, every element row matches a tag registered by `defineAll()`, and every recipe row links to a runnable example
