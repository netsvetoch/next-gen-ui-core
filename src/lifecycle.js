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

/** Tracks managed attribute changes so replaced children can be restored. */
export function createAttributeTracker() {
  /** @type {WeakMap<Element, Map<string, { original: string | null, value: string | null }>>} */
  const changes = new WeakMap()

  return {
    /**
     * @param {Element} element
     * @param {string} name
     * @param {string | null} value
     */
    set(element, name, value) {
      const current = element.getAttribute(name)
      if (current === value) return

      let attributes = changes.get(element)
      if (!attributes) {
        attributes = new Map()
        changes.set(element, attributes)
      }
      const previous = attributes.get(name)
      const original = previous && previous.value === current ? previous.original : current
      attributes.set(name, { original, value })

      if (value === null) element.removeAttribute(name)
      else element.setAttribute(name, value)
    },

    /** @param {Element} element */
    release(element) {
      const attributes = changes.get(element)
      if (!attributes) return
      changes.delete(element)

      for (const [name, { original, value }] of attributes) {
        if (element.getAttribute(name) !== value || original === value) continue
        if (original === null) element.removeAttribute(name)
        else element.setAttribute(name, original)
      }
    },
  }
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
