import {
  createAttributeTracker,
  createLifecycleController,
  syncCustomState,
  toggleAttributeIfChanged,
} from './lifecycle.js'

/**
 * Autonomous custom element enhancing a single direct `button[type="button"]`
 * child into a two-state toggle button.
 */
export class NguiToggleElement extends HTMLElement {
  static observedAttributes = ['pressed', 'disabled']

  /** @type {ElementInternals} */
  #internals

  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {HTMLButtonElement | null} */
  #button = null

  constructor() {
    super()
    this.#internals = this.attachInternals()
  }

  /** @returns {boolean} */
  get pressed() {
    return this.hasAttribute('pressed')
  }

  /** @param {boolean} value */
  set pressed(value) {
    toggleAttributeIfChanged(this, 'pressed', Boolean(value))
  }

  /** @returns {boolean} */
  get disabled() {
    return this.hasAttribute('disabled')
  }

  /** @param {boolean} value */
  set disabled(value) {
    toggleAttributeIfChanged(this, 'disabled', Boolean(value))
  }

  connectedCallback() {
    // Replay pre-upgrade writes once the setters can safely reflect attributes.
    for (const property of /** @type {const} */ (['pressed', 'disabled'])) {
      if (!Object.hasOwn(this, property)) continue
      const value = this[property]
      if (Reflect.deleteProperty(this, property)) this[property] = value
    }

    this.#lifecycle.connect()
    const observer = new MutationObserver((records) => {
      if (records.some((record) => record.type === 'childList')) observeChildren()
      this.#reconcile()
    })
    const observeChildren = () => {
      observer.disconnect()
      observer.observe(this, { childList: true })
      for (const child of this.children) {
        if (child instanceof HTMLButtonElement) {
          observer.observe(child, { attributeFilter: ['type'] })
        }
      }
    }
    observeChildren()
    this.#lifecycle.onDisconnect(() => observer.disconnect())
    this.#reconcile(true)
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    if (this.#button) this.#attributes.release(this.#button)
    this.#button = null
  }

  /**
   * @param {string} _name
   * @param {string | null} oldValue
   * @param {string | null} newValue
   */
  attributeChangedCallback(_name, oldValue, newValue) {
    if (oldValue === newValue) return
    this.#sync()
  }

  /** @returns {HTMLButtonElement | null} */
  #findButton() {
    for (const child of this.children) {
      if (child instanceof HTMLButtonElement && child.type === 'button') {
        return child
      }
    }
    return null
  }

  #reconcile(reconnecting = false) {
    const nextButton = this.#findButton()
    const previousButton = this.#button
    if (nextButton !== previousButton && previousButton) {
      this.#attributes.release(previousButton)
    }
    if (nextButton !== previousButton || reconnecting) {
      const signal = this.#lifecycle.rebind()
      this.#button = nextButton
      if (nextButton && signal) {
        nextButton.addEventListener(
          'click',
          () => this.#onClick(nextButton),
          { signal }
        )
      }
    }
    this.#sync()
  }

  /** @param {HTMLButtonElement} button */
  #onClick(button) {
    if (
      this.disabled ||
      button.disabled ||
      this.#button !== button ||
      !this.isConnected ||
      button.parentElement !== this ||
      button.type !== 'button'
    ) {
      return
    }
    this.pressed = !this.pressed
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }))
  }

  #sync() {
    const pressed = this.pressed
    syncCustomState(this.#internals, 'pressed', pressed)
    const button = this.#button
    if (!this.isConnected || button?.parentElement !== this || button.type !== 'button') return

    this.#attributes.set(button, 'aria-pressed', pressed ? 'true' : 'false')
    this.#attributes.set(
      button,
      'disabled',
      this.disabled ? this.#attributes.getBeforeBinding(button, 'disabled') ?? '' : null
    )
  }
}
