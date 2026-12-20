import {
  createAttributeTracker,
  createLifecycleController,
  syncCustomState,
  toggleAttributeIfChanged,
} from './lifecycle.js'

const CHECKABLE_PROPERTIES = ['checked', 'indeterminate', 'readonly']

/**
 * Shared controller that binds one direct native checkbox input to an
 * autonomous host element and keeps its `:state()` values and library-added
 * input attributes synchronized with native state.
 * @param {HTMLElement} host
 * @param {{ role?: string | null, allowIndeterminate?: boolean }} [options]
 */
export function createCheckableInput(
  host,
  { role = null, allowIndeterminate = true } = {}
) {
  const internals = host.attachInternals()
  const lifecycle = createLifecycleController()
  const attributes = createAttributeTracker()

  /** @type {HTMLInputElement | null} */
  let input = null
  /** @type {HTMLInputElement | null} */
  let boundInput = null
  /** @type {HTMLFormElement | null} */
  let boundForm = null

  /** @returns {HTMLInputElement | null} */
  function findInput() {
    for (const child of host.children) {
      if (child instanceof HTMLInputElement && child.type === 'checkbox') {
        return child
      }
    }
    return null
  }

  /** @returns {HTMLInputElement | null} */
  function activeInput() {
    return host.isConnected && input && input.parentElement === host ? input : null
  }

  /**
   * @param {HTMLInputElement} candidate
   * @returns {boolean}
   */
  function ownsInput(candidate) {
    return host.isConnected && input === candidate && candidate.parentElement === host
  }

  function sync() {
    const active = activeInput()
    if (active) {
      const mixed = allowIndeterminate && host.hasAttribute('indeterminate')
      if (active.indeterminate !== mixed) {
        active.indeterminate = mixed
      }
      if (role !== null) {
        attributes.set(active, 'role', role, { defaultOnly: true })
      }
      if (host.hasAttribute('readonly')) {
        attributes.set(active, 'aria-readonly', 'true')
      } else {
        const authored = attributes.getBeforeBinding(active, 'aria-readonly', {
          ignoreOwnChanges: true,
        })
        attributes.set(active, 'aria-readonly', authored)
      }
    }
    syncCustomState(internals, 'readonly', host.hasAttribute('readonly'))
    syncCustomState(internals, 'checked', Boolean(active?.checked))
    syncCustomState(internals, 'indeterminate', Boolean(active?.indeterminate))
  }

  /**
   * @param {HTMLInputElement} boundInputElement
   * @param {HTMLFormElement | null} boundFormElement
   * @param {AbortSignal} signal
   */
  function bind(boundInputElement, boundFormElement, signal) {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let clickTimer
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(clickTimer)
      },
      { once: true }
    )

    boundInputElement.addEventListener(
      'input',
      () => {
        if (!ownsInput(boundInputElement)) return
        // Native activation clears the input's mixed state before dispatching
        // input, so remove the declarative host state before change listeners run.
        if (host.hasAttribute('indeterminate')) {
          host.removeAttribute('indeterminate')
        }
        sync()
      },
      { capture: true, signal }
    )

    boundInputElement.addEventListener(
      'change',
      () => {
        if (!ownsInput(boundInputElement)) return
        sync()
      },
      { capture: true, signal }
    )

    boundInputElement.addEventListener(
      'click',
      (event) => {
        if (!ownsInput(boundInputElement)) return
        if (host.hasAttribute('readonly')) {
          event.preventDefault()
          return
        }
        sync()
        // The pre-click activation has already toggled the input here. An
        // author listener can still cancel the click, after which the browser
        // restores checked without firing input or change, so resync in a
        // later task once the click and its default-action rollback finish.
        clearTimeout(clickTimer)
        clickTimer = setTimeout(() => {
          if (!ownsInput(boundInputElement)) return
          sync()
        }, 0)
      },
      { capture: true, signal }
    )

    if (boundFormElement) {
      const syncAfterReset = () => {
        if (
          !host.isConnected ||
          input !== boundInputElement ||
          boundForm !== boundFormElement ||
          !ownsInput(boundInputElement)
        ) {
          return
        }
        sync()
      }
      /** @type {ReturnType<typeof setTimeout> | undefined} */
      let resetTimer
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(resetTimer)
        },
        { once: true }
      )
      boundFormElement.addEventListener(
        'reset',
        () => {
          // The reset event fires before the form resets its controls. A
          // programmatic reset() finishes before the microtask, while a native
          // reset button can run microtasks before the controls are reset, so
          // also resync in a later task.
          queueMicrotask(syncAfterReset)
          clearTimeout(resetTimer)
          resetTimer = setTimeout(syncAfterReset, 0)
        },
        { signal }
      )
    }
  }

  function replayProperties() {
    const target = /** @type {Record<string, unknown>} */ (
      /** @type {unknown} */ (host)
    )
    for (const property of CHECKABLE_PROPERTIES) {
      if (!Object.hasOwn(host, property)) continue
      const value = target[property]
      if (Reflect.deleteProperty(host, property)) {
        target[property] = value
      }
    }
  }

  function connect() {
    if (input) attributes.release(input)
    input = null
    boundInput = null
    boundForm = null

    lifecycle.connect()
    const observer = new MutationObserver((records) => {
      if (records.some((record) => record.type === 'childList')) observeChildren()
      reconcile()
    })
    const observeChildren = () => {
      observer.disconnect()
      observer.observe(host, { childList: true })
      for (const child of host.children) {
        if (child instanceof HTMLInputElement) {
          observer.observe(child, { attributeFilter: ['type', 'form'] })
        }
      }
    }
    observeChildren()
    lifecycle.onDisconnect(() => observer.disconnect())
    reconcile()
    replayProperties()
  }

  function disconnect() {
    lifecycle.disconnect()
    if (input) attributes.release(input)
    input = null
    boundInput = null
    boundForm = null
    syncCustomState(internals, 'checked', false)
    syncCustomState(internals, 'indeterminate', false)
  }

  function reconcile() {
    const nextInput = findInput()
    const nextForm = nextInput?.form ?? null

    if (nextInput !== input) {
      if (input) attributes.release(input)
      input = nextInput
    }

    if (nextInput !== boundInput || nextForm !== boundForm) {
      const signal = lifecycle.rebind()
      boundInput = nextInput
      boundForm = nextForm
      if (nextInput && signal) {
        bind(nextInput, nextForm, signal)
      }
    }

    sync()
  }

  return {
    /** @returns {boolean} */
    get checked() {
      return activeInput()?.checked ?? false
    },
    /** @param {boolean} value */
    set checked(value) {
      const active = activeInput()
      if (!active) return
      active.checked = Boolean(value)
      sync()
    },
    /** @returns {boolean} */
    get indeterminate() {
      return host.hasAttribute('indeterminate')
    },
    /** @param {boolean} value */
    set indeterminate(value) {
      toggleAttributeIfChanged(host, 'indeterminate', Boolean(value))
      sync()
    },
    /** @returns {boolean} */
    get readonly() {
      return host.hasAttribute('readonly')
    },
    /** @param {boolean} value */
    set readonly(value) {
      toggleAttributeIfChanged(host, 'readonly', Boolean(value))
      sync()
    },
    connect,
    disconnect,
    /**
     * @param {string} _name
     * @param {string | null} oldValue
     * @param {string | null} newValue
     */
    attributeChanged(_name, oldValue, newValue) {
      if (oldValue === newValue) return
      sync()
    },
  }
}

