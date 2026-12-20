import {
  canonicalOptions,
  createMatcher,
  createTypeahead,
  getOptions,
  isEnabled,
  observeOptions,
} from './collection.js'
import {
  createAttributeTracker,
  createLifecycleController,
  normalizeGroupValue,
  syncCustomState,
} from './lifecycle.js'

/**
 * @typedef {ElementInternals & {
 *   role: string | null,
 *   ariaMultiSelectable: string | null,
 *   ariaOrientation: string | null,
 *   ariaDisabled: string | null,
 * }} ListboxInternals
 */

/**
 * @param {Element} option
 * @returns {string}
 */
const valueOf = (option) => option.getAttribute('data-value') ?? ''

/**
 * Autonomous custom element enhancing an author-written list of options with
 * single, multiple or opt-in selection and typeahead. Native `focusgroup`
 * moves focus between the options.
 */
export class NguiListboxElement extends HTMLElement {
  static observedAttributes = ['multiple', 'orientation', 'loop', 'disabled', 'role']

  /** @type {ListboxInternals} */
  #internals

  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()
  #typeahead = createTypeahead()

  /** @type {Set<string>} Selected values. */
  #selected = new Set()

  /** @type {WeakSet<HTMLElement>} Options whose authored selection has been read. */
  #seen = new WeakSet()

  /** @type {Set<HTMLElement>} */
  #managed = new Set()

  /** @type {string | null} Value of the last option selected without Shift. */
  #anchor = null

  /** @type {Set<string>} Values covered by the current Shift range. */
  #range = new Set()

  /** Whether the key being pressed moves focus through `focusgroup`. */
  #navigating = false

  #connected = false

  constructor() {
    super()
    this.#internals = /** @type {ListboxInternals} */ (this.attachInternals())
    this.#syncHost()
  }

  /**
   * The selected value or null. With `multiple`, the selected values in
   * document order.
   * @returns {string | string[] | null}
   */
  get value() {
    const values = this.#selectedValues()
    return this.hasAttribute('multiple') ? values : (values[0] ?? null)
  }

  /** @param {Iterable<string> | string | null | undefined} value */
  set value(value) {
    const wanted = new Set(normalizeGroupValue(value))
    const options = this.#findOptions()
    this.#adopt(options)
    // A disabled option stays selected, but doesn't become selected.
    let matches = [...canonicalOptions(options)]
      .filter(([entry, option]) => isEnabled(option) || this.#selected.has(entry))
      .map(([entry]) => entry)
      .filter((entry) => wanted.has(entry))
    if (!this.hasAttribute('multiple')) matches = matches.slice(0, 1)
    this.#selected = new Set(matches)
    this.#anchor = null
    this.#range.clear()
    if (this.#connected) this.#reconcile()
  }

  connectedCallback() {
    const replay = Object.hasOwn(this, 'value')
    const replayed = replay ? this.value : null
    if (replay) Reflect.deleteProperty(this, 'value')

    const signal = this.#lifecycle.connect()
    this.#connected = true

    this.addEventListener('click', (event) => this.#onClick(event), { signal })
    this.addEventListener('keydown', (event) => this.#onKeyDown(event), { signal })
    this.addEventListener('focusin', (event) => this.#onFocusIn(event), { signal })
    this.addEventListener(
      'keyup',
      () => {
        this.#navigating = false
      },
      { signal }
    )
    this.addEventListener(
      'pointerdown',
      () => {
        this.#navigating = false
        this.#typeahead.reset()
      },
      { signal }
    )
    this.addEventListener(
      'focusout',
      (event) => {
        if (this.contains(/** @type {Node | null} */ (event.relatedTarget))) return
        this.#navigating = false
        this.#typeahead.reset()
      },
      { signal }
    )

    this.#lifecycle.onDisconnect(
      observeOptions(this, () => {
        if (this.#connected) this.#reconcile()
      })
    )
    this.#lifecycle.onDisconnect(() => {
      for (const option of this.#managed) this.#attributes.release(option)
      this.#managed.clear()
      this.#attributes.release(this)
      this.#navigating = false
      this.#typeahead.reset()
    })

    this.#reconcile()
    if (replay) this.value = replayed
  }

  disconnectedCallback() {
    this.#connected = false
    this.#lifecycle.disconnect()
  }

  /**
   * @param {string} _name
   * @param {string | null} oldValue
   * @param {string | null} newValue
   */
  attributeChangedCallback(_name, oldValue, newValue) {
    if (oldValue === newValue) return
    this.#syncHost()
    if (this.#connected) this.#reconcile()
  }

  /** @returns {'single' | 'multiple' | 'opt-in'} */
  #mode() {
    const multiple = this.getAttribute('multiple')
    if (multiple === null) return 'single'
    return multiple.toLowerCase() === 'opt-in' ? 'opt-in' : 'multiple'
  }

  #isHorizontal() {
    return this.getAttribute('orientation')?.toLowerCase() === 'horizontal'
  }

  #findOptions() {
    return getOptions(this, { requireValue: true })
  }

  /**
   * @param {EventTarget | null} target
   * @param {HTMLElement[]} options
   * @returns {HTMLElement | null} The option that contains `target`.
   */
  #optionFrom(target, options) {
    if (!(target instanceof Node)) return null
    return options.find((option) => option.contains(target)) ?? null
  }

  /** @returns {string[]} The selected values that have an option, in document order. */
  #selectedValues() {
    const options = this.#findOptions()
    this.#adopt(options)
    const canonical = canonicalOptions(options)
    return options
      .filter((option) => canonical.get(valueOf(option)) === option)
      .map(valueOf)
      .filter((value) => this.#selected.has(value))
  }

  /**
   * Adds the authored selection of options that have not been seen before. In
   * single mode it never displaces an existing selection.
   * @param {HTMLElement[]} options
   */
  #adopt(options) {
    const multiple = this.hasAttribute('multiple')
    let occupied = options.some((option) => this.#selected.has(valueOf(option)))
    for (const option of options) {
      if (this.#seen.has(option)) continue
      this.#seen.add(option)
      const authored = this.#attributes.getBeforeBinding(option, 'aria-selected', {
        ignoreOwnChanges: true,
      })
      if (authored !== 'true' || !isEnabled(option) || (occupied && !multiple)) continue
      this.#selected.add(valueOf(option))
      occupied = true
    }
  }

