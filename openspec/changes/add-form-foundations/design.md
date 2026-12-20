# Design

## Context

The six existing elements live in `src/*.js`. Each is an autonomous `HTMLElement` that enhances light-DOM children in place. They share the helpers in `src/lifecycle.js`: `createLifecycleController` for listener scopes, `createAttributeTracker` for library-added attributes that are released on removal, and `syncCustomState`. `src/index.js` holds the ordered registration list that `defineAll()` validates before defining any tag. Canary verification runs in the `canary` Vitest project (`tests/browser/**/*.test.ts`). Each platform feature is checked by a probe in `tests/browser/capability-probes.ts`, which names the primitives that depend on it. See proposal.md for scope and the follow-up split.

Existing conventions this change follows:
- Script writes are silent.
- User activations emit exactly one bubbling event.
- Boolean inputs are reflected by attribute presence.
- Derived state is exposed through `:state()`.
- Hosts never rewrite or rebind author content outside their own subtree.

## Goals / Non-Goals

**Goals:**
- Native `input` elements remain the real controls, so forms, labels, validation and `fieldset[disabled]` work without extra code.
- Group values are read from live native state, so they cannot drift out of sync.
- Recipes are written and tested like code, so they stay accurate.

**Non-Goals:**
- Base UI's React-only APIs: `render`, `nativeButton`, `className` and `style` functions, controlled/uncontrolled pairs.
- `uncheckedValue`. Authors can add a hidden input instead.
- Field `dirty`, `touched` and `filled` states beyond what `:user-valid`, `:user-invalid`, `:placeholder-shown` and `:focus-within` provide.
- Field validation modes, debounce, and `Field.Validity` render functions.
- Form `onFormSubmit` value objects. Authors can use `new FormData(form)`.
- Form-associated custom elements.
- Changes to the six existing elements, including giving `ngui-toggle` any knowledge of groups.

## Decisions

### 1. Enhance native inputs instead of rendering ARIA widgets

`ngui-checkbox` and `ngui-switch` each require one direct `input type="checkbox"`. `ngui-radio-group` uses descendant `input type="radio"` elements.

Base UI renders a `span` with a hidden input, and form-associated custom elements were also considered. Both would mean re-implementing labels, reset, validity, `fieldset[disabled]` propagation and the native arrow-key behavior of radios, and both risk double submission. Native inputs give all of this for free and match the project's preference for browser-owned behavior.

The cost is that the unstyled default looks like a native checkbox. Stories show `appearance: none` styling with author indicator markup selected through host `:state()`.

### 2. A shared checkable-input helper

A small internal module (not exported) binds one checkbox input for both `ngui-checkbox` and `ngui-switch`:

- **Host states.** Recomputes host states after `input`, `change`, `click` and the owning form's `reset` event. For `reset`, sync runs in a microtask because the reset event fires before controls reset.
- **Clearing `indeterminate`.** Listens for the input's `input` event in the capture phase. Native activation clears `indeterminate` before dispatching `input` and `change`, so removing the host attribute here happens before any `change` listener runs.
- **Read-only.** A `click` listener calls `preventDefault()`. Native canceled-activation behavior then restores `checked` and `indeterminate` and suppresses `input` and `change`. This covers pointer clicks, Space and label clicks. The helper also sets `aria-readonly="true"` through the attribute tracker, which ARIA 1.2 allows on checkbox and switch.
- **Switch role.** `ngui-switch` adds `role="switch"` with the tracker's `defaultOnly` option, so an author-provided role is kept. It forces `indeterminate = false`, and while an input is bound it shadows the instance's `indeterminate` property so later writes are ignored; a direct write fires nothing that could be observed, yet reaches assistive technology. The shadow is removed on release. Calling the `HTMLInputElement.prototype` setter bypasses it and is unsupported. The experimental native `switch` attribute was considered but is not required.

