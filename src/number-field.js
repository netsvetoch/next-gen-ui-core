import {
  createAttributeTracker,
  createLifecycleController,
  observeFormReset,
} from './lifecycle.js'

/** @type {ReadonlyMap<string, 1 | -1>} Direction of each stepper command. */
const STEP_COMMANDS = new Map([
  ['--step-up', 1],
  ['--step-down', -1],
])

/**
 * Autonomous custom element enhancing one direct `input type="number"` with an
 * `id`. Direct `button type="button"` children invoking `--step-up` or
 * `--step-down` on that input step it, and `large-step` sets the amount for
 * Shift+ArrowUp and Shift+ArrowDown.
 */
export class NguiNumberFieldElement extends HTMLElement {
  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {HTMLInputElement | null} */
  #input = null

  /** @type {Map<HTMLButtonElement, 1 | -1>} */
  #steppers = new Map()

  connectedCallback() {
    const connectionSignal = this.#lifecycle.connect()
    observeFormReset(
      this,
      () => (this.#input ? [this.#input] : []),
      () => this.#sync(),
      connectionSignal
    )

    const observer = new MutationObserver((records) => {
      if (records.some((record) => record.type === 'childList')) observeChildren()
      this.#reconcile()
    })
    const observeChildren = () => {
      observer.disconnect()
      observer.observe(this, { childList: true })
      for (const child of this.children) {
        if (child instanceof HTMLInputElement) {
          observer.observe(child, {
            attributeFilter: [
              'type',
              'id',
              'disabled',
              'readonly',
              'min',
              'max',
              'step',
              'value',
            ],
          })
        } else if (child instanceof HTMLButtonElement) {
          observer.observe(child, {
            attributeFilter: ['type', 'command', 'commandfor', 'disabled'],
          })
        }
      }
    }
    observeChildren()
    this.#lifecycle.onDisconnect(() => observer.disconnect())
    this.#reconcile()
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    for (const stepper of this.#steppers.keys()) this.#attributes.release(stepper)
    this.#steppers.clear()
    this.#input = null
  }

  /** @returns {HTMLInputElement | null} */
  #findInput() {
    for (const child of this.children) {
      if (child instanceof HTMLInputElement && child.id && child.type === 'number') {
        return child
      }
    }
    return null
  }

  /** @returns {HTMLInputElement | null} */
  #ownedInput() {
    return this.isConnected && this.#input?.parentElement === this ? this.#input : null
  }

  #reconcile() {
    const nextInput = this.#findInput()
    if (nextInput !== this.#input) {
      const signal = this.#lifecycle.rebind()
      this.#input = nextInput
      if (nextInput && signal) this.#bind(nextInput, signal)
    }
    this.#sync()
  }

  /**
   * @param {HTMLInputElement} input
   * @param {AbortSignal} signal
   */
  #bind(input, signal) {
    for (const type of ['input', 'change']) {
      input.addEventListener(type, () => this.#sync(), { capture: true, signal })
    }
    input.addEventListener('command', (event) => this.#onCommand(event), { signal })
    input.addEventListener('keydown', (event) => this.#onKeyDown(event), { signal })
  }

  /** @param {Event} event */
  #onCommand(event) {
    const { command, source } = /** @type {Event & { command?: string, source?: Element | null }} */ (
      event
    )
    const input = this.#ownedInput()
    const direction = STEP_COMMANDS.get(command ?? '')
    if (
      !direction ||
      !input ||
      event.target !== input ||
      !(source instanceof HTMLButtonElement) ||
      source.parentElement !== this ||
      source.type !== 'button'
    ) {
      return
    }
    this.#stepByUser(input, direction)
  }

  /** @param {KeyboardEvent} event */
  #onKeyDown(event) {
    const input = this.#ownedInput()
    const direction = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : null
    const largeStep = Number(this.getAttribute('large-step'))
    if (
      !input ||
      !direction ||
      !(largeStep > 0 && Number.isFinite(largeStep)) ||
      !event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.defaultPrevented
    ) {
      return
    }
    // The native single step must not happen, even when nothing changes.
    event.preventDefault()
    this.#stepByUser(input, direction, largeStep)
  }

  /**
   * Steps for a user action and reports an actual change as the native stepper
   * does.
   * @param {HTMLInputElement} input
   * @param {1 | -1} direction
   * @param {number} [amount] Distance to move instead of one `step`.
   */
  #stepByUser(input, direction, amount) {
    if (input.readOnly || input.matches(':disabled')) return
    if (!this.#step(input, direction, amount)) return
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /**
   * Writes the stepped value and nothing else.
   * @param {HTMLInputElement} input
   * @param {1 | -1} direction
   * @param {number} [amount]
   * @returns {boolean} Whether the value changed.
   */
  #step(input, direction, amount) {
    const before = input.value
    if (input.step.toLowerCase() === 'any') {
      // `stepUp()` throws without an allowed step.
      const current = input.valueAsNumber
      let next = (Number.isNaN(current) ? 0 : current) + direction * (amount ?? 1)
      if (input.min !== '') next = Math.max(next, Number(input.min))
      if (input.max !== '') next = Math.min(next, Number(input.max))
      // As natively, clamping never moves against the requested direction.
      if (!((next - current) * direction <= 0)) input.value = String(next)
    } else {
      const step = Number(input.step) > 0 ? Number(input.step) : 1
      const count = amount === undefined ? 1 : Math.max(1, Math.round(amount / step))
      if (direction > 0) input.stepUp(count)
      else input.stepDown(count)
    }
    return input.value !== before
  }

  #sync() {
    const input = this.#ownedInput()

    /** @type {Map<HTMLButtonElement, 1 | -1>} */
    const steppers = new Map()
    for (const child of this.children) {
      if (
        !input ||
        !(child instanceof HTMLButtonElement) ||
        child.type !== 'button' ||
        child.getAttribute('commandfor') !== input.id
      ) {
        continue
      }
      const direction = STEP_COMMANDS.get(child.getAttribute('command') ?? '')
      if (direction) steppers.set(child, direction)
    }
    for (const stepper of this.#steppers.keys()) {
      if (!steppers.has(stepper)) this.#attributes.release(stepper)
    }
    this.#steppers = steppers

    if (!input) return
    for (const [stepper, direction] of steppers) {
      // Only the input's own attribute: a disabled fieldset already disables
      // the buttons, and re-enabling it would not be observed here.
      this.#override(stepper, 'disabled', input.disabled ? '' : null)
      // `aria-disabled` keeps focus on a button that reaches its bound.
      const unavailable =
        !input.disabled &&
        (input.readOnly ||
          // A copy answers whether a step would move, with native bound rules.
          !this.#step(/** @type {HTMLInputElement} */ (input.cloneNode()), direction))
      this.#override(stepper, 'aria-disabled', unavailable ? 'true' : null)
    }
  }

  /**
   * Applies a library value, or restores the authored one for `null`.
   * @param {Element} element
   * @param {string} name
   * @param {string | null} value
   */
  #override(element, name, value) {
    this.#attributes.set(
      element,
      name,
      value ?? this.#attributes.getBeforeBinding(element, name, { ignoreOwnChanges: true })
    )
  }
}
