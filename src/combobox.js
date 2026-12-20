import { createMatcher, getOptions, labelOf, observeOptions } from './collection.js'
import {
  createAttributeTracker,
  createLifecycleController,
  normalizeGroupValue,
} from './lifecycle.js'
import { createPickerPopup } from './picker-popup.js'

/** Input types that accept the text the list is filtered by. */
const TEXT_TYPES = new Set(['text', 'search', 'email', 'tel', 'url'])

/**
 * @param {Element} option
 * @returns {string}
 */
const valueOf = (option) => option.getAttribute('data-value') ?? ''

/**
 * @param {Element} option
 * @returns {boolean}
 */
const isEnabled = (option) => option.getAttribute('aria-disabled') !== 'true'

/**
 * @param {Element} list
 * @returns {HTMLElement[]}
 */
const getValueOptions = (list) => getOptions(list, { requireValue: true })

/**
 * Autonomous custom element enhancing one direct text-entry `input` and one
 * direct `popover="manual"` surface that is, or contains, a list of options.
 * Typing filters the list, and choosing an option writes its label into the
 * input. A direct `button type="button"` invoking `toggle-popover` on the
 * surface opens it, and a button invoking `--clear` on the input clears it.
 */
export class NguiComboboxElement extends HTMLElement {
  static observedAttributes = ['filter']

  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {ReturnType<typeof createPickerPopup>} */
  #popup

  /** @type {HTMLInputElement | null} */
  #input = null

  /** @type {HTMLElement | null} */
  #surface = null

  /** @type {string | null} */
  #value = null

  /** The selected label, kept while filtering by the author removes the option. */
  #label = ''

  /** The typed text that filters the list. */
  #query = ''

  /** @type {{ key: string, matches: (label: string, query: string) => boolean } | null} */
  #matcher = null

  /** @type {WeakSet<HTMLElement>} Options whose authored selection has been read. */
  #seen = new WeakSet()

  /** @type {Set<HTMLElement>} */
  #managed = new Set()

  #connected = false

