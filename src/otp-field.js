import {
  createAttributeTracker,
  createLifecycleController,
  observeFormReset,
  syncCustomState,
} from './lifecycle.js'

/** Input types with a selection, which filtering needs. */
const TEXT_TYPES = new Set(['text', 'password', 'tel', 'search', 'url'])

/** Edits whose text is filtered before it reaches the value. */
const INSERT_TYPES = new Set([
  'insertText',
  'insertFromPaste',
  'insertFromDrop',
  'insertReplacementText',
])

/** Per `validation` value: the allowed characters and the default input mode. */
const VALIDATIONS = {
  numeric: { characters: '[0-9]', inputMode: 'numeric' },
  alpha: { characters: '[A-Za-z]', inputMode: 'text' },
  alphanumeric: { characters: '[A-Za-z0-9]', inputMode: 'text' },
  none: { characters: null, inputMode: null },
}

const SEPARATORS = /[\s\p{Pd}]/u

/**
 * Autonomous custom element enhancing one direct text-entry `input` for a
 * one-time code of `length` characters. `validation` (`numeric`, `alpha`,
 * `alphanumeric` or `none`) filters typed, pasted and autofilled text.
 *
 * A full code matches `:state(complete)`. When user input completes it, the
 * host dispatches `complete` and, with `auto-submit`, requests submission of
 * the owning form. Script writes of the value are not filtered or announced,
 * and are picked up at the next focus, input or reset.
 *
 * The element children of a direct `[data-otp-slots][aria-hidden="true"]`
 * child mirror the value: each gets its character ("•" for a password input),
 * `data-filled`, and `data-active` when it is at the caret of the focused
 * input. The container is also made `inert`, so no slot can take focus.
 */
export class NguiOtpFieldElement extends HTMLElement {
  static observedAttributes = ['length', 'validation']

  #internals = this.attachInternals()
  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {HTMLInputElement | null} */
  #input = null

  /**
   * The text written into each mirrored slot.
   * @type {Map<Element, string>}
   */
  #slots = new Map()

  /**
   * The slot container, held inert while it mirrors.
   * @type {Element | null}
   */
  #container = null

  /** The value before the current edit. */
  #last = ''

  /** The value before the current composition, which `#last` moves past. */
  #beforeComposition = ''

  /**
   * The selection the current composition replaces.
   * @type {[number | null, number | null]}
   */
  #selectionBeforeComposition = [null, null]

  /** Set while the host edits the input: whether its `input` event is heard. */
  #editing = /** @type {'report' | 'swallow' | null} */ (null)

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #announcement