Writing `input.checked` directly bypasses the host and cannot be observed. The documented write path is the host's `checked` property. Host states also resync on the next native event. Changes to the input's `checked` attribute are observed, and reconciliation reads the live property, so an already-edited input keeps its state.

### 3. Groups read their value from members on every access

`ngui-checkbox-group` and `ngui-toggle-group` compute `value` from members each time it is read, with no cached state. Membership for descendant groups is "nearest group of my kind is this host" (`closest(tag) === this`), so nested groups stay isolated. A subtree `MutationObserver` limited to `childList` and the relevant attributes (`parent`, `value`, `disabled`, `readonly`, `type`, `name`) reconciles disabled propagation, parent state and owned names. The checkbox group's observer also watches each enclosing `fieldset` for `disabled` and child changes (a new first `legend` changes what is disabled).

Group reactions to user changes run in a **capture-phase** `change` listener on the host:

- **Checkbox group, parent toggled.** Every writable member (enabled and not read-only) is unchecked if all of them are checked, and checked otherwise. A parent click is a user change, so it must not get around a member's read-only protection. The target comes from the members, not from the parent's native toggle, because the click can arrive before an observer has recalculated a stale parent.
- **Checkbox group, member toggled.** The parent's `checked` and `indeterminate` state is recomputed from writable members.
- **Toggle group, single mode.** Other items are unpressed through their silent `pressed` setter. When a script presses an item directly, the mutation observer identifies the most recent `pressed` addition and keeps that item; markup upgrades and removing `multiple` keep the first pressed item in document order.

Because capture runs before target and bubble listeners, listeners on the group or the item read settled state. Only author capture listeners on outer ancestors run before the reconciliation. This is documented.

### 4. Radio group semantics through `ElementInternals`

- **Role and read-only state.** `ngui-radio-group` sets `internals.role = 'radiogroup'` and `internals.ariaReadOnly`, so it adds no attributes to its own host and author `aria-label` or `aria-labelledby` keep working.
- **Owned names.** If no member has a `name`, the host assigns one unique per-instance name through the attribute tracker and releases it when a member leaves, following the same owned-name approach as the accordion's exclusive mode. If members have mixed names, the browser's grouping wins. This is documented.
- **Read-only.** A canceled `click` restores the previous selection. Arrow keys would normally check radios, so in read-only mode the host handles `keydown` for arrow keys: it calls `preventDefault()` and focuses the next or previous enabled member in DOM order, wrapping at the ends. Focus moves but selection does not.
- **Setting `value`.** Sets `checked` on the matching radio, and native grouping unchecks the others. `null` or an unknown value unchecks the current member.

### 5. Toggle group navigation through `focusgroup`

The host gets a library-managed `focusgroup` attribute built from its inputs: a behavior token, the axis (`inline` for horizontal, `block` for vertical), and `wrap` unless `noloop` is present. This is the same delegation `ngui-tabs` uses with `tablist nomemory wrap`, rather than a roving-tabindex script.

`focusgroup` covers the whole subtree, so the host sets `focusgroup="none"` on each direct child that is not an item. An authored `focusgroup` on such a child is left in place, nested toggle groups manage their own, and the added value is removed when the child becomes an item or leaves. Opted-out focusable children split the group into separate Tab stops.

The host sets `internals.role = 'group'` unless the author sets `role`. The Canary probe confirms which behavior token keeps the accessibility role as `group`. If every token forces another role, the host writes `role="group"` explicitly.

Disabled `ngui-toggle` buttons are skipped natively. Group `disabled` sets each child host's `disabled` attribute through the tracker with authored values restored, so `ngui-toggle` keeps working unchanged.

### 6. Recipes are fixtures, stories and tests

