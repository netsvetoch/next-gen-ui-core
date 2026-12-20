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
 * A thumb's step size. `step="any"` and unset steps count as 1.
 * @param {HTMLInputElement} thumb
 */
function stepOf(thumb) {
  return Number(thumb.step) > 0 ? Number(thumb.step) : 1
}

/**
 * Autonomous custom element enhancing its direct `input type="range"` children
 * as slider thumbs, in document order. Thumbs share the host's `min`, `max` and
 * `step`, and cannot pass each other or come closer than `min-steps-between`
 * steps. `large-step` sets the amount for PageUp, PageDown and Shift+Arrow.
 *
 * `value` is a number for one thumb and an array for several. Writing it clamps,
 * sorts and spaces the values and dispatches no events.
 *
 * A direct `output` child whose `for` names one or two thumbs shows their values,
 * formatted by `Intl.NumberFormat` with the nearest `lang` and the
 * `formatOptions` property, which also sets each thumb's `aria-valuetext`. The
 * host publishes `--ngui-slider-start` and `--ngui-slider-end` as unitless 0-100
 * numbers and matches `:state(dragging)` while a pointer holds a thumb. Vertical
 * thumbs need only author `writing-mode`.
 */
export class NguiSliderElement extends HTMLElement {
  static observedAttributes = ['disabled', 'lang', ...SHARED_ATTRIBUTES]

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

  /** @type {Intl.NumberFormatOptions | undefined} */
  #formatOptions

  /**
   * The thumb each pointer is holding.
   * @type {Map<number, HTMLInputElement>}
   */
  #drags = new Map()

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
    // The browser clamps to the bounds and snaps to the step.
    thumbs.forEach((thumb, index) => (thumb.value = String(values[index])))
    // Push later thumbs up to make room, then earlier ones down where the
    // maximum stopped that.
    for (let index = 1; index < thumbs.length; index++) {
      const thumb = thumbs[index]
      const low = thumbs[index - 1].valueAsNumber + this.#gap(thumb)
      this.#place(thumb, thumb.valueAsNumber, low, Infinity)
    }
    for (let index = thumbs.length - 2; index >= 0; index--) {
      const thumb = thumbs[index]
      const high = thumbs[index + 1].valueAsNumber - this.#gap(thumb)
      this.#place(thumb, thumb.valueAsNumber, -Infinity, high)
    }
    thumbs.forEach((thumb) => this.#remember(thumb))
    this.#sync()
  }

  /** @returns {Intl.NumberFormatOptions | undefined} */
  get formatOptions() {
    return this.#formatOptions
  }

  /** @param {Intl.NumberFormatOptions | null | undefined} value */
  set formatOptions(value) {
    const options = value ?? undefined
    // Unusable options throw here, not from a later event.
    new Intl.NumberFormat(undefined, options)
    this.#formatOptions = options
    this.#sync()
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
    /** @type {Array<['value' | 'disabled' | 'formatOptions', unknown]>} */
    const replayed = []
    for (const property of /** @type {const} */ (['value', 'disabled', 'formatOptions'])) {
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
    this.addEventListener('pointerdown', (event) => this.#startDrag(event), options)
    for (const type of /** @type {const} */ (['pointerup', 'pointercancel'])) {
      // The release may happen anywhere, and capturing sees it when stopped.
      this.ownerDocument.addEventListener(
        type,
        (event) => {
          if (this.#drags.delete(event.pointerId)) this.#syncDragging()
        },
        options
      )
    }

    observeFormReset(
      this,
      () => this.#thumbs,
      () => {
        this.#thumbs.forEach((thumb) => this.#remember(thumb))
        // The reset also restored the outputs' default text.
        this.#sync()
      },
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
            attributeFilter: ['type', 'id', 'disabled', 'value', ...SHARED_ATTRIBUTES],
          })
        } else if (child instanceof HTMLOutputElement) {
          observer.observe(child, { attributeFilter: ['for'] })
        }
      }
    }
    observeChildren()
    this.#lifecycle.onDisconnect(() => observer.disconnect())
    this.#reconcile()

    for (const [property, value] of replayed) {
      if (property === 'value') this.value = /** @type {number | number[]} */ (value)
      else if (property === 'disabled') this.disabled = Boolean(value)
      else this.formatOptions = /** @type {Intl.NumberFormatOptions} */ (value)
    }
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    for (const thumb of this.#thumbs) this.#release(thumb)
    this.#thumbs = []
    this.#drags.clear()
    this.#syncDragging()
    this.style.removeProperty('--ngui-slider-start')
    this.style.removeProperty('--ngui-slider-end')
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

    // A removed or disabled thumb is no longer being dragged.
    for (const [pointerId, thumb] of this.#drags) {
      if (!thumbs.includes(thumb) || thumb.matches(':disabled')) this.#drags.delete(pointerId)
    }
    this.#syncDragging()
    this.#sync()
  }

