import { createCheckableInput } from './checkable.js'

/**
 * Autonomous custom element presenting one direct native checkbox input as an
 * on/off switch with read-only support and CSS-visible host state.
 */
export class NguiSwitchElement extends HTMLElement {
  static observedAttributes = ['readonly']

  #checkable

  constructor() {
    super()
    this.#checkable = createCheckableInput(this, {
      role: 'switch',
      allowIndeterminate: false,
    })
  }

  /** @returns {boolean} */
  get checked() {
    return this.#checkable.checked
  }

  /** @param {boolean} value */
  set checked(value) {
    this.#checkable.checked = value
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