- **Storage.** Recipe markup lives in Storybook stories under `src/stories/recipes/` and in an `examples/recipes.html` page that does not import the package.
- **Tests.** `tests/browser/recipes.test.ts` mounts the same markup in Canary and checks names, roles, keyboard behavior and validity through CDP AXTree, like the existing tests.
- **Field error exposure.** First, check whether Canary marks a `:user-invalid` control as invalid in the accessibility tree and honors `aria-errormessage` without author `aria-invalid`. If it does, the recipe needs no script. If not, the recipe ships a short author snippet that toggles `aria-invalid` and the error reference on `invalid`, `input` and `blur`. The spec accepts either outcome. The task records which one applies.
- **Parity gaps.** Each recipe lists the Base UI features it does not reproduce (see Non-Goals).

### 7. Registration, coverage and probes

- **Registration.** `ELEMENT_DEFINITIONS` gains five entries after the existing six. The validate-everything-before-defining loop already gives the all-or-nothing collision behavior.
- **README.** A coverage table lists all 39 Base UI components, each as `element`, `recipe` or `planned: <change-name>`. A test parses the table and compares element rows with the registration list.
- **New probes** (each naming its dependent primitives or recipes):
  - `canceled-activation`: a prevented click restores checkbox `checked` and `indeterminate` and radio selection, without `input` or `change`.
  - `internals-aria`: `ElementInternals.role` and `ariaReadOnly` reach the accessibility tree.
  - `focus-group-axis`: `inline` and `block` axes, wrapping, `wrap` removal, skipping disabled items, and the effect of the behavior token on role.
  - `user-validity`: `:user-invalid` and `:user-valid` appear only after interaction or submission.
- **Existing probe.** The `custom-states` probe's primitive list is extended.

## Risks / Trade-offs

- [Direct `input.checked` writes leave host `:state()` stale until the next native event] → Document the host property as the write path. Cover this with a test, and resync on `reset`, `click`, `input` and `change`.
- [Capture-phase reconciliation runs after author capture listeners on outer ancestors] → Document it. Test that bubble listeners on the group and on the item see settled values.
- [`focusgroup` token semantics may differ in the target build, for example by forcing a role] → Probe first. If needed, fall back to an explicit `role="group"` before claiming support.
- [Read-only radios need a scripted arrow handler that bypasses native selection] → Limit it to read-only mode. Test focus movement, wrapping, disabled members and no `change` events.
- [Default checkbox value `on` makes members indistinguishable in a group] → Document that members need distinct `value` attributes. Test that duplicate values are still returned in document order.
- [Mixed author names in a radio group split native grouping] → Assign names only when none exist. Document the rule.

## Migration Plan

The change is additive. Existing pages keep working, and `defineAll()` now defines five more tags. Pages that already use any of those tag names get the existing collision error naming the tag. To roll back, restore the previous package version and reload. Registered elements cannot be undefined in place, and native inputs stay usable without the library.

## Open Questions

- **Resolved: `focusgroup` behavior token for the toggle group.** The `focus-group-axis` probe passes on the documented Canary build (162.0.8227.0) with `focusgroup="toolbar inline wrap"`: `toolbar` enables arrow navigation along the `inline` and `block` axes, wrapping and its removal, and skipping disabled items. It maps the host to the `toolbar` role by default, and `ElementInternals.role = 'group'` overrides that role so the accessibility tree exposes `group`. Without a behavior token (`focusgroup="inline wrap"` or bare `focusgroup`) arrow keys do not move focus, and `group` is not a behavior token. Use `toolbar` as the behavior token and set `ElementInternals.role = 'group'`; an explicit `role="group"` fallback is not needed.
- **Resolved: Field recipe error exposure needs author script.** The `user-validity` probe passes on the documented Canary build: `:user-valid` and `:user-invalid` stay quiet until an edited control loses focus or the form is submitted; focus and blur without an edit does not count. AXTree checks show Canary does not expose native `:invalid` or `:user-invalid` as an invalid state in the accessibility tree (`invalid` stays false after blur and submit), and `aria-errormessage` is only exposed when `aria-invalid="true"` is authored. A hidden error referenced by `aria-describedby` also remains in the accessible description. The recipe therefore ships the short author script that toggles `aria-invalid` and the error reference on `invalid`, `input` and `blur`.
