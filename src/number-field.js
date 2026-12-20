import {
  createAttributeTracker,
  createLifecycleController,
  observeFormReset,
  syncCustomState,
} from './lifecycle.js'

/** Press-and-hold timing in milliseconds. */
const REPEAT_DELAY = 400
const REPEAT_INTERVAL = 60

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
 *
 * Holding the primary pointer on a stepper repeats it. `wheel-scrub` steps the
 * focused input with the wheel. Dragging a direct `data-scrub-area` child steps
 * once per `scrub-distance` CSS pixels and matches `:state(scrubbing)`; touch
 * input needs author `touch-action: none` on that child.
 */
export class NguiNumberFieldElement extends HTMLElement {
  static observedAttributes = ['wheel-scrub']

  #internals = this.attachInternals()
  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {HTMLInputElement | null} */
  #input = null

  /** @type {Map<HTMLButtonElement, 1 | -1>} */
  #steppers = new Map()

  /**
   * The stepper being held, until it stops repeating.
   * @type {{ stepper: HTMLButtonElement, input: HTMLInputElement, pointerId: number,
   *   changed: boolean, timer?: ReturnType<typeof setTimeout> } | null}
   */
  #hold = null

  /**
   * The press whose release click must not step again.
   * @type {{ stepper: HTMLButtonElement, pointerId: number } | null}
   */
  #pressed = null

  /**
   * @type {{ area: Element, input: HTMLInputElement, pointerId: number,
   *   x: number, rest: number, changed: boolean } | null}
   */
  #scrub = null

  /** @type {{ input: HTMLInputElement, controller: AbortController } | null} */
  #wheel = null

