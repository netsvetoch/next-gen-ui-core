# Proposal

## Why

The library covers 6 of the 39 components in Base UI (`https://base-ui.com/llms.txt`): Accordion, Dialog, Popover, Tabs, Toggle and Tooltip. Most of the rest depend on form behavior, such as labels, validation, checked state and grouped selection. This change adds that form layer first, so the later pickers, value inputs and menus can build on a tested baseline.

## What Changes

- Add **native recipes** for the six Base UI components that map directly to HTML: Button, Input, Separator, Fieldset, Form and Field. Each recipe is a documented, runnable and tested HTML pattern, with no new element and no library code. Each recipe states where it matches Base UI and where it falls short.
- Add five autonomous elements built on native form controls: `ngui-checkbox`, `ngui-checkbox-group`, `ngui-radio-group`, `ngui-switch` and `ngui-toggle-group`. They add the behavior native controls lack: a declarative indeterminate state, read-only, parent checkboxes, group values, single or multiple pressed toggles, and custom states for CSS. Form submission, reset, labels, `fieldset[disabled]` and constraint validation stay native.
- Extend `defineAll()` to register the five new tags. The existing collision and repeat-call rules apply unchanged.
- Add a README table showing all 39 Base UI components and how each is covered: shipped element, native recipe, or the planned change that will deliver it.
- Add Canary behavior probes for the new platform features. Extend the verification report to cover every registered element and recipe.
- The existing six elements do not change. Narrowing the feature gaps between them and Base UI is out of scope.

### Planned follow-up changes (not part of this change)

The remaining 22 components are split into separate changes. Each will be proposed on its own:

1. `add-value-inputs`: Slider, Number Field, Password Field, OTP Field, Meter, Progress. Meter and Progress are candidates for native recipes.
2. `add-collection-pickers`: Listbox, Select, Combobox, Autocomplete.
3. `add-menus-and-navigation`: Menu, Context Menu, Menubar, Navigation Menu, Toolbar.
4. `add-overlays-and-feedback`: Alert Dialog, Drawer, Preview Card, Toast, Collapsible, Avatar, Scroll Area. Collapsible is a candidate for a native recipe.

## Capabilities

### New Capabilities

- `native-recipes`: Documented and verified plain-HTML patterns for Base UI components that need no element (Button, Input, Separator, Fieldset, Form, Field).
- `checkbox`: A native checkbox with a declarative indeterminate state, read-only behavior and state exposed to CSS.
- `checkbox-group`: Shared value for a set of checkboxes, including a parent checkbox that reflects and controls its children.
- `radio-group`: Shared value, group semantics, disabling and read-only behavior for native radio buttons.
- `switch`: An on/off setting built on a native checkbox exposed with the switch role.
- `toggle-group`: Single or multiple pressed state and arrow-key navigation across `ngui-toggle` children.

### Modified Capabilities

- `element-integration`: Registration covers the five new tags. Native form participation is required for form-control elements. Canary verification covers every element and recipe. The README documents which of the 39 components are covered and how.

## Impact

- **Code**: New `src/checkbox.js`, `src/checkbox-group.js`, `src/radio-group.js`, `src/switch.js` and `src/toggle-group.js`, plus a shared helper for checkable inputs. Updated `src/index.js` with new exports and the registration list. Lifecycle helpers are reused from `src/lifecycle.js`.
- **Tests and tooling**: New browser test files under `tests/browser/`, a recipe test file, new entries in `tests/browser/capability-probes.ts`, and a regenerated `reports/canary-environment.json`.
- **Docs and examples**: Storybook stories for each element and recipe, an extended `examples/index.html`, and README sections for recipes, coverage and probed capabilities.
- **API**: Additive only, with five new exported classes and tags. Pages that already define any of the new tag names will see `defineAll()` throw under the existing collision rule.
- **Dependencies**: No runtime dependencies. The browser target is still the documented Chrome Canary build.
