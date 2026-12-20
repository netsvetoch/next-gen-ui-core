import { createCheckableInput } from './checkable.js'

/**
 * Key of the group method told about script writes to a member's `checked`,
 * which fire no event and mutate nothing a group could observe.
 */
export const CHECKED_WRITTEN = Symbol('ngui-checked-written')

/**
 * Autonomous custom element enhancing one direct native checkbox input with
 * declarative mixed and read-only states and CSS-visible host state.
 */
export class NguiCheckboxElement extends HTMLElement {
  static observedAttributes = ['indeterminate', 'readonly']

  #checkable

  constructor() {
    super()
    this.#checkable = createCheckableInput(this)
  }

  /** @returns {boolean} */
  get checked() {
    return this.#checkable.checked
  }

  /** @param {boolean} value */
  set checked(value) {
    this.#checkable.checked = value
    const group = /** @type {any} */ (this.closest('ngui-checkbox-group'))
    group?.[CHECKED_WRITTEN]?.()
  }

  /** @returns {boolean} */
  get indeterminate() {
    return this.#checkable.indeterminate
  }

  /** @param {boolean} value */
  set indeterminate(value) {
    this.#checkable.indeterminate = value
  }

  /** @returns {boolean} */
  get readonly() {
    return this.#checkable.readonly
  }

  /** @param {boolean} value */
  set readonly(value) {
    this.#checkable.readonly = value
  }

  connectedCallback() {
    this.#checkable.connect()
  }

  disconnectedCallback() {
    this.#checkable.disconnect()
  }

  /**
   * @param {string} name
   * @param {string | null} oldValue
   * @param {string | null} newValue
   */
  attributeChangedCallback(name, oldValue, newValue) {
    this.#checkable.attributeChanged(name, oldValue, newValue)
  }
}