  constructor() {
    super()
    this.#popup = createPickerPopup(this, this.attachInternals(), {
      getOptions: getValueOptions,
      getAutocomplete: () => 'list',
      onClose: ({ escape }) => {
        this.#query = ''
        // Escape keeps the text, and an emptied input clears the value only
        // once it is committed.
        if (!escape && this.#input?.value) this.#writeText()
      },
    })
    this.#popup.filter((option) => this.#matches(option))
  }

  /** @returns {string | null} */
  get value() {
    this.#adopt(this.#findOptions())
    return this.#value
  }

  /** @param {Iterable<string> | string | null | undefined} value */
  set value(value) {
    const next = normalizeGroupValue(value)[0] ?? null
    const options = this.#findOptions()
    this.#adopt(options)
    const option = options.find((candidate) => valueOf(candidate) === next)
    if (option) {
      this.#value = next
      this.#label = labelOf(option)
    } else if (next !== this.#value) {
      // An unknown value has no label to show.
      this.#value = null
      this.#label = ''
    }
    this.#query = ''
    this.#writeText()
    if (this.#connected) this.#refresh()
  }

  /** @returns {boolean} */
  get open() {
    return this.#popup.open
  }

  connectedCallback() {
    const replay = Object.hasOwn(this, 'value')
    const replayed = replay ? this.value : null
    if (replay) Reflect.deleteProperty(this, 'value')

    this.#lifecycle.connect()
    this.#connected = true

    const observer = new MutationObserver(() => this.#syncParts())
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributeFilter: ['type', 'popover'],
    })
    this.#lifecycle.onDisconnect(() => observer.disconnect())
    this.#lifecycle.onDisconnect(() => {
      for (const option of this.#managed) this.#attributes.release(option)
      this.#managed.clear()
      this.#input = null
      this.#surface = null
    })

    this.#syncParts()
    if (replay) this.value = replayed
  }

  disconnectedCallback() {
    this.#connected = false
    this.#lifecycle.disconnect()
  }

  attributeChangedCallback() {
    if (this.#connected) this.#popup.refresh()
  }

  /** @returns {HTMLInputElement | null} */
  #findInput() {
    for (const child of this.children) {
      if (child instanceof HTMLInputElement && TEXT_TYPES.has(child.type)) return child
    }
    return null
  }

  /** @returns {HTMLElement | null} */
  #findSurface() {
    for (const child of this.children) {
      if (child instanceof HTMLElement && child.popover === 'manual') return child
    }
    return null
  }

  /** @returns {HTMLElement[]} */
  #findOptions() {
    const surface = this.#findSurface()
    const list = surface?.matches('[role="listbox"]')
      ? surface
      : surface?.querySelector('[role="listbox"]')
    return list ? getValueOptions(list) : []
  }

  /** Binds the input and surface whenever either of them changes. */
  #syncParts() {
    const input = this.#findInput()
    const surface = this.#findSurface()
    if (input === this.#input && surface === this.#surface) return

    const signal = this.#lifecycle.rebind()
    this.#input = input
    this.#surface = surface
    this.#writeSelectedText()
    this.#reconcile()
    if (!signal || !input || !surface) return

    // These precede the popup's own listeners, so they see the state it closes.
    input.addEventListener('keydown', (event) => this.#onKeyDown(event), { signal })
    this.addEventListener('focusout', (event) => this.#onFocusOut(event), { signal })

    input.addEventListener('input', () => this.#onInput(), { signal })
    // The host reports selection changes, so the text's own change stays inside.
    input.addEventListener('change', (event) => event.stopPropagation(), { signal })
    input.addEventListener('command', (event) => this.#onCommand(event), { signal })
    surface.addEventListener('click', (event) => this.#onClick(event), { signal })

    const stopObserving = observeOptions(surface, () => {
      if (!signal.aborted) this.#refresh()
    })
    signal.addEventListener('abort', stopObserving, { once: true })

    this.#popup.attach(input, surface, signal)
  }

  /** Writes the selected label into the input. */
  #writeText() {
    if (this.#input && this.#input.value !== this.#label) this.#input.value = this.#label
  }

  /** Writes the label of a selection, leaving the text alone without one. */
  #writeSelectedText() {
    this.#adopt(this.#findOptions())
    if (this.#value !== null) this.#writeText()
  }

  /**
   * Takes the authored selection from options that have not been seen before,
   * without displacing an existing selection.
   * @param {HTMLElement[]} options
   */
  #adopt(options) {
    for (const option of options) {
      if (this.#seen.has(option)) continue
      this.#seen.add(option)
      const authored = this.#attributes.getBeforeBinding(option, 'aria-selected', {
        ignoreOwnChanges: true,
      })
      if (authored !== 'true' || this.#value !== null) continue
      this.#value = valueOf(option)
      this.#label = labelOf(option)
      this.#writeText()
    }
  }

  /** Brings the selection's label and `aria-selected` in line with the options. */
  #reconcile() {
    const options = this.#findOptions()
    this.#adopt(options)

    const selected = options.find((option) => valueOf(option) === this.#value)
    if (selected && labelOf(selected) !== this.#label) {
      // Text the user is editing stays as it is.
      const unedited = this.#input?.value === this.#label
      this.#label = labelOf(selected)
      if (unedited) this.#writeText()
    }

    const next = new Set(options)
    for (const option of this.#managed) {
      if (!next.has(option)) this.#attributes.release(option)
    }
    this.#managed = next
    for (const option of options) {
      this.#attributes.set(option, 'aria-selected', String(valueOf(option) === this.#value))
    }
  }

  #refresh() {
    this.#reconcile()
    this.#popup.refresh()
  }

  /**
   * @param {HTMLElement} option
   * @returns {boolean} Whether the option stays visible.
   */
  #matches(option) {
    const mode = this.getAttribute('filter')?.toLowerCase()
    if (!this.#query || mode === 'none') return true
    const lang = this.closest('[lang]')?.getAttribute('lang')
    const kind = mode === 'starts-with' ? 'starts-with' : 'contains'
    const key = `${kind} ${lang}`
    if (this.#matcher?.key !== key) {
      this.#matcher = { key, matches: createMatcher(lang, kind) }
    }
    return this.#matcher.matches(labelOf(option), this.#query)
  }

  /** Whether the user may not change the selection. */
  #isLocked() {
    const input = this.#input
    return !input || input.matches(':disabled') || input.readOnly
  }

  /**
   * Applies a user's selection, closes the popup and reports a changed value
   * with one event.
   * @param {string | null} value
   * @param {string} label
   */
  #commit(value, label) {
    const changed = value !== this.#value
    this.#value = value
    this.#label = label
    this.#query = ''
    this.#writeText()
    this.#reconcile()
    this.#popup.hide()
    if (changed) this.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /** @param {HTMLElement} option */
  #choose(option) {
    if (this.#isLocked() || !isEnabled(option)) return
    this.#commit(valueOf(option), labelOf(option))
  }

  #onInput() {
    if (this.#isLocked()) return
    this.#query = this.#input?.value ?? ''
    if (this.#popup.open) this.#popup.refresh()
    else this.#popup.show()
  }

  /** @param {KeyboardEvent} event */
  #onKeyDown(event) {
    if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const option = this.#popup.highlighted
    if (option) {
      event.preventDefault()
      this.#choose(option)
    } else if (!this.#isLocked() && this.#input?.value === '') {
      // Implicit submission follows, and it sees the cleared value.
      this.#commit(null, '')
    }
  }

  /** @param {FocusEvent} event */
  #onFocusOut(event) {
    if (!this.isConnected || this.contains(/** @type {Node | null} */ (event.relatedTarget))) return
    if (this.#isLocked()) return
    if (this.#input?.value === '') this.#commit(null, '')
    else this.#writeText()
  }

  /** @param {MouseEvent} event */
  #onClick(event) {
    if (event.defaultPrevented) return
    const option = this.#popup.optionFrom(event.target)
    if (option) this.#choose(option)
  }

  /** @param {Event} event */
  #onCommand(event) {
    const { command, source } = /** @type {Event & { command?: string, source?: Element | null }} */ (
      event
    )
    if (command !== '--clear' || !(source instanceof HTMLButtonElement)) return
    if (!this.contains(source) || this.#surface?.contains(source) || this.#isLocked()) return
    this.#commit(null, '')
    this.#input?.focus()
  }
}
