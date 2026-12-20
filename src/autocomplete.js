import { createMatcher, getOptions, labelOf, observeOptions } from './collection.js'
import { createLifecycleController, observeFormReset } from './lifecycle.js'
import { createPickerPopup } from './picker-popup.js'

/** Input types that accept the text the list is filtered by. */
const TEXT_TYPES = new Set(['text', 'search', 'email', 'tel', 'url'])

/** Text types with a selection, the only ones that can show an inline completion. */
const INLINE_TYPES = new Set(['text', 'search', 'tel', 'url'])

/**
 * @param {Element} option
 * @returns {string} The text that choosing the option writes into the input.
 */
const completionOf = (option) =>
  option.getAttribute('data-value') || (option.textContent ?? '').trim()

/**
 * Autonomous custom element enhancing one direct text-entry `input` and one
 * direct `popover="manual"` surface that is, or contains, a list of
 * suggestions. Choosing a suggestion writes its text into the input, and a
 * `button` invoking `--clear` on the input empties it.
 *
 * `mode` is `list` (default), `both`, `inline` or `none`: `list` and `both`
 * filter the suggestions by the typed text, and `both` and `inline` complete
 * it in the input. `open-on-click`, `auto-highlight` (or
 * `auto-highlight="always"`) and `submit-on-select` change how the popup opens,
 * what it highlights and what choosing does.
 *
 * The native input owns the value, so it submits, resets and validates it.
 */
export class NguiAutocompleteElement extends HTMLElement {
  static observedAttributes = ['mode']

  #lifecycle = createLifecycleController()
  #internals = this.attachInternals()

  /** @type {ReturnType<typeof createPickerPopup>} */
  #popup

  /** @type {HTMLInputElement | null} */
  #input = null

  /** The input's `type` when its semantics were last written. */
  #inputType = ''

  /** @type {HTMLElement | null} */
  #surface = null

  /** The typed text that filters the list. */
  #query = ''

  /** @type {{ typed: string, completed: string } | null} The last inline completion. */
  #completion = null

  /** @type {HTMLElement | null} The option highlighted by `auto-highlight`. */
  #autoHighlighted = null

  /** @type {{ lang: string | null | undefined, matches: (label: string, query: string) => boolean } | null} */
  #matcher = null

  /** @type {string | null} A chosen text whose `change` has already been reported. */
  #reported = null

  /** Whether the host is dispatching its own `input` event. */
  #reporting = false

  #connected = false

  constructor() {
    super()
    this.#popup = createPickerPopup(this, this.#internals, {
      getOptions,
      findParts: () => ({ input: this.#findInput(), surface: this.#findSurface() }),
      getAutocomplete: () => this.#mode(),
      opensOnClick: () => this.hasAttribute('open-on-click'),
      onClose: () => {
        this.#query = ''
      },
      onPointerLeave: () => {
        if (this.getAttribute('auto-highlight')?.toLowerCase() === 'always') this.#autoHighlight()
      },
    })
    this.#popup.filter((option) => this.#matches(option))
  }

  /** @returns {boolean} */
  get open() {
    return this.#popup.open
  }

