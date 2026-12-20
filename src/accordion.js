import {
  createLifecycleController,
  observeDirectChildren,
  setAttributeIfChanged,
  syncCustomState,
  toggleAttributeIfChanged,
} from './lifecycle.js'

let nextGroupId = 0

/**
 * Generates a unique per-instance disclosure group name so exclusive
 * accordions remain isolated even if separate module copies run on one page.
 * @returns {string}
 */
function createGroupName() {
  nextGroupId += 1
  const suffix =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10)
  return `ngui-accordion-${nextGroupId}-${suffix}`
}

/**
 * Autonomous custom element enhancing direct `<details>` children into an
 * independent or mutually exclusive accordion using native disclosure grouping.
 */
export class NguiAccordionElement extends HTMLElement {
  static observedAttributes = ['exclusive']

  /** @type {ElementInternals} */
  #internals

  #lifecycle = createLifecycleController()

  #groupName = createGroupName()

  /** @type {Set<HTMLDetailsElement>} */
  #items = new Set()

  /** @type {WeakSet<HTMLDetailsElement>} */
  #ownedNames = new WeakSet()

  #listenersBound = false

  constructor() {
    super()
    this.#internals = this.attachInternals()
  }

  /** @returns {boolean} */
  get exclusive() {
    return this.hasAttribute('exclusive')
  }

  /** @param {boolean} value */
  set exclusive(value) {
    toggleAttributeIfChanged(this, 'exclusive', Boolean(value))
  }

  connectedCallback() {
    // Replay a pre-upgrade write through the setter so it reflects the attribute.
    if (Object.hasOwn(this, 'exclusive')) {
      const value = this.exclusive
      if (Reflect.deleteProperty(this, 'exclusive')) this.exclusive = value
    }

    this.#lifecycle.connect()
    this.#listenersBound = false
    this.#lifecycle.onDisconnect(
      observeDirectChildren(this, () => {
        this.#reconcile()
      })
    )
    this.#reconcile()
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    for (const item of this.#items) {
      this.#releaseName(item)
    }
    this.#items.clear()
    this.#listenersBound = false
    syncCustomState(this.#internals, 'open', false)
  }

  /**
   * @param {string} _name
   * @param {string | null} oldValue
   * @param {string | null} newValue
   */
  attributeChangedCallback(_name, oldValue, newValue) {
    if (oldValue === newValue || !this.isConnected) return
    this.#reconcile()
  }

  /** @returns {HTMLDetailsElement[]} */
  #findItems() {
    /** @type {HTMLDetailsElement[]} */
    const items = []
    for (const child of this.children) {
      if (child instanceof HTMLDetailsElement) {
        items.push(child)
      }
    }
    return items
  }

  /** @param {HTMLDetailsElement} item */
  #releaseName(item) {
    if (!this.#ownedNames.has(item)) return
    if (item.getAttribute('name') === this.#groupName) {
      item.removeAttribute('name')
    }
    this.#ownedNames.delete(item)
  }

  /** @param {HTMLDetailsElement} item */
  #onToggle(item) {
    if (
      !this.isConnected ||
      !this.#items.has(item) ||
      item.parentElement !== this
    ) {
      return
    }
    this.#sync()
  }

  #reconcile() {
    const nextItems = this.#findItems()
    const nextSet = new Set(nextItems)
    const itemsChanged =
      !this.#listenersBound ||
      nextSet.size !== this.#items.size ||
      nextItems.some((item) => !this.#items.has(item))

    for (const previous of this.#items) {
      if (!nextSet.has(previous)) {
        this.#releaseName(previous)
      }
    }

    if (itemsChanged) {
      const signal = this.#lifecycle.rebind()
      this.#items = nextSet
      this.#listenersBound = false
      if (signal) {
        for (const item of nextItems) {
          item.addEventListener('toggle', () => this.#onToggle(item), { signal })
        }
        this.#listenersBound = true
      }
    }

    if (this.exclusive) {
      let keptOpen = false
      for (const item of nextItems) {
        if (item.open) {
          if (keptOpen) {
            item.open = false
          } else {
            keptOpen = true
          }
        }
      }
      for (const item of nextItems) {
        this.#ownedNames.add(item)
        setAttributeIfChanged(item, 'name', this.#groupName)
      }
    } else {
      for (const item of nextItems) {
        this.#releaseName(item)
      }
    }

    this.#sync()
  }

  #sync() {
    let anyOpen = false
    for (const item of this.#items) {
      if (item.parentElement === this && item.open) {
        anyOpen = true
        break
      }
    }
    syncCustomState(this.#internals, 'open', anyOpen)
  }
}
