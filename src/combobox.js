import {
  canonicalOptions,
  createMatcher,
  getOptions,
  isEnabled,
  labelOf,
  observeOptions,
} from './collection.js'
import {
  createAttributeTracker,
  createLifecycleController,
  normalizeGroupValue,
  syncCustomState,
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
 * @param {Element} list
 * @returns {HTMLElement[]}
 */
const getValueOptions = (list) => getOptions(list, { requireValue: true })

let missingMessage = ''

/** The browser's own message for a required list without a selection. */
function getMissingMessage() {
  if (!missingMessage) {
    const select = document.createElement('select')
    select.required = true
    missingMessage = select.validationMessage
  }
  return missingMessage
}

/**
 * Autonomous custom element enhancing one direct text-entry `input` and one
 * direct `popover="manual"` surface that is, or contains, a list of options.
 * Typing filters the list, and choosing an option writes its label into the
 * input. A direct `button type="button"` invoking `toggle-popover` on the
 * surface opens it, and a button invoking `--clear` on the input clears it.
 *
 * With `multiple`, choosing toggles an option and the input only filters.
 * Backspace in the empty input removes the last value, and a button invoking
 * `--deselect` on the input removes the value it carries.
 *
 * The host is form-associated: it submits the selected values under its `name`,
 * validates `required` and follows form reset, disabling and state restoration.
 */
export class NguiComboboxElement extends HTMLElement {
  static formAssociated = true
  static observedAttributes = ['filter', 'multiple', 'name', 'readonly', 'required']

  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()
  // One tracker for each attribute of the input, so each is released alone.
  #disabling = createAttributeTracker()
  #readOnly = createAttributeTracker()
  #invalidity = createAttributeTracker()
  #internals = this.attachInternals()

  /** @type {ReturnType<typeof createPickerPopup>} */
  #popup

  /** @type {HTMLInputElement | null} */
  #input = null

  /** @type {HTMLElement | null} */
  #surface = null

  /** @type {string[]} The selected values in selection order. */
  #values = []

  /** The first selected label, kept while filtering by the author removes the option. */
  #label = ''

  /** The typed text that filters the list. */
  #query = ''

  /** @type {{ key: string, matches: (label: string, query: string) => boolean } | null} */
  #matcher = null

  /** @type {WeakSet<HTMLElement>} Options whose authored selection has been read. */
  #seen = new WeakSet()

  /** @type {Set<HTMLElement>} */
  #managed = new Set()

  /** @type {Set<Element>} The input and buttons that follow disabling. */
  #controls = new Set()

  /** Whether the user has changed the selection or met a failed validation. */
  #interacted = false

  #connected = false

  constructor() {
    super()
    this.#popup = createPickerPopup(this, this.#internals, {
      getOptions: getValueOptions,
      getAutocomplete: () => 'list',
      findParts: () => ({ input: this.#findInput(), surface: this.#findSurface() }),
      onClose: ({ escape, trigger }) => {
        this.#query = ''
        // Escape keeps the text. An emptied input stays empty for Enter or
        // leaving the host to commit, but closing by the trigger commits nothing.
        if (trigger || (!escape && this.#input?.value)) this.#writeText()
      },
    })
    this.#popup.filter((option) => this.#matches(option))
  }

  /** @returns {string | string[] | null} An array with `multiple`. */
  get value() {
    this.#adopt(this.#findOptions())
    if (this.hasAttribute('multiple')) return [...this.#values]
    return this.#values[0] ?? null
  }

  /** @param {Iterable<string> | string | null | undefined} value */
  set value(value) {
    const next = normalizeGroupValue(value)
    const wanted = this.hasAttribute('multiple') ? [...new Set(next)] : next.slice(0, 1)
    const options = this.#findOptions()
    this.#adopt(options)
    // An unknown value has no label to show, and a disabled option stays
    // selected but doesn't become selected.
    const canonical = canonicalOptions(options)
    const known = wanted.filter((entry) => {
      if (this.#values.includes(entry)) return true
      const option = canonical.get(entry)
      return option !== undefined && isEnabled(option)
    })
    this.#replaceValues(known, options)
    this.#query = ''
    this.#writeText()
    this.#syncForm()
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

    const connection = this.#lifecycle.connect()
    this.#connected = true

    this.addEventListener(
      'invalid',
      (event) => {
        if (event.target !== this) return
        this.#interacted = true
        this.#syncUserInvalid()
      },
      { signal: connection }
    )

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
      for (const control of this.#controls) this.#disabling.release(control)
      this.#controls.clear()
      if (this.#input) {
        this.#readOnly.release(this.#input)
        this.#invalidity.release(this.#input)
      }
      this.#input = null
      this.#surface = null
    })

    this.#syncParts()
    this.#syncForm()
    if (replay) this.value = replayed
  }

  disconnectedCallback() {
    this.#connected = false
    this.#lifecycle.disconnect()
  }

  /** @param {string} name */
  attributeChangedCallback(name) {
    if (name === 'filter') {
      if (this.#connected) this.#popup.refresh()
    } else if (name === 'readonly') {
      this.#syncLocks()
      this.#syncUserInvalid()
    } else {
      if (name === 'multiple' && !this.hasAttribute('multiple')) this.#values.splice(1)
      if (name === 'multiple' && this.#connected) {
        this.#writeText()
        this.#refresh()
      }
      this.#syncForm()
    }
  }

  /** Runs for the host's `disabled` attribute and for a disabled fieldset. */
  formDisabledCallback() {
    this.#syncLocks()
    this.#syncUserInvalid()
  }

  formResetCallback() {
    this.#popup.hide()
    const options = this.#findOptions()
    this.#adopt(options)
    const authored = options.filter(
      (option) =>
        isEnabled(option) &&
        this.#attributes.getBeforeBinding(option, 'aria-selected', { ignoreOwnChanges: true }) ===
          'true'
    )
    this.#interacted = false
    this.#select(authored.map(valueOf), options)
  }

  /**
   * @param {string | File | FormData | null} state
   * @param {'restore' | 'autocomplete'} mode
   */
  formStateRestoreCallback(state, mode) {
    if (typeof state !== 'string') return
    // Autofill provides a value, not the state saved by this host.
    if (mode !== 'restore') {
      this.value = state
      return
    }
    const options = this.#findOptions()
    this.#adopt(options)
    this.#select(JSON.parse(state), options)
  }

  /**
   * Replaces the selection, dropping disabled values and keeping those whose
   * options have yet to arrive.
   * @param {string[]} values
   * @param {HTMLElement[]} options
   */
  #select(values, options) {
    const canonical = canonicalOptions(options)
    const eligible = values.filter((value) => {
      const option = canonical.get(value)
      return option === undefined || isEnabled(option)
    })
    this.#values = this.hasAttribute('multiple') ? [...new Set(eligible)] : eligible.slice(0, 1)
    const option = canonical.get(this.#values[0] ?? '')
    this.#label = option ? labelOf(option) : ''
    this.#query = ''
    this.#writeText()
    this.#syncForm()
    if (this.#connected) this.#refresh()
  }

  /**
   * Replaces the values, keeping the cached label while the first one stays.
   * @param {string[]} values
   * @param {HTMLElement[]} options
   */
  #replaceValues(values, options) {
    const first = this.#values[0]
    this.#values = values
    const option = canonicalOptions(options).get(values[0] ?? '')
    if (option) this.#label = labelOf(option)
    else if (values[0] !== first) this.#label = ''
  }

  /** Brings the submitted value, restore state and validity up to date. */
  #syncForm() {
    const values = this.#values
    const name = this.getAttribute('name')
    /** @type {string | FormData | null} */
    let submitted = values[0] ?? null
    if (this.hasAttribute('multiple') && values.length) {
      // FormData entries carry their own name, so a nameless host submits none.
      submitted = name ? new FormData() : null
      if (name) for (const value of values) submitted?.append(name, value)
    }
    this.#internals.setFormValue(submitted, JSON.stringify(values))

    if (this.hasAttribute('required') && !values.length) {
      const input = this.#input
      this.#internals.setValidity(
        { valueMissing: true },
        getMissingMessage(),
        input && this.contains(input) ? input : undefined
      )
    } else {
      this.#internals.setValidity({})
    }
    this.#syncUserInvalid()
  }

  /** Stands in for `:user-invalid`, which never matches a form-associated host. */
  #syncUserInvalid() {
    const internals = this.#internals
    const invalid = this.#interacted && internals.willValidate && !internals.validity.valid
    syncCustomState(internals, 'user-invalid', invalid)
    if (!this.#connected || !this.#input) return
    if (invalid) this.#invalidity.set(this.#input, 'aria-invalid', 'true')
    else this.#invalidity.release(this.#input)
  }

  /** Mirrors disabling and `readonly` onto the host's controls. */
  #syncLocks() {
    if (!this.#connected) return
    const input = this.#input
    const disabled = this.matches(':disabled')
    const readOnly = this.hasAttribute('readonly')

    /** @type {Set<Element>} */
    const controls = new Set(this.querySelectorAll('button'))
    if (input) controls.add(input)
    for (const control of this.#controls) {
      if (!controls.has(control)) this.#disabling.release(control)
    }
    this.#controls = controls
    for (const control of controls) {
      if (disabled) this.#disabling.set(control, 'disabled', '')
      else this.#disabling.release(control)
    }
    if (input) {
      if (readOnly) this.#readOnly.set(input, 'readonly', '')
      else this.#readOnly.release(input)
    }
    if (disabled || readOnly) this.#popup.hide()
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
    if (input === this.#input && surface === this.#surface) {
      // Buttons may have been added or removed.
      this.#syncLocks()
      return
    }

    const signal = this.#lifecycle.rebind()
    if (this.#input && this.#input !== input) {
      this.#readOnly.release(this.#input)
      this.#invalidity.release(this.#input)
    }
    this.#input = input
    this.#surface = surface
    this.#syncLocks()
    this.#writeSelectedText()
    this.#reconcile()
    // The validation message is anchored to the current input.
    this.#syncForm()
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

  /** Writes the selected label into the input. With `multiple` it only filters. */
  #writeText() {
    const text = this.hasAttribute('multiple') ? '' : this.#label
    if (this.#input && this.#input.value !== text) this.#input.value = text
  }

  /** Writes the label of a selection, leaving the text alone without one. */
  #writeSelectedText() {
    this.#adopt(this.#findOptions())
    if (this.#values.length) this.#writeText()
  }

  /**
   * Takes the authored selection from options that have not been seen before,
   * without displacing an existing selection.
   * @param {HTMLElement[]} options
   */
  #adopt(options) {
    const multiple = this.hasAttribute('multiple')
    let adopted = false
    for (const option of options) {
      if (this.#seen.has(option)) continue
      this.#seen.add(option)
      const authored = this.#attributes.getBeforeBinding(option, 'aria-selected', {
        ignoreOwnChanges: true,
      })
      if (authored !== 'true' || !isEnabled(option)) continue
      const value = valueOf(option)
      if (multiple ? this.#values.includes(value) : this.#values.length) continue
      if (!this.#values.length) {
        this.#label = labelOf(canonicalOptions(options).get(value) ?? option)
      }
      this.#values.push(value)
      adopted = true
    }
    if (!adopted) return
    this.#writeText()
    this.#syncForm()
  }

  /** Brings the selection's label and `aria-selected` in line with the options. */
  #reconcile() {
    const options = this.#findOptions()
    this.#adopt(options)

    const canonical = canonicalOptions(options)
    const selected = canonical.get(this.#values[0] ?? '')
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
      const value = valueOf(option)
      const selected = canonical.get(value) === option && this.#values.includes(value)
      this.#attributes.set(option, 'aria-selected', String(selected))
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
   * Applies a user's change to the selection and reports it with one event.
   * @param {string[]} values
   * @param {object} [options]
   * @param {boolean} [options.close] Close the popup.
   * @param {boolean} [options.keepText] Leave the typed filter in place.
   */
  #commit(values, { close = false, keepText = false } = {}) {
    const changed =
      values.length !== this.#values.length ||
      values.some((value, index) => value !== this.#values[index])
    this.#replaceValues(values, this.#findOptions())
    if (changed) this.#interacted = true
    if (!keepText) {
      this.#query = ''
      this.#writeText()
    }
    this.#syncForm()
    this.#reconcile()
    if (close) this.#popup.hide()
    else this.#popup.refresh()
    if (changed) this.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /**
   * @param {string} value
   * @returns {string[]} The selection without `value`.
   */
  #without(value) {
    return this.#values.filter((entry) => entry !== value)
  }

  /** @param {HTMLElement} option */
  #choose(option) {
    if (this.#isLocked() || !isEnabled(option)) return
    const value = valueOf(option)
    if (!this.hasAttribute('multiple')) {
      this.#commit([value], { close: true })
      return
    }
    this.#commit(this.#values.includes(value) ? this.#without(value) : [...this.#values, value])
    // Clearing the filter can move the highlighted option out of view.
    this.#popup.highlight(this.#popup.highlighted)
  }
  #onInput() {
    if (this.#isLocked()) return
    this.#query = this.#input?.value ?? ''
    if (this.#popup.open) this.#popup.refresh()
    else this.#popup.show()
  }

  /** @param {KeyboardEvent} event */
  #onKeyDown(event) {
    if (event.defaultPrevented || event.isComposing || !this.#popup.current) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Backspace') {
      if (!this.hasAttribute('multiple') || this.#input?.value !== '' || this.#isLocked()) return
      this.#commit(this.#values.slice(0, -1))
      return
    }
    if (event.key !== 'Enter') return
    const option = this.#popup.highlighted
    if (option) {
      event.preventDefault()
      this.#choose(option)
    } else if (!this.#isLocked() && this.#isEmptied()) {
      // Implicit submission follows, and it sees the cleared value.
      this.#commit([], { close: true })
    }
  }

  /** Whether emptied text clears the value. With `multiple` it never does. */
  #isEmptied() {
    return !this.hasAttribute('multiple') && this.#input?.value === ''
  }

  /** @param {FocusEvent} event */
  #onFocusOut(event) {
    if (!this.isConnected || this.contains(/** @type {Node | null} */ (event.relatedTarget))) return
    if (this.#isLocked()) return
    if (this.#isEmptied()) this.#commit([], { close: true })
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
    if (!(source instanceof HTMLButtonElement)) return
    if (!this.contains(source) || this.#surface?.contains(source) || this.#isLocked()) return
    if (command === '--clear') {
      this.#commit([], { close: true })
      this.#input?.focus()
    } else if (command === '--deselect' && this.hasAttribute('multiple')) {
      // Before the event, on which the author may remove the focused chip.
      this.#input?.focus()
      this.#commit(this.#without(source.value), { keepText: true })
    }
  }
}
