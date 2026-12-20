import { NguiAccordionElement } from './accordion.js'
import { NguiDialogElement } from './dialog.js'
import { NguiPopoverElement } from './popover.js'
import { NguiTabsElement } from './tabs.js'
import { NguiToggleElement } from './toggle.js'
import { NguiTooltipElement } from './tooltip.js'

/** Placeholder implementation until the checkable-input elements land. */
export class NguiCheckboxElement extends HTMLElement {}
/** Placeholder implementation until the checkbox group element lands. */
export class NguiCheckboxGroupElement extends HTMLElement {}
/** Placeholder implementation until the radio group element lands. */
export class NguiRadioGroupElement extends HTMLElement {}
/** Placeholder implementation until the switch element lands. */
export class NguiSwitchElement extends HTMLElement {}
/** Placeholder implementation until the toggle group element lands. */
export class NguiToggleGroupElement extends HTMLElement {}

export { NguiDialogElement }
export { NguiPopoverElement }
export { NguiTabsElement }
export { NguiAccordionElement }
export { NguiToggleElement }
export { NguiTooltipElement }

/** @type {ReadonlyArray<[string, CustomElementConstructor]>} */
const ELEMENT_DEFINITIONS = [
  ['ngui-dialog', NguiDialogElement],
  ['ngui-popover', NguiPopoverElement],
  ['ngui-tabs', NguiTabsElement],
  ['ngui-accordion', NguiAccordionElement],
  ['ngui-toggle', NguiToggleElement],
  ['ngui-tooltip', NguiTooltipElement],
  ['ngui-checkbox', NguiCheckboxElement],
  ['ngui-checkbox-group', NguiCheckboxGroupElement],
  ['ngui-radio-group', NguiRadioGroupElement],
  ['ngui-switch', NguiSwitchElement],
  ['ngui-toggle-group', NguiToggleGroupElement],
]

export function defineAll() {
  const registry = globalThis.customElements
  /** @type {Array<[string, CustomElementConstructor]>} */
  const pending = []

  for (const [name, ElementClass] of ELEMENT_DEFINITIONS) {
    const existing = registry.get(name)
    if (existing === undefined) {
      pending.push([name, ElementClass])
    } else if (existing !== ElementClass) {
      throw new Error(
        `Cannot register "${name}": a different custom element constructor is already defined.`
      )
    }
  }

  for (const [name, ElementClass] of pending) {
    registry.define(name, ElementClass)
  }
}
