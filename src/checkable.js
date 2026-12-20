import {
  createAttributeTracker,
  createLifecycleController,
  observeFormReset,
  syncCustomState,
  toggleAttributeIfChanged,
} from './lifecycle.js'

const CHECKABLE_PROPERTIES = ['checked', 'indeterminate', 'readonly']

/** @type {WeakMap<HTMLInputElement, () => boolean>} Getter of each active block. */
const mixedBlocks = new WeakMap()

/**
 * Removes the block installed by `blockMixed`, if any.
 * @param {HTMLInputElement} input
 */
function unblockMixed(input) {
  if (!mixedBlocks.has(input)) return
  Reflect.deleteProperty(input, 'indeterminate')
  mixedBlocks.delete(input)
}

/**
 * Keeps an input out of the mixed state. Assigning `indeterminate` fires no
 * event or mutation record, so the only way to prevent it is to shadow the
 * property on the instance.
 * @param {HTMLInputElement} input
 * @param {AbortSignal} signal Releases the block when aborted.
 */
function blockMixed(input, signal) {
  // Clear the native state while the native setter is still reachable.
  input.indeterminate = false
  const get = () => false
  Object.defineProperty(input, 'indeterminate', {
    configurable: true,
    enumerable: true,
    get,
    set: () => {},
  })
  mixedBlocks.set(input, get)
  signal.addEventListener(
    'abort',
    () => {
      // Another host may have taken the input over before this one let go.
      if (mixedBlocks.get(input) === get) unblockMixed(input)
    },
    { once: true }
  )
}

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
  /** @type {boolean | null} A `checked` write waiting for an input to bind. */
  let pendingChecked = null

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
   * @param {AbortSignal} signal
   */
  function bind(boundInputElement, signal) {
    // A previous switch may not have released this input yet.
    unblockMixed(boundInputElement)
    if (!allowIndeterminate) blockMixed(boundInputElement, signal)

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

    const connectionSignal = lifecycle.connect()
    observeFormReset(host, () => (input ? [input] : []), sync, connectionSignal)
    const observer = new MutationObserver((records) => {
      if (records.some((record) => record.type === 'childList')) observeChildren()
      reconcile()
    })
    const observeChildren = () => {
      observer.disconnect()
      observer.observe(host, { childList: true })
      for (const child of host.children) {
        if (child instanceof HTMLInputElement) {
          // `role` so that removing an override restores the default.
          observer.observe(child, { attributeFilter: ['type', 'checked', 'role'] })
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
    syncCustomState(internals, 'checked', false)
    syncCustomState(internals, 'indeterminate', false)
  }

  function reconcile() {
    const nextInput = findInput()

    if (nextInput !== input) {
      if (input) attributes.release(input)
      input = nextInput
    }

    if (nextInput && pendingChecked !== null) {
      nextInput.checked = pendingChecked
      pendingChecked = null
    }

    if (nextInput !== boundInput) {
      const signal = lifecycle.rebind()
      boundInput = nextInput
      if (nextInput && signal) {
        bind(nextInput, signal)
      }
    }

    sync()
  }

  return {
    /** @returns {boolean} */
    get checked() {
      // Looked up on each access: the host may be detached, or its input
      // replaced before the observer has run.
      return pendingChecked ?? findInput()?.checked ?? false
    },
    /** @param {boolean} value */
    set checked(value) {
      const current = findInput()
      if (!current) {
        pendingChecked = Boolean(value)
        return
      }
      pendingChecked = null
      current.checked = Boolean(value)
      // A connected host binds a replacement now so its state is current.
      if (lifecycle.signal) reconcile()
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
