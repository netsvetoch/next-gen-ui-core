import {
  createAttributeTracker,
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

  /** @type {WeakMap<HTMLElement, { mode: 'attribute', token: string } | { mode: 'elements', surface: HTMLElement, authored: Element[] }>} */
  #ownedDescription = new WeakMap()

  #attributes = createAttributeTracker()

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
    if (this.#surface) this.#attributes.release(this.#surface)
    this.#trigger = null
    this.#surface = null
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

  /**
   * @param {HTMLElement} element
   * @returns {Element[]}
   */
  #descriptionElements(element) {
    const elements = /** @type {Element[] | null | undefined} */ (
      element.ariaDescribedByElements
    )
    return elements ? Array.from(elements) : []
  }

  /**
   * Checks whether the trigger's accessible description relies on explicit
   * element references that cannot be represented by their `aria-describedby`
   * tokens alone (for example, referenced elements without IDs).
   * @param {HTMLElement} trigger
   * @returns {boolean}
   */
  #usesElementReferences(trigger) {
    const elements = this.#descriptionElements(trigger)
    if (elements.length === 0) return false
    const tokens = splitTokens(trigger.getAttribute('aria-describedby'))
    return elements.some((element) => !element.id || !tokens.includes(element.id))
  }

  /**
   * @param {HTMLElement} trigger
   * @param {Element[]} elements
   * @param {{ force?: boolean }} [options]
   */
  #setDescriptionElements(trigger, elements, { force = false } = {}) {
    const current = this.#descriptionElements(trigger)
    if (
      !force &&
      current.length === elements.length &&
      current.every((element, index) => element === elements[index])
    ) {
      return
    }
    trigger.ariaDescribedByElements = elements
  }

  /** @param {HTMLElement | null} previousTrigger */
  #releaseDescription(previousTrigger) {
    if (!previousTrigger) return
    const owned = this.#ownedDescription.get(previousTrigger)
    if (!owned) return
    this.#ownedDescription.delete(previousTrigger)

    if (owned.mode === 'elements') {
      const elements = this.#descriptionElements(previousTrigger)
      const remaining = previousTrigger.isConnected
        ? elements.filter((element) => element !== owned.surface)
        : [...owned.authored]
      for (const element of elements) {
        if (element !== owned.surface && !remaining.includes(element)) {
          remaining.push(element)
        }
      }
      if (remaining.length > 0) {
        this.#setDescriptionElements(previousTrigger, remaining, { force: true })
      } else if (previousTrigger.hasAttribute('aria-describedby')) {
        previousTrigger.removeAttribute('aria-describedby')
      }
      return
    }

    const remaining = splitTokens(
      previousTrigger.getAttribute('aria-describedby')
    ).filter((token) => token !== owned.token)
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

  /**
   * @param {HTMLButtonElement | HTMLAnchorElement} trigger
   * @param {HTMLElement | null} surface
   */
  #syncDescription(trigger, surface) {
    const usesElementReferences = this.#usesElementReferences(trigger)
    const owned = this.#ownedDescription.get(trigger)
    if (owned && owned.mode !== (usesElementReferences ? 'elements' : 'attribute')) {
      // The author switched description mechanism; leave the authored state intact.
      this.#ownedDescription.delete(trigger)
    } else if (owned?.mode === 'elements' && owned.surface !== surface) {
      this.#releaseDescription(trigger)
    } else if (
      owned?.mode === 'attribute' &&
      owned.token !== (surface && surface.id ? surface.id : '')
    ) {
      this.#releaseDescription(trigger)
    }

    if (usesElementReferences) {
      if (!surface) return
      const elements = this.#descriptionElements(trigger)
      const firstHintIndex = elements.indexOf(surface)
      if (firstHintIndex === -1) {
        this.#ownedDescription.set(trigger, {
          mode: 'elements',
          surface,
          authored: [...elements],
        })
        this.#setDescriptionElements(trigger, [...elements, surface])
      } else {
        if (owned?.mode === 'elements') {
          owned.authored = elements.filter((element) => element !== surface)
        }
        if (elements.lastIndexOf(surface) !== firstHintIndex) {
          this.#setDescriptionElements(
            trigger,
            elements.filter(
              (element, index) => element !== surface || index === firstHintIndex
            )
          )
        }
      }
      return
    }

    const nextToken = surface && surface.id ? surface.id : ''
    if (!nextToken) return

    const tokens = splitTokens(trigger.getAttribute('aria-describedby'))
    const firstHintIndex = tokens.indexOf(nextToken)
    if (firstHintIndex === -1) {
      tokens.push(nextToken)
      this.#ownedDescription.set(trigger, { mode: 'attribute', token: nextToken })
      setAttributeIfChanged(trigger, 'aria-describedby', tokens.join(' '))
    } else if (tokens.lastIndexOf(nextToken) !== firstHintIndex) {
      const deduplicated = tokens.filter(
        (token, index) => token !== nextToken || index === firstHintIndex
      )
      setAttributeIfChanged(trigger, 'aria-describedby', deduplicated.join(' '))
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
      if (this.#surface && nextSurface !== this.#surface) {
        this.#attributes.release(this.#surface)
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
      this.#attributes.set(this.#surface, 'role', 'tooltip', { defaultOnly: true })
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
