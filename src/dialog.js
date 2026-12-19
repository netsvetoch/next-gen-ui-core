import {
  createLifecycleController,
  observeDirectChildren,
  syncCustomState,
} from './lifecycle.js'

/**
 * Autonomous custom element synchronizing read-only `open` and `:state(open)`
 * around a single direct native `<dialog>` child.
 */
export class NguiDialogElement extends HTMLElement {
  /** @type {ElementInternals} */
  #internals

  #lifecycle = createLifecycleController()

  /** @type {HTMLDialogElement | null} */
  #dialog = null

  constructor() {
    super()
    this.#internals = this.attachInternals()
  }

  /** @returns {boolean} */
  get open() {
    return Boolean(
      this.#dialog &&
        this.#dialog.parentElement === this &&
        this.#dialog.open
    )
  }

  connectedCallback() {
    this.#lifecycle.connect()
    this.#lifecycle.onDisconnect(
      observeDirectChildren(this, () => {
        this.#reconcile()
      })
    )
    this.#reconcile()
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    this.#dialog = null
    syncCustomState(this.#internals, 'open', false)
  }

  /** @returns {HTMLDialogElement | null} */
  #findDialog() {
    for (const child of this.children) {
      if (child instanceof HTMLDialogElement) {
        return child
      }
    }
    return null
  }

  #reconcile() {
    const nextDialog = this.#findDialog()
    if (nextDialog !== this.#dialog) {
      const signal = this.#lifecycle.rebind()
      this.#dialog = nextDialog
      if (nextDialog && signal) {
        const onStateEvent = () => this.#syncFrom(nextDialog)
        nextDialog.addEventListener('toggle', onStateEvent, { signal })
        nextDialog.addEventListener('close', onStateEvent, { signal })
      }
    }
    this.#sync()
  }

  /** @param {HTMLDialogElement} dialog */
  #syncFrom(dialog) {
    if (
      this.#dialog !== dialog ||
      !this.isConnected ||
      dialog.parentElement !== this
    ) {
      return
    }
    this.#sync()
  }

  #sync() {
    syncCustomState(this.#internals, 'open', this.open)
  }
}