/**
 * Autonomous custom element enhancing one direct native checkbox input with
 * declarative mixed and read-only states and CSS-visible host state.
 */
export class NguiCheckboxElement extends HTMLElement {
  static observedAttributes = ['indeterminate', 'readonly']

  #checkable

  constructor() {
    super()
    this.#checkable = createCheckableInput(this)
  }

  /** @returns {boolean} */
  get checked() {
    return this.#checkable.checked
  }

  /** @param {boolean} value */
  set checked(value) {
    this.#checkable.checked = value
  }

  /** @returns {boolean} */
  get indeterminate() {
    return this.#checkable.indeterminate
  }

  /** @param {boolean} value */
  set indeterminate(value) {
    this.#checkable.indeterminate = value
  }

  /** @returns {boolean} */
  get readonly() {
    return this.#checkable.readonly
  }

  /** @param {boolean} value */
  set readonly(value) {
    this.#checkable.readonly = value
  }

  connectedCallback() {
    this.#checkable.connect()
  }

  disconnectedCallback() {
    this.#checkable.disconnect()
  }

  /**
   * @param {string} name
   * @param {string | null} oldValue
   * @param {string | null} newValue
   */
  attributeChangedCallback(name, oldValue, newValue) {
    this.#checkable.attributeChanged(name, oldValue, newValue)
  }
}