  /** @param {PointerEvent} event */
  #startDrag(event) {
    const thumb = this.#thumbOf(event)
    if (!thumb || event.button !== 0 || thumb.matches(':disabled')) return
    this.#drags.set(event.pointerId, thumb)
    this.#syncDragging()
  }

  #syncDragging() {
    syncCustomState(this.#internals, 'dragging', this.#drags.size > 0)
  }

  /** Brings positions, outputs and value text up to date with the thumbs. */
  #sync() {
    if (!this.#lifecycle.signal) return
    const thumbs = this.#thumbs
    this.#syncPositions()

    const formatter = this.#createFormatter()
    const texts = new Map(thumbs.map((thumb) => [thumb, formatter.format(thumb.valueAsNumber)]))
    for (const thumb of thumbs) {
      this.#attributes.set(
        thumb,
        'aria-valuetext',
        this.#formatOptions
          ? /** @type {string} */ (texts.get(thumb))
          : this.#attributes.getBeforeBinding(thumb, 'aria-valuetext', { ignoreOwnChanges: true })
      )
    }

    for (const output of this.children) {
      if (!(output instanceof HTMLOutputElement)) continue
      const ids = Array.from(output.htmlFor)
      const named = thumbs.filter((thumb) => ids.includes(thumb.id))
      if (named.length !== ids.length || named.length < 1 || named.length > 2) continue
      const text = named.map((thumb) => texts.get(thumb)).join('\u2013')
      if (output.value !== text) output.value = text
    }
  }

  #syncPositions() {
    const first = this.#thumbs[0]
    const last = this.#thumbs.at(-1)
    if (!first || !last) {
      this.style.removeProperty('--ngui-slider-start')
      this.style.removeProperty('--ngui-slider-end')
      return
    }
    // Each thumb sits on its own track, with the native default bounds.
    const percent = (/** @type {HTMLInputElement} */ thumb) => {
      const min = Number(thumb.min || 0)
      const range = Number(thumb.max || 100) - min
      return range > 0 ? ((thumb.valueAsNumber - min) * 100) / range : 0
    }
    const start = this.#thumbs.length > 1 ? percent(first) : 0
    this.style.setProperty('--ngui-slider-start', String(start))
    this.style.setProperty('--ngui-slider-end', String(percent(last)))
  }

  #createFormatter() {
    const locale = this.closest('[lang]')?.getAttribute('lang') || undefined
    try {
      return new Intl.NumberFormat(locale, this.#formatOptions)
    } catch {
      // A malformed `lang` must not break the slider.
      return new Intl.NumberFormat(undefined, this.#formatOptions)
    }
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
   * The least distance a thumb keeps from its neighbors.
   * @param {HTMLInputElement} thumb
   */
  #gap(thumb) {
    const steps = Number(this.getAttribute('min-steps-between'))
    return steps > 0 ? steps * stepOf(thumb) : 0
  }

  /**
   * The range a thumb's neighbors leave it. A thumb that script or markup
   * already placed too close may move away but no closer.
   * @param {HTMLInputElement} thumb
   * @param {number} last
   * @returns {[low: number, high: number]}
   */
  #between(thumb, last) {
    const index = this.#thumbs.indexOf(thumb)
    const previous = this.#thumbs[index - 1]
    const next = this.#thumbs[index + 1]
    const gap = this.#gap(thumb)
    return [
      previous ? Math.min(previous.valueAsNumber + gap, last) : -Infinity,
      next ? Math.max(next.valueAsNumber - gap, last) : Infinity,
    ]
  }

  /**
   * Writes a value to a thumb, keeping it within the limits after the browser
   * has snapped it: rounding to the nearest step may land past a limit.
   * @param {HTMLInputElement} thumb
   * @param {number} value
   * @param {number} low
   * @param {number} high
   */
  #place(thumb, value, low, high) {
    thumb.value = String(Math.min(Math.max(value, low), high))
    const step = stepOf(thumb)
    // Absorbs floating-point error in sums of decimal steps.
    const slack = step * 1e-6
    const snapped = thumb.valueAsNumber
    if (snapped > high + slack) thumb.value = String(snapped - step)
    else if (snapped < low - slack) thumb.value = String(snapped + step)
  }

  /** @param {Event} event */
  #onInput(event) {
    const thumb = this.#thumbOf(event)
    const seen = thumb && this.#seen.get(thumb)
    if (!thumb || !seen) return
    const value = thumb.valueAsNumber
    const [low, high] = this.#between(thumb, seen.last)
    if (value < low || value > high) {
      this.#place(thumb, value, low, high)
      seen.clamped = true
      if (thumb.valueAsNumber === seen.last) {
        event.stopImmediatePropagation()
        return
      }
    }
    seen.last = thumb.valueAsNumber
    // Before listeners read the outputs and positions.
    this.#sync()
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
    this.#place(thumb, before + direction * largeStep, ...this.#between(thumb, before))
    if (thumb.valueAsNumber === before) return
    thumb.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    thumb.dispatchEvent(new Event('change', { bubbles: true }))
  }
}
