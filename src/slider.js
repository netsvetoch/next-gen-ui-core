import {
  createAttributeTracker,
  createLifecycleController,
  observeFormReset,
  syncCustomState,
  toggleAttributeIfChanged,
} from './lifecycle.js'

/** Host attributes every thumb without its own shares. */
const SHARED_ATTRIBUTES = ['min', 'max', 'step']

/** @type {ReadonlyMap<string, 1 | -1>} Direction of each large-step key. */
const PAGE_KEYS = new Map([
  ['PageUp', 1],
  ['PageDown', -1],
])

/** @type {ReadonlyMap<string, 1 | -1>} The same, for keys that need Shift. */
const ARROW_KEYS = new Map([
  ['ArrowUp', 1],
  ['ArrowRight', 1],
  ['ArrowDown', -1],
  ['ArrowLeft', -1],
])

/**
 * Autonomous custom element enhancing its direct `input type="range"` children
 * as slider thumbs, in document order. Thumbs share the host's `min`, `max` and
 * `step`, and cannot pass each other or come closer than `min-steps-between`
 * steps. `large-step` sets the amount for PageUp, PageDown and Shift+Arrow.
 *
 * `value` is a number for one thumb and an array for several. Writing it clamps
 * and sorts the values and dispatches no events.
 */
export class NguiSliderElement extends HTMLElement {
  static observedAttributes = ['disabled', ...SHARED_ATTRIBUTES]

  /** @type {ElementInternals} */
  #internals

  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {HTMLInputElement[]} */
  #thumbs = []

  /**
   * What listeners last saw of each thumb: the value of its last `input`, the
   * value of its last `change`, and whether an input was clamped in between.
   * @type {WeakMap<HTMLInputElement, { last: number, committed: number, clamped: boolean }>}
   */
  #seen = new WeakMap()

  /**
   * Values of thumbs the host let go of, which removing the shared bounds may
   * have clamped.
   * @type {WeakMap<HTMLInputElement, { value: string, released: string }>}
   */
  #kept = new WeakMap()

  constructor() {
    super()
    this.#internals = this.attachInternals()
  }

  /** @returns {number | number[]} */
  get value() {
    const values = this.#findThumbs().map((thumb) => thumb.valueAsNumber)
    return values.length === 1 ? values[0] : values
  }