  connectedCallback() {
    const signal = this.#lifecycle.connect()
    observeFormReset(
      this,
      () => (this.#input ? [this.#input] : []),
      () => this.#remember(),
      signal
    )

    // Bubbling runs after the input's own listeners, which may cancel the edit.
    this.addEventListener('beforeinput', (event) => this.#onBeforeInput(event), { signal })
    this.addEventListener('input', (event) => this.#onInput(event), { capture: true, signal })
    for (const type of ['focus', 'compositionstart']) {
      this.addEventListener(
        type,
        (event) => {
          const input = this.#ownedInput()
          if (!input || event.target !== input) return
          this.#remember()
          if (type !== 'compositionstart') return
          this.#beforeComposition = this.#last
          this.#selectionBeforeComposition = [input.selectionStart, input.selectionEnd]
        },
        { capture: true, signal }
      )
    }
    this.addEventListener('compositionend', (event) => this.#onCompositionEnd(event), { signal })
    // Caret and focus moves; the other events cover a missed `selectionchange`.
    for (const type of ['selectionchange', 'keyup', 'pointerup', 'focus', 'blur']) {
      this.addEventListener(
        type,
        (event) => {
          if (event.target === this.#ownedInput()) this.#mirror()
        },
        { capture: true, signal }
      )
    }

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
              'value',
              'maxlength',
              'minlength',
              'pattern',
              'inputmode',
              'autocomplete',
            ],
          })
        } else {
          // A slot container, or a child about to become one.
          observer.observe(child, {
            childList: true,
            attributeFilter: ['data-otp-slots', 'aria-hidden', 'inert'],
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
    clearTimeout(this.#announcement)
    if (this.#input) this.#attributes.release(this.#input)
    this.#input = null
    this.#mirror()
    syncCustomState(this.#internals, 'complete', false)
  }

  attributeChangedCallback() {
    this.#sync()
  }

  /** @returns {number | null} */
  get #length() {
    const length = Number(this.getAttribute('length'))
    return Number.isInteger(length) && length > 0 ? length : null
  }

  get #validation() {
    const name = this.getAttribute('validation')?.toLowerCase() ?? ''
    return Object.hasOwn(VALIDATIONS, name)
      ? VALIDATIONS[/** @type {keyof typeof VALIDATIONS} */ (name)]
      : VALIDATIONS.numeric
  }

  /** @returns {HTMLInputElement | null} */
  #findInput() {
    for (const child of this.children) {
      if (child instanceof HTMLInputElement && TEXT_TYPES.has(child.type)) return child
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
      if (this.#input) this.#attributes.release(this.#input)
      clearTimeout(this.#announcement)
      this.#input = nextInput
      this.#last = nextInput?.value ?? ''
    }
    this.#sync()
  }

  #remember() {
    this.#last = this.#ownedInput()?.value ?? ''
    this.#sync()
  }

  #sync() {
    const input = this.#ownedInput()
    const length = this.#length
    syncCustomState(this.#internals, 'complete', input !== null && input.value.length === length)
    this.#mirror()
    if (!input) return

    const { characters, inputMode } = this.#validation
    for (const name of ['maxlength', 'minlength']) {
      const value =
        length === null
          ? this.#attributes.getBeforeBinding(input, name, { ignoreOwnChanges: true })
          : String(length)
      this.#attributes.set(input, name, value)
    }
    const defaults = {
      autocomplete: 'one-time-code',
      inputmode: inputMode,
      pattern: characters && length !== null ? `${characters}{${length}}` : null,
    }
    for (const [name, value] of Object.entries(defaults)) {
      this.#attributes.set(input, name, value, { defaultOnly: true })
    }
  }

  /**
   * Writes the value into the slots of an inert container, and releases slots
   * and containers that no longer mirror it because they or the input are gone.
   */
  #mirror() {
    const input = this.#ownedInput()
    const container = input
      ? this.querySelector(':scope > [data-otp-slots][aria-hidden="true"]')
      : null
    const slots = Array.from(container?.children ?? [])

    if (this.#container && this.#container !== container) {
      this.#attributes.release(this.#container)
    }
    this.#container = container
    // `aria-hidden` alone leaves focusable slots and descendants reachable.
    if (container) this.#attributes.set(container, 'inert', '', { defaultOnly: true })

    for (const [slot, text] of this.#slots) {
      if (slots.includes(slot)) continue
      // Text written by someone else since is not ours to clear.
      if (text && slot.textContent === text) slot.textContent = ''
      this.#attributes.release(slot)
      this.#slots.delete(slot)
    }
    if (!input) return

    const characters = Array.from(input.value)
    const caret = input.matches(':focus') ? input.selectionStart : null
    slots.forEach((slot, index) => {
      const character = characters[index] ?? ''
      const text = character && input.type === 'password' ? '•' : character
      if (slot.textContent !== text) slot.textContent = text
      this.#slots.set(slot, text)
      this.#attributes.set(slot, 'data-filled', character ? '' : null)
      this.#attributes.set(slot, 'data-active', index === caret ? '' : null)
    })
  }

  /**
   * Drops separators, disallowed characters and whatever does not fit.
   * @param {string} text
   * @param {number} [room] Available UTF-16 code units, as `maxlength` counts.
   */
  #filter(text, room = this.#length ?? Infinity) {
    const { characters } = this.#validation
    const allowed = characters ? new RegExp(characters) : null
    let result = ''
    for (const character of text) {
      if (SEPARATORS.test(character) || (allowed && !allowed.test(character))) continue
      if (result.length + character.length > room) break
      result += character
    }
    return result
  }

  /** @param {Event} event */
  #onBeforeInput(event) {
    const input = this.#ownedInput()
    const { inputType, isComposing, data, dataTransfer } = /** @type {InputEvent} */ (event)
    if (!input || event.target !== input || isComposing) return
    this.#last = input.value
    if (!INSERT_TYPES.has(inputType) || !event.cancelable || event.defaultPrevented) return

    event.preventDefault()
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? start
    const length = this.#length
    const wasComplete = input.value.length === length
    const room = length === null ? Infinity : length - (input.value.length - (end - start))
    const text = this.#filter(data ?? dataTransfer?.getData('text/plain') ?? '', room)
    if (!text) return

    this.#edit(input, 'report', text)
    if (!wasComplete) this.#announce()
  }

  /**
   * Replaces the selection as a user edit, which keeps undo history and the
   * native `change` event, unlike writing the value.
   * @param {HTMLInputElement} input
   * @param {'report' | 'swallow'} mode
   * @param {string} text
   */
  #edit(input, mode, text) {
    const root = /** @type {Document | ShadowRoot} */ (input.getRootNode())
    // The command edits whatever is focused.
    if (root.activeElement !== input) input.focus()
    this.#editing = mode
    if (text) this.ownerDocument.execCommand('insertText', false, text)
    else this.ownerDocument.execCommand('delete')
    this.#editing = null
  }

  /**
   * Filters edits that could not be canceled, such as autofill and composition.
   * @param {Event} event
   */
  #onInput(event) {
    const input = this.#ownedInput()
    if (!input || event.target !== input) return
    if (this.#editing) {
      if (this.#editing === 'swallow') event.stopImmediatePropagation()
      else this.#remember()
      return
    }

    const { inputType, isComposing } = /** @type {InputEvent} */ (event)
    const raw = input.value
    const next = this.#filter(raw)
    const wasComplete = this.#last.length === this.#length
    if (raw !== next) {
      // Rewriting would end the composition, so hide it until it is over.
      if (isComposing) {
        event.stopImmediatePropagation()
        this.#sync()
        return
      }
      const caret = this.#filter(raw.slice(0, input.selectionEnd ?? raw.length)).length
      const rejected = !inputType?.startsWith('delete') && (next === '' || next === this.#last)
      input.value = rejected ? this.#last : next
      input.setSelectionRange(caret, caret)
      if (rejected) {
        event.stopImmediatePropagation()
        this.#sync()
        return
      }
    }
    this.#remember()
    // Composing text can still change, so `compositionend` announces it.
    // Otherwise let the other `input` and `change` listeners run first.
    if (!isComposing && !wasComplete) {
      clearTimeout(this.#announcement)
      this.#announcement = setTimeout(() => this.#announce(), 0)
    }
  }

  /**
   * Filters the composed text, then announces a code the composition completed.
   * @param {Event} event
   */
  #onCompositionEnd(event) {
    const input = this.#ownedInput()
    if (!input || event.target !== input) return
    const raw = input.value
    const next = this.#filter(raw)
    const before = this.#beforeComposition

    if (raw !== next) {
      const { data } = /** @type {CompositionEvent} */ (event)
      // Nothing composed survives, so what it replaced comes back, still selected.
      const rejected = next === '' || (data !== '' && this.#filter(data, Infinity) === '')
      const value = rejected ? before : next
      const caret = this.#filter(raw.slice(0, input.selectionEnd ?? raw.length)).length
      const [start, end] = rejected ? this.#selectionBeforeComposition : [caret, caret]
      input.select()
      // Listeners need no event for a value they have already heard.
      this.#edit(input, value === this.#last ? 'swallow' : 'report', value)
      input.setSelectionRange(start, end)
      this.#sync()
    }
    if (before.length !== this.#length) this.#announce()
  }

  /** Reports a code that user input has just completed. */
  #announce() {
    const input = this.#ownedInput()
    if (!input || input.value.length !== this.#length) return
    this.dispatchEvent(new Event('complete', { bubbles: true }))
    if (this.hasAttribute('auto-submit')) input.form?.requestSubmit()
  }
}