  connectedCallback() {
    const connection = this.#lifecycle.connect()
    this.#connected = true

    const observer = new MutationObserver(() => this.#syncParts())
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributeFilter: ['type', 'popover'],
    })
    this.#lifecycle.onDisconnect(() => observer.disconnect())
    this.#lifecycle.onDisconnect(() => {
      this.#input = null
      this.#surface = null
      this.#completion = null
    })

    observeFormReset(
      this,
      () => (this.#input ? [this.#input] : []),
      () => {
        this.#completion = null
        this.#popup.hide()
      },
      connection
    )

    this.#syncParts()
  }

  disconnectedCallback() {
    this.#connected = false
    this.#lifecycle.disconnect()
  }

  attributeChangedCallback() {
    if (this.#connected) this.#popup.refresh()
  }

  /**
   * The mode the input can honor. An input type without a selection (`email`)
   * cannot show an inline completion, so `both` falls back to `list` and
   * `inline` to `none`, and `aria-autocomplete` reports that.
   * @returns {'list' | 'both' | 'inline' | 'none'}
   */
  #mode() {
    const mode = this.getAttribute('mode')?.toLowerCase()
    const requested = mode === 'both' || mode === 'inline' || mode === 'none' ? mode : 'list'
    if (this.#input && !INLINE_TYPES.has(this.#input.type)) {
      if (requested === 'both') return 'list'
      if (requested === 'inline') return 'none'
    }
    return requested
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

  /** Binds the input and surface whenever either of them changes. */
  #syncParts() {
    const input = this.#findInput()
    const surface = this.#findSurface()
    if (input === this.#input && surface === this.#surface) {
      // A type change can alter the effective mode without changing the parts.
      if (input && input.type !== this.#inputType) {
        this.#inputType = input.type
        this.#completion = null
        this.#popup.refresh()
      }
      return
    }

    const signal = this.#lifecycle.rebind()
    this.#input = input
    this.#inputType = input?.type ?? ''
    this.#surface = surface
    this.#query = ''
    this.#completion = null
    this.#reported = null
    if (!signal || !input || !surface) return

    this.addEventListener('change', (event) => this.#onChange(event), { capture: true, signal })

    input.addEventListener('keydown', (event) => this.#onKeyDown(event), { signal })
    input.addEventListener('input', (event) => this.#onInput(event), { signal })
    // A composition is completed once, when its text is final.
    input.addEventListener('compositionend', () => this.#complete(), { signal })
    input.addEventListener('command', (event) => this.#onCommand(event), { signal })
    surface.addEventListener('click', (event) => this.#onClick(event), { signal })
    this.addEventListener('pointerdown', (event) => this.#onPointerDown(event), { signal })

    const stopObserving = observeOptions(surface, () => {
      if (signal.aborted) return
      // Suggestions may arrive after the text that asked for them.
      const current = this.#popup.highlighted
      const follows = !current || current === this.#autoHighlighted
      this.#popup.refresh()
      if (follows && this.hasAttribute('auto-highlight')) this.#autoHighlight()
    })
    signal.addEventListener('abort', stopObserving, { once: true })

    this.#popup.attach(input, surface, signal)
  }

  /**
   * @param {HTMLElement} option
   * @returns {boolean} Whether the option stays visible.
   */
  #matches(option) {
    const mode = this.#mode()
    if (!this.#query || mode === 'inline' || mode === 'none') return true
    const lang = this.#lang()
    if (!this.#matcher || this.#matcher.lang !== lang) {
      this.#matcher = { lang, matches: createMatcher(lang) }
    }
    return this.#matcher.matches(labelOf(option), this.#query)
  }

  #lang() {
    return this.closest('[lang]')?.getAttribute('lang')
  }

  /** Whether the user may not change the text. */
  #isLocked() {
    const input = this.#input
    return !input || input.matches(':disabled') || input.readOnly
  }

  #autoHighlight() {
    this.#popup.highlightFirst()
    this.#autoHighlighted = this.#popup.highlighted
  }

  /** @param {Event} event */
  #onInput(event) {
    const input = this.#input
    if (this.#reporting || !input || this.#isLocked()) return
    const { inputType = '', isComposing, data } = /** @type {InputEvent} */ (event)
    this.#reported = null

    const previous = this.#completion
    this.#completion = null
    // Replacing or deleting the added part keeps the typed text in its own case.
    const added = data ?? ''
    if (previous && input.value === previous.completed.slice(0, previous.typed.length) + added) {
      input.value = previous.typed + added
    }

    this.#query = input.value
    if (this.#popup.open) this.#popup.refresh()
    else this.#popup.show()
    if (this.hasAttribute('auto-highlight')) this.#autoHighlight()
    if (inputType.startsWith('insert') && !isComposing) this.#complete()
  }

  /**
   * Adds the rest of the first suggestion that starts with the typed text, selected.
   * Only suggestions the user can see and choose are eligible: an option that is
   * disabled, hidden by the filter or hidden by the author is never completed.
   * The completed text is what the user sees, so it takes precedence over the
   * automatic highlight, which moves to the completed option so that Enter
   * chooses what the input shows. A highlight the user moved is left alone.
   */
  #complete() {
    const input = this.#input
    const mode = this.#mode()
    if (!input || this.#isLocked() || (mode !== 'both' && mode !== 'inline')) return
    const typed = input.value
    // Only the caret at the end of the text can take an added part.
    if (!typed || input.selectionStart !== typed.length) return

    const startsWith = createMatcher(this.#lang(), 'starts-with')
    const list = this.#surface?.matches('[role="listbox"]')
      ? this.#surface
      : this.#surface?.querySelector('[role="listbox"]')
    const option = (list ? getOptions(list) : []).find(
      (candidate) =>
        candidate.getAttribute('aria-disabled') !== 'true' &&
        !candidate.closest('[hidden]') &&
        startsWith(completionOf(candidate), typed)
    )
    if (!option) return
    const completed = completionOf(option).normalize()
    input.value = completed
    input.setSelectionRange(typed.normalize().length, completed.length)
    this.#completion = { typed, completed }

    if (this.hasAttribute('auto-highlight') && this.#popup.open) {
      const current = this.#popup.highlighted
      if (!current || current === this.#autoHighlighted) {
        this.#popup.highlight(option)
        this.#autoHighlighted = option
      }
    }
  }

  /**
   * A script write leaves an edited input due to fire its own `change` when
   * focus leaves. That one repeats the choice already reported, so it stops here.
   * Capturing listeners above the host run first and still see it.
   * @param {Event} event
   */
  #onChange(event) {
    const input = this.#input
    if (!event.isTrusted || event.target !== input || input?.value !== this.#reported) return
    this.#reported = null
    event.stopImmediatePropagation()
  }

  /**
   * Writes a user's choice and reports it as the input's own events.
   * @param {string} text
   */
  #write(text) {
    const input = /** @type {HTMLInputElement} */ (this.#input)
    this.#completion = null
    input.value = text
    // The input sanitizes what it is given, so compare and count what it kept.
    const { value } = input
    this.#reported = value
    if (input.selectionStart !== null) input.setSelectionRange(value.length, value.length)
    this.#popup.hide()
    this.#reporting = true
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    this.#reporting = false
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /** @param {HTMLElement} option */
  #choose(option) {
    if (this.#isLocked() || option.getAttribute('aria-disabled') === 'true') return
    const form = this.#input?.form
    this.#write(completionOf(option))
    if (this.hasAttribute('submit-on-select')) form?.requestSubmit()
  }

  /** @param {KeyboardEvent} event */
  #onKeyDown(event) {
    if (event.defaultPrevented || event.isComposing || event.key !== 'Enter') return
    if (!this.#popup.current) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const option = this.#popup.highlighted
    if (!option) return
    event.preventDefault()
    this.#choose(option)
  }

  /** @param {MouseEvent} event */
  #onClick(event) {
    if (event.defaultPrevented) return
    const option = this.#popup.optionFrom(event.target)
    if (option) this.#choose(option)
  }

  /**
   * Keeps focus in the input while its clear button is pressed. Leaving would
   * fire a `change` for the text that is about to be cleared.
   * @param {PointerEvent} event
   */
  #onPointerDown(event) {
    const button = event.target instanceof Element ? event.target.closest('button') : null
    if (
      button?.getAttribute('command') === '--clear' &&
      button.getAttribute('commandfor') === this.#input?.id
    ) {
      event.preventDefault()
    }
  }

  /** @param {Event} event */
  #onCommand(event) {
    const { command, source } = /** @type {Event & { command?: string, source?: Element | null }} */ (
      event
    )
    if (command !== '--clear' || !(source instanceof HTMLButtonElement)) return
    if (!this.contains(source) || this.#surface?.contains(source) || this.#isLocked()) return
    this.#input?.focus()
    if (this.#input?.value) this.#write('')
    else this.#popup.hide()
  }
}