  /** @param {number | Iterable<number>} value */
  set value(value) {
    // Bind just-added thumbs first, so the host's bounds apply to the write.
    if (this.#lifecycle.signal) this.#reconcile()
    const thumbs = this.#findThumbs()
    const given =
      typeof value === 'object' && value !== null ? Array.from(value, Number) : [Number(value)]
    // A thumb without a usable entry keeps its value.
    const values = thumbs.map((thumb, index) =>
      Number.isFinite(given[index]) ? given[index] : thumb.valueAsNumber
    )
    values.sort((a, b) => a - b)
    thumbs.forEach((thumb, index) => {
      // The browser clamps to the bounds and snaps to the step.
      thumb.value = String(values[index])
      this.#remember(thumb)
    })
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
    /** @type {Array<['value' | 'disabled', unknown]>} */
    const replayed = []
    for (const property of /** @type {const} */ (['value', 'disabled'])) {
      if (!Object.hasOwn(this, property)) continue
      const value = this[property]
      if (Reflect.deleteProperty(this, property)) replayed.push([property, value])
    }

    const signal = this.#lifecycle.connect()

    // Capturing on the host settles each value before listeners read it.
    const options = { capture: true, signal }
    this.addEventListener('input', (event) => this.#onInput(event), options)
    this.addEventListener('change', (event) => this.#onChange(event), options)
    this.addEventListener('keydown', (event) => this.#onKeyDown(event), options)
    // Script may have written a thumb since its last event.
    for (const type of ['focus', 'pointerdown']) {
      this.addEventListener(
        type,
        (event) => {
          const thumb = this.#thumbOf(event)
          if (thumb) this.#remember(thumb)
        },
        options
      )
    }

    observeFormReset(
      this,
      () => this.#thumbs,
      () => this.#thumbs.forEach((thumb) => this.#remember(thumb)),
      signal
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
            attributeFilter: ['type', 'disabled', 'value', ...SHARED_ATTRIBUTES],
          })
        }
      }
    }
    observeChildren()
    this.#lifecycle.onDisconnect(() => observer.disconnect())
    this.#reconcile()

    for (const [property, value] of replayed) {
      if (property === 'value') this.value = /** @type {number | number[]} */ (value)
      else this.disabled = Boolean(value)
    }
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    for (const thumb of this.#thumbs) this.#release(thumb)
    this.#thumbs = []
  }

  attributeChangedCallback() {
    syncCustomState(this.#internals, 'disabled', this.disabled)
    if (this.#lifecycle.signal) this.#reconcile()
  }

  /** @returns {HTMLInputElement[]} */
  #findThumbs() {
    return Array.from(this.children).filter(
      /** @returns {child is HTMLInputElement} */
      (child) => child instanceof HTMLInputElement && child.type === 'range'
    )
  }

  #reconcile() {
    const thumbs = this.#findThumbs()
    const bound = this.#thumbs
    for (const thumb of bound) {
      if (!thumbs.includes(thumb)) this.#release(thumb)
    }
    this.#thumbs = thumbs

    for (const thumb of thumbs) {
      // Read before the bounds change what the thumb can hold.
      const intended = bound.includes(thumb) ? null : this.#intendedValue(thumb)
      for (const name of SHARED_ATTRIBUTES) {
        this.#attributes.set(thumb, name, this.getAttribute(name), { defaultOnly: true })
      }
      if (intended !== null) thumb.value = intended
      const authored = this.#attributes.getBeforeBinding(thumb, 'disabled', {
        ignoreOwnChanges: true,
      })
      this.#attributes.set(thumb, 'disabled', this.disabled ? (authored ?? '') : authored)
    }
    // After every thumb has its bounds, which may move its value.
    for (const thumb of thumbs) this.#remember(thumb)
  }

  /**
   * The value a newly bound thumb should have once it gets the host's bounds.
   * Without them the browser may have clamped it, even while parsing.
   * @param {HTMLInputElement} thumb
   * @returns {string | null} `null` to leave the value alone.
   */
  #intendedValue(thumb) {
    if (!SHARED_ATTRIBUTES.some((name) => this.hasAttribute(name) && !thumb.hasAttribute(name))) {
      return null
    }
    const kept = this.#kept.get(thumb)
    if (kept) return thumb.value === kept.released ? kept.value : null
    // A thumb still showing its default has not been written since.
    const probe = thumb.ownerDocument.createElement('input')
    probe.type = 'range'
    for (const name of SHARED_ATTRIBUTES) {
      const own = thumb.getAttribute(name)
      if (own !== null) probe.setAttribute(name, own)
    }
    probe.value = thumb.defaultValue
    return probe.value === thumb.value ? thumb.defaultValue : null
  }

  /** @param {HTMLInputElement} thumb */
  #release(thumb) {
    const { value } = thumb
    this.#attributes.release(thumb)
    this.#kept.set(thumb, { value, released: thumb.value })
  }

  /**
   * The bound thumb an event targets.
   * @param {Event} event
   * @returns {HTMLInputElement | null}
   */
  #thumbOf(event) {
    const target = /** @type {HTMLInputElement} */ (event.target)
    return target.parentElement === this && this.#thumbs.includes(target) ? target : null
  }

  /**
   * Takes the current value as already reported.
   * @param {HTMLInputElement} thumb
   */
  #remember(thumb) {
    const value = thumb.valueAsNumber
    this.#seen.set(thumb, { last: value, committed: value, clamped: false })
  }

  /**
   * Keeps a value between the thumb's neighbors. A thumb that script or markup
   * already placed too close may move away but no closer.
   * @param {HTMLInputElement} thumb
   * @param {number} value
   * @param {number} last
   */
  #limit(thumb, value, last) {
    const index = this.#thumbs.indexOf(thumb)
    const previous = this.#thumbs[index - 1]
    const next = this.#thumbs[index + 1]
    const steps = Number(this.getAttribute('min-steps-between'))
    // `step="any"` and unset steps count as 1.
    const gap = (steps > 0 ? steps : 0) * (Number(thumb.step) > 0 ? Number(thumb.step) : 1)
    if (previous) value = Math.max(value, Math.min(previous.valueAsNumber + gap, last))
    if (next) value = Math.min(value, Math.max(next.valueAsNumber - gap, last))
    return value
  }

  /** @param {Event} event */
  #onInput(event) {
    const thumb = this.#thumbOf(event)
    const seen = thumb && this.#seen.get(thumb)
    if (!thumb || !seen) return
    const value = thumb.valueAsNumber
    const limited = this.#limit(thumb, value, seen.last)
    if (limited !== value) {
      thumb.value = String(limited)
      seen.clamped = true
      if (thumb.valueAsNumber === seen.last) {
        event.stopImmediatePropagation()
        return
      }
    }
    seen.last = thumb.valueAsNumber
  }

  /** @param {Event} event */
  #onChange(event) {
    const thumb = this.#thumbOf(event)
    const seen = thumb && this.#seen.get(thumb)
    if (!thumb || !seen) return
    // A clamped interaction that ends where it began changed nothing.
    if (seen.clamped && thumb.valueAsNumber === seen.committed) {
      event.stopImmediatePropagation()
    }
    this.#remember(thumb)
  }

  /** @param {KeyboardEvent} event */
  #onKeyDown(event) {
    const thumb = this.#thumbOf(event)
    if (!thumb || event.altKey || event.ctrlKey || event.metaKey) return
    const paging = PAGE_KEYS.get(event.key)
    const arrow = ARROW_KEYS.get(event.key)
    // Script may have written the thumb while it was focused.
    if (paging || arrow || event.key === 'Home' || event.key === 'End') this.#remember(thumb)

    const direction = paging ?? (event.shiftKey ? arrow : undefined)
    const largeStep = Number(this.getAttribute('large-step'))
    if (
      !direction ||
      !(largeStep > 0 && Number.isFinite(largeStep)) ||
      event.defaultPrevented ||
      thumb.matches(':disabled')
    ) {
      return
    }
    // The native step must not happen, even when nothing changes.
    event.preventDefault()
    const before = thumb.valueAsNumber
    thumb.value = String(this.#limit(thumb, before + direction * largeStep, before))
    if (thumb.valueAsNumber === before) return
    thumb.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    thumb.dispatchEvent(new Event('change', { bubbles: true }))
  }
}
