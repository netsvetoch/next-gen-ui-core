import {
  createLifecycleController,
  observeDirectChildren,
  setAttributeIfChanged,
  syncCustomState,
} from './lifecycle.js'

const CHILD_ATTRIBUTE_FILTER = [
  'id',
  'popover',
  'interestfor',
  'type',
  'href',
  'role',
  'aria-describedby',
]

/**
 * Checks whether a direct child element is a valid interest invoker trigger
 * (`button[type="button"]` or `a[href]`) targeting the given hint surface.
 * @param {Element} element
 * @param {HTMLElement} surface
 * @returns {element is HTMLButtonElement | HTMLAnchorElement}
 */
function isMatchingTrigger(element, surface) {
  const isButton =
    element instanceof HTMLButtonElement &&
    element.getAttribute('type')?.toLowerCase() === 'button'
  const isLink = element instanceof HTMLAnchorElement && element.hasAttribute('href')
  if (!isButton && !isLink) {
    return false
  }
  const invoker = /** @type {HTMLElement & { interestForElement?: Element | null }} */ (
    element
  )
  return invoker.interestForElement === surface
}

/**
 * Checks whether a direct child element is a native hint popover surface.
 * @param {Element} element
 * @returns {element is HTMLElement}
 */
function isHintPopover(element) {
  return element instanceof HTMLElement && element.popover === 'hint'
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
 * Splits a space-separated IDREF list into non-empty tokens.
 * @param {string | null} value
 * @returns {string[]}
 */
function splitTokens(value) {
  if (!value) return []
  return value.trim().split(/\s+/).filter(Boolean)
}

/**
 * Autonomous custom element synchronizing read-only `open`, `:state(open)`,
 * `role="tooltip"`, and a deduplicated `aria-describedby` reference around a
 * direct native `popover="hint"` surface and paired `interestfor` button or link.
 */
export class NguiTooltipElement extends HTMLElement {
  /** @type {ElementInternals} */
  #internals

  #lifecycle = createLifecycleController()

  /** @type {HTMLElement | null} */
  #surface = null

  /** @type {HTMLButtonElement | HTMLAnchorElement | null} */
  #trigger = null

  /** @type {WeakMap<HTMLElement, string>} */
  #ownedDescriptionToken = new WeakMap()

  /** @type {WeakSet<HTMLElement>} */
  #ownedRole = new WeakSet()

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
    this.#releaseDescription(this.#trigger)
    this.#trigger = null
    this.#listenersBound = false
    syncCustomState(this.#internals, 'open', false)
  }

  /** @returns {HTMLElement | null} */
  #findSurface() {
    for (const child of this.children) {
      if (isHintPopover(child)) {
        return child
      }
    }
    return null
  }

  /**
   * @param {HTMLElement | null} surface
   * @returns {HTMLButtonElement | HTMLAnchorElement | null}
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

  /** @param {HTMLElement | null} previousSurface */
  #releaseRole(previousSurface) {
    if (previousSurface && this.#ownedRole.has(previousSurface)) {
      if (previousSurface.getAttribute('role') === 'tooltip') {
        previousSurface.removeAttribute('role')
      }
      this.#ownedRole.delete(previousSurface)
    }
  }

  /** @param {HTMLElement | null} previousTrigger */
  #releaseDescription(previousTrigger) {
    if (!previousTrigger) return
    const ownedToken = this.#ownedDescriptionToken.get(previousTrigger)
    if (!ownedToken) return
    this.#ownedDescriptionToken.delete(previousTrigger)
    const remaining = splitTokens(
      previousTrigger.getAttribute('aria-describedby')
    ).filter((token) => token !== ownedToken)
    if (remaining.length > 0) {
      setAttributeIfChanged(
        previousTrigger,
        'aria-describedby',
        remaining.join(' ')
      )
    } else if (previousTrigger.hasAttribute('aria-describedby')) {
      previousTrigger.removeAttribute('aria-describedby')
    }
  }

  /** @param {HTMLElement} surface */
  #syncRole(surface) {
    if (!surface.hasAttribute('role')) {
      this.#ownedRole.add(surface)
      setAttributeIfChanged(surface, 'role', 'tooltip')
    }
  }

  /**
   * @param {HTMLButtonElement | HTMLAnchorElement} trigger
   * @param {HTMLElement | null} surface
   */
  #syncDescription(trigger, surface) {
    const nextToken = surface && surface.id ? surface.id : ''
    const ownedToken = this.#ownedDescriptionToken.get(trigger) ?? null

    if (ownedToken && ownedToken !== nextToken) {
      this.#releaseDescription(trigger)
    }

    if (!nextToken) return

    const tokens = splitTokens(trigger.getAttribute('aria-describedby'))
    if (!tokens.includes(nextToken)) {
      tokens.push(nextToken)
      this.#ownedDescriptionToken.set(trigger, nextToken)
      setAttributeIfChanged(trigger, 'aria-describedby', tokens.join(' '))
    }
  }

  #reconcile() {
    this.#observeChildAttributes()

    const nextSurface = this.#findSurface()
    const nextTrigger = this.#findTrigger(nextSurface)

    if (nextTrigger !== this.#trigger) {
      this.#releaseDescription(this.#trigger)
      this.#trigger = nextTrigger
    }

    if (nextSurface !== this.#surface || (nextSurface && !this.#listenersBound)) {
      if (nextSurface !== this.#surface) {
        this.#releaseRole(this.#surface)
      }
      const signal = this.#lifecycle.rebind()
      this.#surface = nextSurface
      this.#listenersBound = false
      if (nextSurface && signal) {
        nextSurface.addEventListener(
          'toggle',
          () => this.#syncFrom(nextSurface),
          { signal }
        )
        this.#listenersBound = true
      }
    }

    if (this.#surface && this.#surface.parentElement === this) {
      this.#syncRole(this.#surface)
    }

    if (this.#trigger && this.#trigger.parentElement === this) {
      this.#syncDescription(this.#trigger, this.#surface)
    }

    this.#sync()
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
    syncCustomState(this.#internals, 'open', this.open)
  }
}
