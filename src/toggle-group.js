import {
  createAttributeTracker,
  createLifecycleController,
  normalizeGroupValue,
  setAttributeIfChanged,
  toggleAttributeIfChanged,
} from './lifecycle.js'
import { NguiToggleElement } from './toggle.js'

/**
 * @typedef {ElementInternals & { role: string | null }} InternalsWithRole
 */

/**
 * Autonomous custom element coordinating direct `ngui-toggle[value]` children
 * as one single- or multiple-selection group with native `focusgroup` keyboard
 * navigation and group-level disabling.
 */
export class NguiToggleGroupElement extends HTMLElement {
  static observedAttributes = ['orientation', 'noloop', 'multiple', 'disabled', 'role']

  /** @type {InternalsWithRole} */
  #internals

  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {Set<NguiToggleElement>} */
  #managedItems = new Set()

  /** @type {Set<Element>} Direct children kept out of arrow navigation. */
  #excludedChildren = new Set()

  #connected = false

  /** @type {MutationObserver | null} */
  #observer = null

  constructor() {
    super()
    this.#internals = /** @type {InternalsWithRole} */ (this.attachInternals())
    this.#syncRole()
  }

  /** @returns {string[]} */
  get value() {
    /** @type {string[]} */
    const values = []
    for (const item of this.#findItems()) {
      if (item.pressed) {
        const value = item.getAttribute('value')
        if (value !== null && value !== '') values.push(value)
      }
    }
    return values
  }

  /** @param {Iterable<string> | string | null | undefined} value */
  set value(value) {
    const selected = new Set(normalizeGroupValue(value))
    if (this.multiple) {
      for (const item of this.#findItems()) {
        item.pressed = selected.has(item.getAttribute('value') ?? '')
      }
      return
    }
    let matched = false
    for (const item of this.#findItems()) {
      const shouldPress = !matched && selected.has(item.getAttribute('value') ?? '')
      if (shouldPress) matched = true
      item.pressed = shouldPress
    }
  }

  /** @returns {boolean} */
  get multiple() {
    return this.hasAttribute('multiple')
  }

  /** @param {boolean} value */
  set multiple(value) {
    toggleAttributeIfChanged(this, 'multiple', Boolean(value))
  }

  /** @returns {boolean} */
  get disabled() {
    return this.hasAttribute('disabled')
  }

  /** @param {boolean} value */
  set disabled(value) {
    toggleAttributeIfChanged(this, 'disabled', Boolean(value))
  }

  /** @returns {boolean} */
  get noloop() {
    return this.hasAttribute('noloop')
  }

  /** @param {boolean} value */
  set noloop(value) {
    toggleAttributeIfChanged(this, 'noloop', Boolean(value))
  }

  /** @returns {'horizontal' | 'vertical'} */
  get orientation() {
    return this.getAttribute('orientation')?.toLowerCase() === 'vertical'
      ? 'vertical'
      : 'horizontal'
  }

  /** @param {'horizontal' | 'vertical'} value */
  set orientation(value) {
    setAttributeIfChanged(this, 'orientation', value === 'vertical' ? 'vertical' : 'horizontal')
  }

