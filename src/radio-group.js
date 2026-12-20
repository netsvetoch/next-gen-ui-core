import {
  createAttributeTracker,
  createLifecycleController,
  syncCustomState,
  toggleAttributeIfChanged,
} from './lifecycle.js'

let nextGroupId = 0

/**
 * Generates a unique per-instance radio group name so members without an
 * author-provided name share one native radio group.
 * @returns {string}
 */
function createGroupName() {
  nextGroupId += 1
  const suffix =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10)
  return `ngui-radio-group-${nextGroupId}-${suffix}`
}

/**
 * @typedef {ElementInternals & { role: string | null, ariaReadOnly: string | null }} InternalsAria
 */

/**
 * Autonomous custom element coordinating descendant native radio buttons as
 * one scriptable radio group with group-level disabling, read-only behavior
 * and library-owned names when the author provides none.
 */
export class NguiRadioGroupElement extends HTMLElement {
  static observedAttributes = ['disabled', 'readonly']

  /** @type {InternalsAria} */
  #internals

  #lifecycle = createLifecycleController()
  #disabledAttributes = createAttributeTracker()
  #nameAttributes = createAttributeTracker()

  #groupName = createGroupName()
  #connected = false

  /** @type {Set<HTMLInputElement>} */
  #managedInputs = new Set()

  /** @type {Set<HTMLInputElement>} */
  #namedInputs = new Set()

  constructor() {
    super()
    this.#internals = /** @type {InternalsAria} */ (this.attachInternals())
    this.#internals.role = 'radiogroup'
  }

  /** @returns {string | null} */
  get value() {
    for (const input of this.#findMembers()) {
      if (input.checked) return input.value
    }
    return null
  }

  /** @param {string | null | undefined} value */
  set value(value) {
    const target = value === null || value === undefined ? null : String(value)
    let matched = false
    for (const input of this.#findMembers()) {
      const shouldCheck = !matched && target !== null && input.value === target
      if (shouldCheck) matched = true
      if (input.checked !== shouldCheck) {
        input.checked = shouldCheck
      }
    }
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
  get readonly() {
    return this.hasAttribute('readonly')
  }

  /** @param {boolean} value */
  set readonly(value) {
    toggleAttributeIfChanged(this, 'readonly', Boolean(value))
  }

  connectedCallback() {
    /** @type {Array<['value' | 'disabled' | 'readonly', unknown]>} */
    const replayed = []
    for (const property of /** @type {const} */ (['value', 'disabled', 'readonly'])) {
      if (!Object.hasOwn(this, property)) continue
      const value = this[property]
      if (Reflect.deleteProperty(this, property)) replayed.push([property, value])
    }

    const signal = this.#lifecycle.connect()
    this.#connected = true

    this.addEventListener(
      'click',
      (event) => {
        this.#onClick(event)
      },
      { capture: true, signal }
    )

    this.addEventListener(
      'keydown',
      (event) => {
        this.#onKeydown(event)
      },
      { capture: true, signal }
    )

    const observer = new MutationObserver(() => {
      if (this.#connected) this.#reconcile()
    })
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['type', 'name', 'disabled'],
    })

    this.#lifecycle.onDisconnect(() => {
      observer.disconnect()
      for (const input of this.#namedInputs) {
        this.#nameAttributes.release(input)
      }
      for (const input of this.#managedInputs) {
        this.#disabledAttributes.release(input)
      }
      this.#namedInputs.clear()
      this.#managedInputs.clear()
    })

    this.#reconcile()

    for (const [property, value] of replayed) {
      if (property === 'value') {
        this.value = /** @type {string | null | undefined} */ (value)
      } else if (property === 'disabled') {
        this.disabled = Boolean(value)
      } else {
        this.readonly = Boolean(value)
      }
    }
  }

  disconnectedCallback() {
    this.#connected = false
    this.#lifecycle.disconnect()
  }

  /**
   * @param {string} _name
   * @param {string | null} oldValue
   * @param {string | null} newValue
   */
  attributeChangedCallback(_name, oldValue, newValue) {
    if (oldValue === newValue) return
    this.#syncStates()
    if (this.#connected) this.#reconcile()
  }

  #syncStates() {
    syncCustomState(this.#internals, 'disabled', this.disabled)
    syncCustomState(this.#internals, 'readonly', this.readonly)
    this.#internals.ariaReadOnly = this.readonly ? 'true' : null
  }

  /** @returns {HTMLInputElement[]} */
  #findMembers() {
    /** @type {HTMLInputElement[]} */
    const members = []
    for (const input of this.querySelectorAll('input')) {
      if (!(input instanceof HTMLInputElement) || input.type !== 'radio') continue
      if (input.closest('ngui-radio-group') !== this) continue
      members.push(input)
    }
    return members
  }

  /**
   * @param {HTMLInputElement} input
   * @returns {boolean}
   */
  #isMember(input) {
    return input.type === 'radio' && input.closest('ngui-radio-group') === this
  }

  #reconcile() {
    const members = this.#findMembers()
    const memberSet = new Set(members)

    for (const input of Array.from(this.#namedInputs)) {
      if (!memberSet.has(input)) {
        this.#nameAttributes.release(input)
        this.#namedInputs.delete(input)
      }
    }

    const anyAuthoredName = members.some(
      (input) =>
        this.#nameAttributes.getBeforeBinding(input, 'name', { ignoreOwnChanges: true }) !== null
    )

    if (members.length > 0 && !anyAuthoredName) {
      for (const input of members) {
        this.#namedInputs.add(input)
        this.#nameAttributes.set(input, 'name', this.#groupName)
      }
    } else {
      for (const input of Array.from(this.#namedInputs)) {
        this.#nameAttributes.release(input)
        this.#namedInputs.delete(input)
      }
    }

    const nextInputs = new Set(members)
    for (const input of this.#managedInputs) {
      if (!nextInputs.has(input)) this.#disabledAttributes.release(input)
    }
    this.#managedInputs = nextInputs

    if (this.disabled) {
      for (const input of members) {
        const authored = this.#disabledAttributes.getBeforeBinding(input, 'disabled', {
          ignoreOwnChanges: true,
        })
        this.#disabledAttributes.set(input, 'disabled', authored ?? '')
      }
    } else {
      for (const input of members) {
        this.#disabledAttributes.release(input)
      }
    }

    this.#syncStates()
  }

  /** @param {Event} event */
  #onClick(event) {
    if (!this.#connected || !this.isConnected || !this.readonly) return
    const target = event.target
    if (!(target instanceof HTMLInputElement) || !this.#isMember(target)) return
    event.preventDefault()
  }

  /** @param {Event} event */
  #onKeydown(event) {
    if (!this.#connected || !this.isConnected || !this.readonly) return
    if (!(event instanceof KeyboardEvent)) return
    const target = event.target
    if (!(target instanceof HTMLInputElement) || !this.#isMember(target)) return

    const direction =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? -1
          : 0
    if (direction === 0) return

    const enabled = this.#findMembers().filter((input) => !input.matches(':disabled'))
    const currentIndex = enabled.indexOf(target)
    if (currentIndex === -1) return

    event.preventDefault()

    // Hidden and inert members silently refuse focus, so keep walking (at most
    // once around the group) until focus actually leaves the current member.
    const root = /** @type {Document | ShadowRoot} */ (target.getRootNode())
    for (let step = 1; step < enabled.length; step += 1) {
      const index = (currentIndex + direction * step + enabled.length) % enabled.length
      enabled[index]?.focus()
      if (root.activeElement !== target) return
    }
  }
}
