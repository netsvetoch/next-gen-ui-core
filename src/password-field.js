import {
  createAttributeTracker,
  createLifecycleController,
  syncCustomState,
  toggleAttributeIfChanged,
} from './lifecycle.js'

const TOGGLE_COMMAND = '--toggle-reveal'

/**
 * Autonomous custom element enhancing one direct `input type="password"` with
 * an `id`. Direct `button type="button"` children invoking `--toggle-reveal`
 * on that input switch it between hidden and revealed. The input is hidden
 * again on the form's `submit` and `reset` events, and whenever the host lets go
 * of it. `form.submit()` fires no `submit` event: set `revealed = false` before
 * calling it, or call `form.requestSubmit()`.
 */
export class NguiPasswordFieldElement extends HTMLElement {
  static observedAttributes = ['disabled']

  /** @type {ElementInternals} */
  #internals

  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {HTMLInputElement | null} */
  #input = null

  /** @type {Set<HTMLButtonElement>} */
  #toggles = new Set()

  #revealed = false

  constructor() {
    super()
    this.#internals = this.attachInternals()
  }

  /** @returns {boolean} */
  get revealed() {
    // The input may have left the host before the observer has run.
    return this.#revealed && (!this.#input || this.#input.parentElement === this)
  }

  /** @param {boolean} value */
  set revealed(value) {
    // Bind a just-replaced input first, so the write applies to it.
    if (this.#lifecycle.signal) this.#reconcile()
    this.#revealed = Boolean(value)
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
    // Replay pre-upgrade writes, which shadow the accessors.
    for (const property of /** @type {const} */ (['revealed', 'disabled'])) {
      if (!Object.hasOwn(this, property)) continue
      const value = this[property]
      if (Reflect.deleteProperty(this, property)) this[property] = value
    }

    const connectionSignal = this.#lifecycle.connect()

    // A form and its controls share a tree, and capturing on its root also sees
    // events whose propagation is stopped at or below the form. Hiding here
    // happens before the form submits, whether or not submission is canceled.
    const hideForOwner = (/** @type {Event} */ event) => {
      if (this.#ownedInput()?.form === event.target) this.#setByUser(false)
    }
    const root = this.getRootNode()
    for (const type of ['submit', 'reset']) {
      root.addEventListener(type, hideForOwner, {
        capture: true,
        signal: connectionSignal,
      })
    }

    const observer = new MutationObserver((records) => {
      if (records.some((record) => record.type === 'childList')) observeChildren()
      // An author putting the type back to password hides the input.
      const input = this.#ownedInput()
      if (
        input?.type === 'password' &&
        records.some((record) => record.target === input && record.attributeName === 'type')
      ) {
        this.#revealed = false
      }
      this.#reconcile()
    })
    const observeChildren = () => {
      observer.disconnect()
      observer.observe(this, { childList: true })
      for (const child of this.children) {
        if (child instanceof HTMLInputElement) {
          observer.observe(child, { attributeFilter: ['type', 'id', 'disabled'] })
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
    if (this.#input) this.#attributes.release(this.#input)
    this.#input = null
    for (const toggle of this.#toggles) this.#attributes.release(toggle)
    this.#toggles.clear()
    this.#revealed = false
    syncCustomState(this.#internals, 'revealed', false)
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

  /** @returns {HTMLInputElement | null} */
  #findInput() {
    for (const child of this.children) {
      if (!(child instanceof HTMLInputElement) || !child.id) continue
      // A revealed input is still a password input.
      const type = this.#attributes.getBeforeBinding(child, 'type', {
        ignoreOwnChanges: true,
      })
      if (type?.toLowerCase() === 'password') return child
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
      // A replacement starts hidden. A write made before any input is kept.
      if (this.#input) {
        this.#attributes.release(this.#input)
        this.#revealed = false
      }
      const signal = this.#lifecycle.rebind()
      this.#input = nextInput
      if (nextInput && signal) {
        nextInput.addEventListener('command', (event) => this.#onCommand(event), {
          signal,
        })
      }
    }
    this.#sync()
  }

  /** @param {Event} event */
  #onCommand(event) {
    const { command, source } = /** @type {Event & { command?: string, source?: Element | null }} */ (
      event
    )
    const input = this.#ownedInput()
    if (
      command !== TOGGLE_COMMAND ||
      !input ||
      event.target !== input ||
      !(source instanceof HTMLButtonElement) ||
      source.parentElement !== this ||
      source.type !== 'button'
    ) {
      return
    }
    this.#setByUser(!this.#revealed)
  }

  /**
   * Changes visibility for a user action and reports an actual change.
   * @param {boolean} value
   */
  #setByUser(value) {
    if (this.#revealed === value) return
    this.#revealed = value
    this.#sync()
    this.dispatchEvent(new Event('revealchange', { bubbles: true }))
  }

  #sync() {
    const input = this.#ownedInput()
    syncCustomState(this.#internals, 'revealed', this.revealed)

    const toggles = new Set()
    for (const child of this.children) {
      if (
        input &&
        child instanceof HTMLButtonElement &&
        child.type === 'button' &&
        child.getAttribute('command') === TOGGLE_COMMAND &&
        child.getAttribute('commandfor') === input.id
      ) {
        toggles.add(child)
      }
    }
    for (const toggle of this.#toggles) {
      if (!toggles.has(toggle)) this.#attributes.release(toggle)
    }
    this.#toggles = toggles

    if (!input) return
    this.#syncType(input)
    this.#syncDisabled(input)
    for (const toggle of toggles) {
      this.#attributes.set(toggle, 'aria-pressed', String(this.#revealed))
      this.#attributes.set(toggle, 'aria-controls', input.id)
      this.#syncDisabled(toggle)
    }
  }

  /** @param {HTMLInputElement} input */
  #syncType(input) {
    const current = input.getAttribute('type')
    const next = this.#revealed
      ? 'text'
      : this.#attributes.getBeforeBinding(input, 'type', { ignoreOwnChanges: true })
    const { selectionStart, selectionEnd, selectionDirection } = input
    this.#attributes.set(input, 'type', next)
    if (current !== next && selectionStart !== null && selectionEnd !== null) {
      input.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined)
    }
  }

  /** @param {HTMLInputElement | HTMLButtonElement} control */
  #syncDisabled(control) {
    if (this.disabled) {
      this.#attributes.set(control, 'disabled', '', { defaultOnly: true })
    } else {
      const authored = this.#attributes.getBeforeBinding(control, 'disabled', {
        ignoreOwnChanges: true,
      })
      this.#attributes.set(control, 'disabled', authored)
    }
  }
}
