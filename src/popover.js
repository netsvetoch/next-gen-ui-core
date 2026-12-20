import {
  createLifecycleController,
  observeDirectChildren,
  setAttributeIfChanged,
  syncCustomState,
} from './lifecycle.js'

const CHILD_ATTRIBUTE_FILTER = ['id', 'popover', 'command', 'commandfor', 'type']

/**
 * Checks whether a direct child button is a valid `command="toggle-popover"`
 * invoker pointing to the given direct popover surface.
 * @param {Element} element
 * @param {HTMLElement} surface
 * @returns {element is HTMLButtonElement}
 */
function isMatchingTrigger(element, surface) {
  if (
    !(element instanceof HTMLButtonElement) ||
    element.getAttribute('type')?.toLowerCase() !== 'button'
  ) {
    return false
  }
  if (element.getAttribute('command')?.toLowerCase() !== 'toggle-popover') {
    return false
  }
  const invoker = /** @type {HTMLButtonElement & { commandForElement?: Element | null }} */ (
    element
  )
  return invoker.commandForElement === surface
}

/**
 * Checks whether a direct child element is a native auto popover surface.
 * @param {Element} element
 * @returns {element is HTMLElement}
 */
function isAutoPopover(element) {
  return element instanceof HTMLElement && element.popover === 'auto'
}

/**
 * Returns whether the given surface currently matches `:popover-open`.
 * @param {HTMLElement} surface
 * @returns {boolean}
 */
function isPopoverOpen(surface) {
  return surface.matches(':popover-open')
}

/**
 * Autonomous custom element synchronizing read-only `open`, `:state(open)`, and
 * the paired trigger's `aria-expanded` around a direct native `popover="auto"`
 * surface and `command="toggle-popover"` button.
 */
export class NguiPopoverElement extends HTMLElement {
  /** @type {ElementInternals} */
  #internals

  #lifecycle = createLifecycleController()

  /** @type {HTMLElement | null} */
  #surface = null

  /** @type {HTMLButtonElement | null} */
  #trigger = null

  /** @type {WeakSet<HTMLButtonElement>} */
  #ownedAriaExpanded = new WeakSet()

  /** @type {MutationObserver | null} */
  #attributeObserver = null

  #listenersBound = false

  constructor() {
    super()
    this.#internals = this.attachInternals()
  }

  /** @returns {boolean} */
  get open() {
    return Boolean(
      this.#surface &&
        this.#surface.parentElement === this &&
        isPopoverOpen(this.#surface)
    )
  }

  connectedCallback() {
    this.#lifecycle.connect()
    this.#listenersBound = false
    this.#attributeObserver = new MutationObserver(() => {
      this.#reconcile()
    })
    this.#lifecycle.onDisconnect(
      observeDirectChildren(this, () => {
        this.#reconcile()
      })
    )
    this.#lifecycle.onDisconnect(() => {
      this.#attributeObserver?.disconnect()
      this.#attributeObserver = null
    })
    this.#reconcile()
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    this.#listenersBound = false
    this.#releaseTrigger(this.#trigger)
    this.#trigger = null
    this.#surface = null
    syncCustomState(this.#internals, 'open', false)
  }

  /** @returns {HTMLElement | null} */
  #findSurface() {
    for (const child of this.children) {
      if (isAutoPopover(child)) {
        return child
      }
    }
    return null
  }

  /**
   * @param {HTMLElement | null} surface
   * @returns {HTMLButtonElement | null}
   */
  #findTrigger(surface) {
    if (!surface) return null
    for (const child of this.children) {
      if (isMatchingTrigger(child, surface)) {
        return child
      }
    }
    return null
  }

  #observeChildAttributes() {
    if (!this.#attributeObserver) return
    this.#attributeObserver.disconnect()
    for (const child of this.children) {
      if (child instanceof HTMLElement) {
        this.#attributeObserver.observe(child, {
          attributes: true,
          attributeFilter: CHILD_ATTRIBUTE_FILTER,
        })
      }
    }
  }

  /** @param {HTMLButtonElement | null} previousTrigger */
  #releaseTrigger(previousTrigger) {
    if (previousTrigger && this.#ownedAriaExpanded.has(previousTrigger)) {
      previousTrigger.removeAttribute('aria-expanded')
      this.#ownedAriaExpanded.delete(previousTrigger)
    }
  }

  #reconcile() {
    this.#observeChildAttributes()

    const nextSurface = this.#findSurface()
    const nextTrigger = this.#findTrigger(nextSurface)

    if (nextTrigger !== this.#trigger) {
      this.#releaseTrigger(this.#trigger)
      this.#trigger = nextTrigger
      if (nextTrigger && !nextTrigger.hasAttribute('aria-expanded')) {
        this.#ownedAriaExpanded.add(nextTrigger)
      }
    }

    if (nextSurface !== this.#surface || (nextSurface && !this.#listenersBound)) {
      const signal = this.#lifecycle.rebind()
      this.#surface = nextSurface
      this.#listenersBound = false
      if (nextSurface && signal) {
        nextSurface.addEventListener(
          'beforetoggle',
          (event) => this.#syncBeforeClose(nextSurface, event),
          { signal }
        )
        nextSurface.addEventListener(
          'toggle',
          () => this.#syncFrom(nextSurface),
          { signal }
        )
        this.#listenersBound = true
      }
    }

    this.#sync()
  }

  /**
   * Synchronize closed state before native focus restoration runs so screen
   * readers do not announce stale `aria-expanded="true"` when Escape returns
   * focus to the invoker. The subsequent `toggle` event reconciles final state.
   * @param {HTMLElement} surface
   * @param {Event} event
   */
  #syncBeforeClose(surface, event) {
    if (
      this.#surface !== surface ||
      !this.isConnected ||
      surface.parentElement !== this
    ) {
      return
    }
    const toggleEvent = /** @type {ToggleEvent} */ (event)
    if (toggleEvent.newState !== 'closed') {
      return
    }
    syncCustomState(this.#internals, 'open', false)
    if (this.#trigger && this.#trigger.parentElement === this) {
      setAttributeIfChanged(this.#trigger, 'aria-expanded', 'false')
    }
  }

  /** @param {HTMLElement} surface */
  #syncFrom(surface) {
    if (
      this.#surface !== surface ||
      !this.isConnected ||
      surface.parentElement !== this
    ) {
      return
    }
    this.#sync()
  }

  #sync() {
    const open = this.open
    syncCustomState(this.#internals, 'open', open)
    if (this.#trigger && this.#trigger.parentElement === this) {
      setAttributeIfChanged(this.#trigger, 'aria-expanded', open ? 'true' : 'false')
    }
  }
}