  #syncHost() {
    const internals = this.#internals
    internals.role = this.getAttribute('role')?.trim() ? null : 'listbox'
    internals.ariaMultiSelectable = this.hasAttribute('multiple') ? 'true' : 'false'
    internals.ariaOrientation = this.#isHorizontal() ? 'horizontal' : 'vertical'
    internals.ariaDisabled = this.hasAttribute('disabled') ? 'true' : null
    syncCustomState(internals, 'disabled', this.hasAttribute('disabled'))
  }

  /** Brings the selection and the managed attributes in line with the options. */
  #reconcile() {
    const options = this.#findOptions()
    const present = new Set(options.map(valueOf))
    for (const value of this.#selected) {
      if (!present.has(value)) this.#selected.delete(value)
    }
    this.#adopt(options)
    if (!this.hasAttribute('multiple') && this.#selected.size > 1) {
      const first = this.#selectedValues()[0]
      this.#selected = new Set(first === undefined ? [] : [first])
    }

    const inline = this.#isHorizontal() ? ' inline' : ''
    const wrap = this.hasAttribute('loop') ? ' wrap' : ''
    this.#attributes.set(this, 'focusgroup', `listbox${inline}${wrap}`, { defaultOnly: true })

    const next = new Set(options)
    for (const option of this.#managed) {
      if (!next.has(option)) this.#attributes.release(option)
    }
    this.#managed = next

    const canonical = canonicalOptions(options)
    // `focusgroup` skips items with `tabindex="-1"`, so only disabling uses it.
    const tabIndex = this.hasAttribute('disabled') ? '-1' : '0'
    for (const option of options) {
      this.#attributes.set(option, 'tabindex', tabIndex)
      const value = valueOf(option)
      const selected = canonical.get(value) === option && this.#selected.has(value)
      this.#attributes.set(option, 'aria-selected', String(selected))
    }
  }

  /**
   * Runs a user's selection change and reports it with at most one event.
   * @param {() => void} update
   */
  #commit(update) {
    const before = this.#selectedValues()
    update()
    this.#reconcile()
    const after = this.#selectedValues()
    if (before.length === after.length && before.every((value, index) => value === after[index])) {
      return
    }
    this.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /**
   * Makes an enabled option the only selected one.
   * @param {HTMLElement} option
   */
  #replace(option) {
    if (!isEnabled(option)) return
    this.#commit(() => {
      this.#selected = new Set([valueOf(option)])
      this.#anchor = valueOf(option)
      this.#range.clear()
    })
  }

  /** @param {HTMLElement} option An enabled option. */
  #toggle(option) {
    const value = valueOf(option)
    this.#commit(() => {
      if (!this.#selected.delete(value)) {
        this.#selected.add(value)
        this.#anchor = value
      }
      this.#range.clear()
    })
  }

  /**
   * Selects the enabled options from the anchor to `target`, and deselects
   * those the previous range covered and this one doesn't.
   * @param {HTMLElement} target
   * @param {HTMLElement} origin The anchor to use when there is none yet.
   */
  #selectRange(target, origin) {
    const options = this.#findOptions()
    let start = options.findIndex((option) => valueOf(option) === this.#anchor)
    if (start < 0) {
      // A disabled option alone is no range and doesn't become the anchor.
      if (origin === target && !isEnabled(target)) return
      start = options.indexOf(origin)
      this.#anchor = valueOf(origin)
    }
    const end = options.indexOf(target)
    const range = new Set(
      options
        .slice(Math.min(start, end), Math.max(start, end) + 1)
        .filter(isEnabled)
        .map(valueOf)
    )
    this.#commit(() => {
      for (const option of options) {
        const value = valueOf(option)
        if (isEnabled(option) && this.#range.has(value)) this.#selected.delete(value)
      }
      for (const value of range) this.#selected.add(value)
      this.#range = range
    })
  }

  /**
   * A click, Space or Enter on an option. A disabled option can end a Shift
   * range, but is never selected.
   * @param {HTMLElement} option
   * @param {MouseEvent | KeyboardEvent} event
   */
  #activate(option, event) {
    const mode = this.#mode()
    if (mode !== 'single' && event.shiftKey) this.#selectRange(option, option)
    else if (!isEnabled(option)) return
    else if (mode === 'multiple' || (mode === 'opt-in' && (event.ctrlKey || event.metaKey))) {
      this.#toggle(option)
    } else this.#replace(option)
  }

  /** @param {MouseEvent} event */
  #onClick(event) {
    if (event.defaultPrevented || this.hasAttribute('disabled')) return
    this.#reconcile()
    const option = this.#optionFrom(event.target, this.#findOptions())
    if (option) this.#activate(option, event)
  }

  /** @param {KeyboardEvent} event */
  #onKeyDown(event) {
    this.#navigating = false
    if (event.defaultPrevented || event.isComposing || this.hasAttribute('disabled')) return
    this.#reconcile()
    const options = this.#findOptions()
    const option = this.#optionFrom(event.target, options)
    // Keys typed into a control inside an option belong to that control.
    if (!option || event.target !== option) return

    const { key } = event
    const horizontal = this.#isHorizontal()
    const rightToLeft = horizontal && getComputedStyle(this).direction === 'rtl'
    const previous = horizontal ? (rightToLeft ? 'ArrowRight' : 'ArrowLeft') : 'ArrowUp'
    const next = horizontal ? (rightToLeft ? 'ArrowLeft' : 'ArrowRight') : 'ArrowDown'
    const modified = event.altKey || event.ctrlKey || event.metaKey

    if (key === previous || key === next || key === 'Home' || key === 'End') {
      this.#typeahead.reset()
      if (modified) return
      if (!event.shiftKey) {
        this.#navigating = true
        return
      }
      if (this.#mode() === 'single' || (key !== previous && key !== next)) return
      // `focusgroup` leaves Shift+Arrow alone, so focus moves here.
      event.preventDefault()
      let index = options.indexOf(option) + (key === next ? 1 : -1)
      if (this.hasAttribute('loop')) index = (index + options.length) % options.length
      const target = options[index]
      if (!target) return
      target.focus()
      this.#selectRange(target, option)
      return
    }

    if (key === 'Enter' || (key === ' ' && !this.#typeahead.active)) {
      if (event.altKey) return
      event.preventDefault()
      this.#typeahead.reset()
      this.#activate(option, event)
      return
    }

    if (modified || key.length !== 1) return
    event.preventDefault()
    const lang = this.closest('[lang]')?.getAttribute('lang')
    const match = this.#typeahead.search(key, options, option, createMatcher(lang, 'starts-with'))
    if (!match || match === option) return
    match.focus()
    if (this.hasAttribute('activate-on-focus')) this.#replace(match)
  }

  /** @param {FocusEvent} event */
  #onFocusIn(event) {
    if (!this.#navigating || !this.hasAttribute('activate-on-focus')) return
    const option = this.#optionFrom(event.target, this.#findOptions())
    if (option) this.#replace(option)
  }
}