  connectedCallback() {
    const connectionSignal = this.#lifecycle.connect()
    observeFormReset(
      this,
      () => (this.#input ? [this.#input] : []),
      () => this.#sync(),
      connectionSignal
    )
    this.#listenToPointers(connectionSignal)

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
    // Ends without events. Blurring a removed button may have ended it already.
    clearTimeout(this.#hold?.timer)
    this.#hold = null
    this.#pressed = null
    this.#endScrub()
    this.#syncWheel()
  }

  attributeChangedCallback() {
    this.#syncWheel()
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
    // The press already stepped, so its release click does nothing.
    if (this.#pressed?.stepper === source) {
      this.#pressed = null
      return
    }
    this.#stepByUser(input, direction)
  }

  /** @param {AbortSignal} signal */
  #listenToPointers(signal) {
    this.addEventListener('pointerdown', (event) => this.#onPointerDown(event), { signal })
    this.addEventListener('pointermove', (event) => this.#onPointerMove(event), { signal })
    this.addEventListener(
      'lostpointercapture',
      (event) => {
        // Capture lost by a descendant, as when touch moves it to the area, is not a release.
        if (event.target === this.#scrub?.area && event.pointerId === this.#scrub.pointerId) {
          this.#endScrub()
        }
      },
      { signal }
    )

    // Capturing sees these non-bubbling events on the held stepper.
    for (const type of ['pointerleave', 'blur']) {
      this.addEventListener(
        type,
        (event) => {
          if (event.target === this.#hold?.stepper) this.#endHold()
        },
        { capture: true, signal }
      )
    }
    this.addEventListener(
      'keydown',
      (event) => {
        // No release arrived for an ended hold: keyboard activation is its own step.
        if (!this.#hold && event.target === this.#pressed?.stepper) this.#pressed = null
      },
      { capture: true, signal }
    )

    for (const type of /** @type {const} */ (['pointerup', 'pointercancel'])) {
      this.ownerDocument.addEventListener(
        type,
        (event) => {
          if (event.pointerId === this.#hold?.pointerId) this.#endHold()
          if (event.pointerId === this.#scrub?.pointerId) this.#endScrub()
          const pressed = this.#pressed
          if (event.pointerId !== pressed?.pointerId) return
          // The release click, if any, is dispatched before this task runs.
          setTimeout(() => {
            if (this.#pressed === pressed) this.#pressed = null
          }, 0)
        },
        { capture: true, signal }
      )
    }
  }

  /** @param {PointerEvent} event */
  #onPointerDown(event) {
    const input = this.#ownedInput()
    if (!input || !event.isPrimary || event.button !== 0 || event.defaultPrevented) return
    const target = /** @type {Element} */ (event.target)
    const child = Array.from(this.children).find((element) => element.contains(target))
    if (!child) return

    const stepper = /** @type {HTMLButtonElement} */ (child)
    if (this.#steppers.has(stepper)) {
      this.#startHold(input, stepper, event, target)
    } else if (child.hasAttribute('data-scrub-area')) {
      this.#startScrub(input, child, event)
    }
  }

  /**
   * @param {HTMLInputElement} input
   * @param {HTMLButtonElement} stepper
   * @param {PointerEvent} event
   * @param {Element} target
   */
  #startHold(input, stepper, event, target) {
    this.#endHold()
    this.#pressed = null
    const direction = this.#steppers.get(stepper)
    if (!direction || stepper.disabled || input.readOnly || input.matches(':disabled')) return
    if (!this.#step(input.cloneNode(), direction)) return

    // Touch captures implicitly, which would suppress `pointerleave`.
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId)

    const { pointerId } = event
    this.#pressed = { stepper, pointerId }
    this.#hold = { stepper, input, pointerId, changed: false }
    this.#repeat(this.#hold, REPEAT_DELAY)
  }

  /**
   * Steps once and schedules the next step.
   * @param {{ stepper: HTMLButtonElement, input: HTMLInputElement,
   *   changed: boolean, timer?: ReturnType<typeof setTimeout> }} hold
   * @param {number} delay
   */
  #repeat(hold, delay) {
    const direction = this.#steppers.get(hold.stepper)
    const { input } = hold
    if (!direction || input !== this.#ownedInput()) {
      this.#endHold()
      return
    }
    // At a bound the hold stays, so `change` still waits for the release.
    if (input.readOnly || input.matches(':disabled') || !this.#step(input, direction)) return
    hold.changed = true
    this.#emitInput(input)
    // A listener may have ended the hold.
    if (this.#hold === hold) {
      hold.timer = setTimeout(() => this.#repeat(hold, REPEAT_INTERVAL), delay)
    }
  }

  #endHold() {
    const hold = this.#hold
    if (!hold) return
    this.#hold = null
    clearTimeout(hold.timer)
    if (hold.changed && hold.input === this.#ownedInput()) this.#emitChange(hold.input)
  }

  /**
   * @param {HTMLInputElement} input
   * @param {Element} area
   * @param {PointerEvent} event
   */
  #startScrub(input, area, event) {
    if (input.readOnly || input.matches(':disabled')) return
    this.#endScrub()
    // Keeps the drag from selecting text.
    event.preventDefault()
    area.setPointerCapture(event.pointerId)
    const { pointerId, clientX: x } = event
    this.#scrub = { area, input, pointerId, x, rest: 0, changed: false }
    syncCustomState(this.#internals, 'scrubbing', true)
  }

  /** @param {PointerEvent} event */
  #onPointerMove(event) {
    const scrub = this.#scrub
    if (!scrub || event.pointerId !== scrub.pointerId) return
    const { input } = scrub
    const distance = Number(this.getAttribute('scrub-distance'))
    const unit = distance > 0 && Number.isFinite(distance) ? distance : 2
    const moved = scrub.rest + event.clientX - scrub.x
    const count = Math.trunc(moved / unit)
    scrub.x = event.clientX
    scrub.rest = moved - count * unit
    if (input !== this.#ownedInput() || input.readOnly || input.matches(':disabled')) return

    const before = input.value
    const direction = count > 0 ? 1 : -1
    for (let left = Math.abs(count); left > 0; left -= 1) {
      if (!this.#step(input, direction)) break
    }
    if (input.value === before) return
    scrub.changed = true
    this.#emitInput(input)
  }

  #endScrub() {
    const scrub = this.#scrub
    if (!scrub) return
    this.#scrub = null
    syncCustomState(this.#internals, 'scrubbing', false)
    if (scrub.changed && scrub.input === this.#ownedInput()) this.#emitChange(scrub.input)
  }

  /** Listens for the wheel only while `wheel-scrub` asks for it. */
  #syncWheel() {
    const input = this.hasAttribute('wheel-scrub') ? this.#ownedInput() : null
    if (input === (this.#wheel?.input ?? null)) return
    this.#wheel?.controller.abort()
    this.#wheel = null
    if (!input) return
    const controller = new AbortController()
    this.#wheel = { input, controller }
    input.addEventListener('wheel', (event) => this.#onWheel(input, event), {
      passive: false,
      signal: controller.signal,
    })
  }

  /**
   * @param {HTMLInputElement} input
   * @param {WheelEvent} event
   */
  #onWheel(input, event) {
    const root = /** @type {Document | ShadowRoot} */ (input.getRootNode())
    // Ctrl+wheel zooms the page.
    if (root.activeElement !== input || event.defaultPrevented || event.ctrlKey) return
    if (!event.deltaY) return
    event.preventDefault()
    this.#stepByUser(input, event.deltaY < 0 ? 1 : -1)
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
    this.#emitInput(input)
    this.#emitChange(input)
  }

  /** @param {HTMLInputElement} input */
  #emitInput(input) {
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
  }

  /** @param {HTMLInputElement} input */
  #emitChange(input) {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /**
   * Keeps the browser from reporting typing that a step has replaced. After
   * typing, Chromium still fires its own `change` on blur even though the step
   * was already reported, and no value write clears that. Changing `type` does,
   * without events or a focus change.
   * @param {HTMLInputElement} input
   */
  #dropPendingEdit(input) {
    const type = /** @type {string} */ (input.getAttribute('type'))
    input.type = 'text'
    input.setAttribute('type', type)
  }

  /**
   * Writes the stepped value. On the bound input it also drops a pending edit,
   * so the caller reports the change.
   * @param {Node} target The input, or a copy to try the step on.
   * @param {1 | -1} direction
   * @param {number} [amount]
   * @returns {boolean} Whether the value changed.
   */
  #step(target, direction, amount) {
    const input = /** @type {HTMLInputElement} */ (target)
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
    if (input.value === before) return false
    if (input === this.#input) this.#dropPendingEdit(input)
    return true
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
    this.#syncWheel()
    if (this.#scrub && this.#scrub.area.parentElement !== this) this.#endScrub()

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
          !this.#step(input.cloneNode(), direction))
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
