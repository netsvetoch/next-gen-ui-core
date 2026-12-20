import { NguiAccordionElement } from './accordion.js'
import { NguiAutocompleteElement } from './autocomplete.js'
import { NguiCheckboxElement } from './checkbox.js'
import { NguiCheckboxGroupElement } from './checkbox-group.js'
import { NguiComboboxElement } from './combobox.js'
import { NguiDialogElement } from './dialog.js'
import { NguiListboxElement } from './listbox.js'
import { NguiNumberFieldElement } from './number-field.js'
import { NguiOtpFieldElement } from './otp-field.js'
import { NguiPasswordFieldElement } from './password-field.js'
import { NguiPopoverElement } from './popover.js'
import { NguiRadioGroupElement } from './radio-group.js'
import { NguiSliderElement } from './slider.js'
import { NguiSwitchElement } from './switch.js'
import { NguiTabsElement } from './tabs.js'
import { NguiToggleElement } from './toggle.js'
import { NguiToggleGroupElement } from './toggle-group.js'
import { NguiTooltipElement } from './tooltip.js'

export { NguiCheckboxElement }
export { NguiCheckboxGroupElement }
export { NguiRadioGroupElement }
export { NguiSwitchElement }
export { NguiDialogElement }
export { NguiPopoverElement }
export { NguiTabsElement }
export { NguiAccordionElement }
export { NguiToggleElement }
export { NguiToggleGroupElement }
export { NguiTooltipElement }
export { NguiSliderElement }
export { NguiNumberFieldElement }
export { NguiPasswordFieldElement }
export { NguiOtpFieldElement }
export { NguiListboxElement }
export { NguiComboboxElement }
export { NguiAutocompleteElement }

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
  ['ngui-slider', NguiSliderElement],
  ['ngui-number-field', NguiNumberFieldElement],
  ['ngui-password-field', NguiPasswordFieldElement],
  ['ngui-otp-field', NguiOtpFieldElement],
  ['ngui-listbox', NguiListboxElement],
  ['ngui-combobox', NguiComboboxElement],
  ['ngui-autocomplete', NguiAutocompleteElement],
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
