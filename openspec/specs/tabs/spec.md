# tabs Specification

## Purpose

Let users navigate a labeled set of related panels with a single keyboard stop and reveal content through browser search.

## Requirements

### Requirement: Single accessible selection
`ngui-tabs` SHALL expose a named horizontal tablist, button tabs and panels labeled by their tabs. When enabled pairs exist, exactly one enabled tab SHALL have `aria-selected="true"` and only its panel's content SHALL be visible. The read-only `selectedId` SHALL return the selected tab's ID or `null` for no selection.

#### Scenario: Initialize selection
- **WHEN** the element upgrades with multiple enabled pairs
- **THEN** the first enabled tab marked selected wins, defaulting to the first enabled tab if none is marked, and the visible panel matches it

#### Scenario: Selection becomes unavailable
- **WHEN** the selected tab is disabled or its pair is removed
- **THEN** selection moves to the first remaining enabled pair, or clears and conceals all panel content if none remains

### Requirement: Automatic activation
Tab entry SHALL focus the selected tab. Focusing or clicking an enabled tab SHALL select its panel. Horizontal arrow navigation SHALL skip disabled tabs and wrap at the ends.

#### Scenario: Navigate a horizontal list
- **WHEN** a user presses ArrowRight on the last enabled tab in a left-to-right list
- **THEN** the first enabled tab receives focus and selection, and ArrowLeft returns both to the last enabled tab

#### Scenario: Leave and re-enter
- **WHEN** a user clicks a different tab and presses Tab
- **THEN** focus proceeds into the active panel or its first focusable control, bypassing the other tabs, and Shift+Tab from there returns to the selected tab

### Requirement: Search reveal
Inactive enabled panels SHALL remain searchable. A browser search that reveals a panel SHALL update selection and keyboard entry to match.

#### Scenario: Find text in an inactive panel
- **WHEN** Find in Page reveals a match in an inactive enabled panel
- **THEN** the associated tab becomes selected, the previous panel's contents are concealed and the next entry into the tablist targets the new selection
