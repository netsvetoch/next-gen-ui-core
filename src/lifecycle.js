/**
 * Reusable connection and binding cleanup helpers for light-DOM autonomous
 * custom elements. Keeps listener lifetimes scoped to a connection and to the
 * currently bound direct children so rebinding or disconnection drops stale
 * listeners and observers cleanly.
 */
export function createLifecycleController() {
  /** @type {AbortController | null} */
  let connectionController = null
  /** @type {AbortController | null} */
  let bindingController = null
  /** @type {Array<() => void>} */
  let cleanups = []

  return {
    /** @returns {AbortSignal | null} */
    get signal() {
      return bindingController?.signal ?? null
    },

    /**
     * Starts a fresh connection scope, tearing down any prior scope first so
     * repeated `connectedCallback()` invocations remain idempotent.
     * @returns {AbortSignal}
     */
    connect() {
      this.disconnect()
      connectionController = new AbortController()
      bindingController = new AbortController()
      return connectionController.signal
    },

    /**
     * Aborts listeners attached to previously bound light-DOM parts and opens
     * a new binding signal while the host remains connected.
     * @returns {AbortSignal | null}
     */
    rebind() {
      bindingController?.abort()
      bindingController = connectionController ? new AbortController() : null
      return bindingController?.signal ?? null
    },

    /**
     * Registers a teardown callback (such as disconnecting a MutationObserver)
     * to run when the host disconnects.
     * @param {() => void} cleanup
     */
    onDisconnect(cleanup) {
      cleanups.push(cleanup)
    },

    /**
     * Aborts all connection and binding listeners and runs disconnect cleanups.
     */
    disconnect() {
      bindingController?.abort()
      bindingController = null
      connectionController?.abort()
      connectionController = null
      const pending = cleanups
      cleanups = []
      for (const cleanup of pending) {
        cleanup()
      }
    },
  }
}

/**
 * Observes direct child list mutations for a host and returns a teardown
 * function that disconnects the observer.
 * @param {Element} host
 * @param {() => void} onChange
 * @returns {() => void}
 */
export function observeDirectChildren(host, onChange) {
  const observer = new MutationObserver(() => {
    onChange()
  })
  observer.observe(host, { childList: true })
  return () => observer.disconnect()
}

/**
 * Calls back after any form owning one of the host's controls resets. The owner
 * is read when the reset happens, so forms inserted, replaced or associated
 * later need no rebinding. Call while the host is connected.
 * @param {Element} host
 * @param {() => Iterable<HTMLInputElement>} getControls
 * @param {() => void} onReset Runs once the controls have been reset.
 * @param {AbortSignal} signal
 */
export function observeFormReset(host, getControls, onReset, signal) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  const run = () => {
    if (!signal.aborted && host.isConnected) onReset()
  }
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  // A form and its controls share a tree, and capturing on its root also sees
  // resets whose propagation is stopped at or below the form.
  host.getRootNode().addEventListener(
    'reset',
    (event) => {
      let owned = false
      for (const control of getControls()) {
        if (control.form === event.target) owned = true
      }
      if (!owned) return
      // The reset event fires before the form resets its controls. A
      // programmatic reset() finishes before the microtask, while a native
      // reset button can run microtasks before the controls are reset, so
      // also run in a later task.
      queueMicrotask(run)
      clearTimeout(timer)
      timer = setTimeout(run, 0)
    },
    { capture: true, signal }
  )
}

/**
 * Sets an attribute only when its current string value differs.
 * @param {Element} element
 * @param {string} name
 * @param {string} value
 */
export function setAttributeIfChanged(element, name, value) {
  if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value)
  }
}

/**
 * Toggles a boolean attribute by presence only when its state differs.
 * @param {Element} element
 * @param {string} name
 * @param {boolean} force
 */
export function toggleAttributeIfChanged(element, name, force) {
  if (element.hasAttribute(name) !== force) {
    element.toggleAttribute(name, force)
  }
}

/** @type {WeakMap<Element, Map<string, { owner: symbol, original: string | null, value: string | null }>>} */
const managedAttributes = new WeakMap()

/** Tracks managed attributes across hosts so cleanup cannot undo a transfer. */
export function createAttributeTracker() {
  const owner = Symbol()
  return {
    /**
     * Reads the value without another host's pending changes, and optionally
     * without this host's managed changes.
     * @param {Element} element
     * @param {string} name
     * @param {{ ignoreOwnChanges?: boolean }} [options]
     */
    getBeforeBinding(element, name, { ignoreOwnChanges = false } = {}) {
      const current = element.getAttribute(name)
      const previous = managedAttributes.get(element)?.get(name)
      return previous && previous.value === current && (ignoreOwnChanges || previous.owner !== owner)
        ? previous.original
        : current
    },

    /**
     * @param {Element} element
     * @param {string} name
     * @param {string | null} value
     * @param {object} [options]
     * @param {boolean} [options.defaultOnly] Leave author-provided values in place.
     * @param {boolean} [options.restoreAuthored] Restore author-provided values on release.
     */
    set(element, name, value, { defaultOnly = false, restoreAuthored = true } = {}) {
      const current = element.getAttribute(name)
      let attributes = managedAttributes.get(element)
      const previous = attributes?.get(name)
      let original = previous && previous.value === current ? previous.original : current
      if (defaultOnly && original !== null) value = original
      if (!restoreAuthored && original !== null) original = value

      // Adopt even an unchanged value so the previous owner can no longer restore it.
      if (original === value) {
        attributes?.delete(name)
      } else {
        if (!attributes) {
          attributes = new Map()
          managedAttributes.set(element, attributes)
        }
        attributes.set(name, { owner, original, value })
      }

      if (current === value) return
      if (value === null) element.removeAttribute(name)
      else element.setAttribute(name, value)
    },

    /** @param {Element} element */
    release(element) {
      const attributes = managedAttributes.get(element)
      if (!attributes) return

      for (const [name, change] of attributes) {
        if (change.owner !== owner) continue
        attributes.delete(name)
        const { original, value } = change
        if (element.getAttribute(name) !== value) continue
        if (original === null) element.removeAttribute(name)
        else element.setAttribute(name, original)
      }
    },
  }
}

/**
 * Normalizes a group value to an array of strings.
 * @param {unknown} value
 * @returns {string[]}
 */
export function normalizeGroupValue(value) {
  if (value === null || value === undefined) return []
  if (typeof value === 'string' || value instanceof String) return [String(value)]
  if (typeof value === 'object' && Symbol.iterator in value) {
    return Array.from(/** @type {Iterable<unknown>} */ (value), (entry) => String(entry))
  }
  return [String(value)]
}

/**
 * Updates membership in an `ElementInternals.states` set only when it differs.
 * @param {ElementInternals} internals
 * @param {string} name
 * @param {boolean} active
 */
export function syncCustomState(internals, name, active) {
  const { states } = internals
  if (active) {
    if (!states.has(name)) states.add(name)
  } else if (states.has(name)) {
    states.delete(name)
  }
}
