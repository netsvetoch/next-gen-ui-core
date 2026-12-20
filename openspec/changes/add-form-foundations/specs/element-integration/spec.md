# Spec Delta

## MODIFIED Requirements

### Requirement: Explicit browser registration
The package SHALL expose `defineAll()` in a browser ES module with no runtime dependencies. Importing it SHALL leave the custom element registry unchanged. Registration SHALL be repeatable for the same definitions and report conflicting definitions by name.

#### Scenario: Load from plain HTML
- **WHEN** a page imports the built module by URL and calls `defineAll()` twice
- **THEN** `ngui-dialog`, `ngui-popover`, `ngui-tabs`, `ngui-accordion`, `ngui-toggle`, `ngui-tooltip`, `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch` and `ngui-toggle-group` each have one definition and existing matching hosts upgrade without errors

#### Scenario: Name collision
- **WHEN** an unrelated definition already owns `ngui-tabs` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-tabs` before registering any additional tags and the original definition remains intact

#### Scenario: Collision on a new tag
- **WHEN** an unrelated definition already owns `ngui-switch` and the page calls `defineAll()`
- **THEN** the call throws an error naming `ngui-switch` and none of the other ten tags becomes newly defined

### Requirement: Reproducible Canary compatibility
The library SHALL work on a documented Chrome Canary build with its stated experimental flags. Each required feature MUST have a behavior check on that build. Documentation SHALL identify the build, platform, required flags or absence of flags, and the affected primitives and native recipes.

#### Scenario: Reproduce the supported environment
- **WHEN** a developer follows the documented setup and runs the browser checks
- **THEN** the report identifies the tested browser version and flags and covers every registered primitive and every native recipe

#### Scenario: Missing browser capability
- **WHEN** a required feature is unavailable or fails its behavior check
- **THEN** verification fails with the affected feature and primitive or recipe identified, without substituting another browser or a polyfill

## ADDED Requirements

### Requirement: Native form participation
Form-control elements (`ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group` and `ngui-switch`) SHALL keep their native inputs as the controls that submit, reset, validate, take labels and respond to `fieldset[disabled]`. Hosts SHALL add no duplicate submitted values or form-associated state. Read-only and group disabling SHALL apply only through library-added associations that are released on removal.

#### Scenario: Use library controls in a native form
- **WHEN** a form containing named library form controls with author `label` elements is submitted, reset and then placed in a disabled fieldset
- **THEN** submission contains exactly the native inputs' entries, reset restores their default states with host states following, clicking each label toggles or selects its control, and the disabled fieldset disables every input

### Requirement: Documented component coverage
The README SHALL list each of the 39 components in Base UI's component index and state how it is covered: a registered `ngui-*` element, a native recipe, or the name of a planned change. Every listed element or recipe SHALL link to its example.

#### Scenario: Audit coverage
- **WHEN** a developer compares the README coverage table with Base UI's component index
- **THEN** every component appears exactly once, every element row matches a tag registered by `defineAll()`, and every recipe row links to a runnable example
