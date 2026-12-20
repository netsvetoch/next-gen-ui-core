# slider Specification

## Purpose

Let users pick one value or an ordered range of values along a track using native range inputs, while authors draw the track, fill and value text with their own markup and CSS.

## Requirements

### Requirement: Native range thumbs
`ngui-slider` SHALL treat each direct `input type="range"` child as a thumb, in document order. Thumbs SHALL share the host's `min`, `max` and `step`; the host SHALL apply them to thumbs that lack their own. The `value` property SHALL return a number for one thumb and an array of numbers for several. Setting it SHALL clamp, order, space by `min-steps-between` and apply values without dispatching events.

#### Scenario: Read a single-thumb value
- **WHEN** a slider with one labeled thumb upgrades and a user presses ArrowRight on it
- **THEN** the thumb's value grows by one step, exactly one `input` and one `change` event bubble from the thumb, and the host's `value` returns the new number

#### Scenario: Set a range from script
- **WHEN** script sets `value` to `[80, 20]` on a two-thumb slider with `min="0"` and `max="100"`
- **THEN** the thumbs hold 20 and 80 in document order and no `input` or `change` event fires

### Requirement: Ordered thumbs
Thumbs SHALL NOT pass each other. A thumb SHALL stop at its neighbor's value plus or minus `min-steps-between` steps (default 0). The limit SHALL hold after the value is snapped to the thumb's step: the thumb stops at the last step inside it. Listeners on the thumb or host SHALL observe only clamped values. Pointer or keyboard input that leaves the value unchanged after clamping SHALL dispatch no `input` or `change` event.

#### Scenario: Push against a neighbor with the keyboard
- **WHEN** a two-thumb slider with `min-steps-between="2"` and `step="5"` holds 20 and 30, and a user presses ArrowRight on the first thumb three times
- **THEN** the first thumb stops at 20, no `input` or `change` event reaches listeners for those presses, and the second thumb stays at 30

#### Scenario: Drag past a neighbor
- **WHEN** a user drags the first thumb of a range beyond the second thumb's position
- **THEN** the first thumb stays at the allowed limit while dragging, and on release one `change` event reports the clamped value if it differs from the starting value

### Requirement: Large steps
With `large-step` set, PageUp, PageDown, Shift+ArrowUp/Right and Shift+ArrowDown/Left SHALL move a thumb by that many units, snapped to `step`, clamped to the bounds and ordering, and dispatch one `input` and one `change` event when the value changes. Without `large-step`, the browser's native paging behavior SHALL apply unchanged.

#### Scenario: Page through a slider
- **WHEN** a slider with `step="1"` and `large-step="10"` holds 45 and a user presses Shift+ArrowRight, then PageDown twice
- **THEN** the value becomes 55, then 45, then 35, and each press produces one `input` and one `change` event

### Requirement: Value text and positions
The host SHALL write each thumb's formatted value into a direct `output` child whose `for` names only that thumb's ID, and both values joined by an en dash into an `output` naming two thumbs. Formatting SHALL use `Intl.NumberFormat` with the nearest `lang` and the `formatOptions` property. If `formatOptions` is set, each thumb SHALL expose the formatted text as its value text. The host SHALL publish `--ngui-slider-start` and `--ngui-slider-end` as percentages of the range.

#### Scenario: Show a formatted price range
- **WHEN** script sets `formatOptions` to a USD currency format on a two-thumb slider holding 20 and 80, with `lang="en-US"` and an `output` naming both thumbs
- **THEN** the output reads "$20.00–$80.00", assistive technology reports "$20.00" and "$80.00" for the thumbs, and the host exposes `--ngui-slider-start: 20` and `--ngui-slider-end: 80`

#### Scenario: Single thumb fill
- **WHEN** a single-thumb slider from 0 to 200 holds 50
- **THEN** the host exposes `--ngui-slider-start: 0` and `--ngui-slider-end: 25`, so an author fill styled with those properties covers a quarter of the track

### Requirement: Slider interaction states
`:state(dragging)` SHALL match from a pointer press on a thumb until that pointer is released or cancelled. The boolean `disabled` attribute SHALL disable every thumb, match `:state(disabled)`, and restore each thumb's own disabled state when removed. A thumb in author CSS `writing-mode: vertical-lr` SHALL keep native vertical keyboard and orientation behavior.

#### Scenario: Drag a thumb
- **WHEN** a user presses a pointer on a thumb, moves it, and releases it
- **THEN** the host matches `:state(dragging)` until release, and the thumb fires `input` events during the move and one `change` event at release

#### Scenario: Use a vertical slider
- **WHEN** an author styles a thumb with `writing-mode: vertical-lr; direction: rtl` and a user presses ArrowUp on it
- **THEN** the value increases by one step and assistive technology reports a vertical slider
