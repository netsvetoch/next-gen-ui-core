import { NguiAccordionElement } from './accordion.js'
import { NguiDialogElement } from './dialog.js'
import { NguiPopoverElement } from './popover.js'
import { NguiTabsElement } from './tabs.js'
import { NguiToggleElement } from './toggle.js'
import { NguiTooltipElement } from './tooltip.js'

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
