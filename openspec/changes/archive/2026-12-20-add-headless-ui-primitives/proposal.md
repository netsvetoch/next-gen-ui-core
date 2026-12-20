# Proposal

## Why

The package currently exports a greeting. Developers need accessible UI behavior they can use in ordinary HTML and style with their own CSS. Chrome Canary lets the library delegate more of that behavior to the browser, including focus navigation, overlay dismissal and positioning.

## What Changes

- **BREAKING**: Replace the starter `fn()` export with a browser ES module offering explicit registration of Dialog, Popover, Tabs, Accordion, Toggle and Tooltip.
- Ship autonomous custom elements written in plain JavaScript. Enhance consumer-authored HTML in the light DOM, expose state to CSS, and ship an optional stylesheet for anchor positioning. Leave themes, resets, icons and animation to consumers.
- Use modern native features including invoker commands, interest invokers, focus groups, named disclosures and custom states. Target Chrome Canary, allowing documented experimental flags. Require demonstrated browser behavior for each dependency.
- Provide runnable HTML examples, interaction tests, accessibility checks and a reproducible Canary setup. Keep build and test dependencies out of the runtime.

## Capabilities

### New Capabilities

- `element-integration`: Module registration, HTML composition, styling, lifecycle and browser requirements.
- `dialog`: Named modal dialogs with native focus management and cancelable dismissal.
- `popover`: Non-modal surfaces with declarative toggling and light dismissal.
- `tabs`: A single selected panel with keyboard navigation and search reveal.
- `accordion`: Independent or exclusive groups of native disclosures.
- `toggle`: A two-state pressed button with a scriptable state and user notifications.
- `tooltip`: Supplemental descriptions on hover and keyboard focus without moving focus.

### Modified Capabilities

None. This is the first set of project specifications.

## Impact

Implementation affects the package entry, exports and build configuration, the starter test, Storybook examples, browser test configuration and README. Existing callers of `fn()` lose that sample API. Consumers need a compatible Canary build and the documented flags, with no runtime packages or transpilation required. Stable and cross-browser support, polyfills, framework adapters and a visual design system are outside this change.