  connectedCallback() {
    /** @type {Array<['multiple' | 'disabled' | 'orientation' | 'noloop' | 'value', unknown]>} */
    const replayed = []
    for (const property of /** @type {const} */ ([
      'multiple',
      'disabled',
      'orientation',
      'noloop',
      'value',
    ])) {
      if (!Object.hasOwn(this, property)) continue
      const value = this[property]
      if (Reflect.deleteProperty(this, property)) replayed.push([property, value])
    }

    const signal = this.#lifecycle.connect()
    this.#connected = true

    this.addEventListener(
      'change',
      (event) => {
        this.#onChange(event)
      },
      { capture: true, signal }
    )

    const observer = new MutationObserver((records) => {
      // The subtree also reports changes inside items, which the group ignores.
      const affectsItems = records.some((record) =>
        record.type === 'childList'
          ? record.target === this
          : record.target.parentNode === this
      )
      if (affectsItems && this.#connected) {
        this.#reconcile(this.#latestPressedFrom(records))
      }
    })
    this.#observer = observer
    // Observing the subtree catches a press made in the same turn an item is inserted.
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributeOldValue: true,
      attributeFilter: ['value', 'pressed', 'disabled', 'focusgroup'],
    })
    this.#lifecycle.onDisconnect(() => {
      this.#observer = null
      observer.disconnect()
      for (const item of this.#managedItems) {
        this.#attributes.release(item)
      }
      this.#managedItems.clear()
      for (const child of this.#excludedChildren) {
        this.#attributes.release(child)
      }
      this.#excludedChildren.clear()
      this.#attributes.release(this)
    })

    this.#reconcile()

    for (const [property, value] of replayed) {
      if (property === 'value') {
        this.value = /** @type {Iterable<string> | string | null | undefined} */ (value)
      } else if (property === 'orientation') {
        this.orientation = value === 'vertical' ? 'vertical' : 'horizontal'
      } else if (property === 'multiple') {
        this.multiple = Boolean(value)
      } else if (property === 'disabled') {
        this.disabled = Boolean(value)
      } else {
        this.noloop = Boolean(value)
      }
    }
  }

  disconnectedCallback() {
    // Disconnecting drops queued records, so settle a pending press first. A move
    // reconnects in the same turn and could no longer tell which press was latest.
    const latestPressed = this.#latestPressedFrom(this.#observer?.takeRecords() ?? [])
    if (latestPressed) this.#reconcile(latestPressed)
    this.#connected = false
    this.#lifecycle.disconnect()
  }

  /**
   * @param {string} name
   * @param {string | null} oldValue
   * @param {string | null} newValue
   */
  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return
    this.#syncRole()
    if (this.#connected) {
      /** @type {'entering' | 'leaving' | null} */
      let multipleChange = null
      if (name === 'multiple' && oldValue === null) multipleChange = 'entering'
      if (name === 'multiple' && newValue === null) multipleChange = 'leaving'
      this.#reconcile(null, multipleChange)
    }
  }

  /**
   * A parser-created group connects before its children upgrade, and an upgrade
   * produces no mutation record.
   */
  #upgradeChildren() {
    for (const child of this.children) {
      if (!child.localName.includes('-') || child.matches(':defined')) continue
      customElements.upgrade(child)
      if (child.matches(':defined')) continue
      // Not registered yet, so reconcile again once it is.
      customElements.whenDefined(child.localName).then(() => {
        if (this.#connected && child.parentElement === this) this.#reconcile()
      })
    }
  }

  /** @returns {NguiToggleElement[]} */
  #findItems() {
    /** @type {NguiToggleElement[]} */
    const items = []
    for (const child of this.children) {
      if (!(child instanceof NguiToggleElement)) continue
      const value = child.getAttribute('value')
      if (value === null || value === '') continue
      items.push(child)
    }
    return items
  }

  #syncRole() {
    const authorRole = this.getAttribute('role')
    this.#internals.role = authorRole && authorRole.trim() ? null : 'group'
  }

  #syncHostAttributes() {
    this.#syncRole()
    const axis = this.orientation === 'vertical' ? 'block' : 'inline'
    const wrap = this.hasAttribute('noloop') ? '' : ' wrap'
    this.#attributes.set(this, 'focusgroup', `toolbar ${axis}${wrap}`)
  }

  /**
   * @param {MutationRecord[]} records
   * @returns {NguiToggleElement | null}
   */
  #latestPressedFrom(records) {
    /** @type {NguiToggleElement | null} */
    let latestPressed = null
    for (const record of records) {
      if (
        record.type === 'attributes' &&
        record.attributeName === 'pressed' &&
        record.oldValue === null &&
        record.target instanceof NguiToggleElement &&
        record.target.parentElement === this &&
        record.target.getAttribute('value') &&
        record.target.hasAttribute('pressed')
      ) {
        latestPressed = record.target
      }
    }
    return latestPressed
  }

  /**
   * @param {NguiToggleElement | null} [latestPressed]
   * @param {'entering' | 'leaving' | null} [multipleChange] Entering settles pending presses
   *   as single selection; leaving keeps the first pressed item, ignoring press order.
   */
  #reconcile(latestPressed = null, multipleChange = null) {
    this.#upgradeChildren()
    if (this.#observer) {
      const pendingLatestPressed = this.#latestPressedFrom(this.#observer.takeRecords())
      if (pendingLatestPressed) latestPressed = pendingLatestPressed
    }
    const items = this.#findItems()
    const nextItems = new Set(items)
    // A nested group manages its own focusgroup, which already separates it.
    const nextExcluded = new Set(
      Array.from(this.children).filter(
        (child) =>
          !(child instanceof NguiToggleGroupElement) &&
          !nextItems.has(/** @type {NguiToggleElement} */ (child))
      )
    )
    for (const previous of this.#managedItems) {
      if (!nextItems.has(previous)) this.#attributes.release(previous)
    }
    for (const previous of this.#excludedChildren) {
      if (!nextExcluded.has(previous)) this.#attributes.release(previous)
    }
    this.#managedItems = nextItems
    this.#excludedChildren = nextExcluded
    // focusgroup delegates arrow keys to the whole subtree unless a child opts out.
    for (const child of nextExcluded) {
      this.#attributes.set(child, 'focusgroup', 'none', { defaultOnly: true })
    }

    if (this.disabled) {
      for (const item of items) {
        const authored = this.#attributes.getBeforeBinding(item, 'disabled', {
          ignoreOwnChanges: true,
        })
        this.#attributes.set(item, 'disabled', authored ?? '')
      }
    } else {
      for (const item of items) this.#attributes.release(item)
    }

    // On entering multiple mode, presses still pending were made in single mode.
    if (!this.multiple || multipleChange === 'entering') {
      const pressed = items.filter((item) => item.pressed)
      if (pressed.length > 1) {
        const keep =
          multipleChange !== 'leaving' && latestPressed && pressed.includes(latestPressed)
            ? latestPressed
            : pressed[0]
        for (const item of pressed) {
          if (item !== keep) item.pressed = false
        }
      }
    }

    this.#syncHostAttributes()
  }

  /** @param {Event} event */
  #onChange(event) {
    if (!this.#connected || !this.isConnected || this.multiple) return
    const target = event.target
    if (!(target instanceof NguiToggleElement) || target.parentElement !== this) return
    const value = target.getAttribute('value')
    if (value === null || value === '') return
    if (!target.pressed) return
    for (const item of this.#findItems()) {
      if (item !== target && item.pressed) item.pressed = false
    }
  }
}
