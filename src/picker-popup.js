/**
 * The popup behavior shared by the collection pickers: a text input that keeps
 * focus while it controls a manual popover of options. Hosts find their parts,
 * observe their options and decide what choosing an option does.
 */
import { createAttributeTracker, syncCustomState } from './lifecycle.js'

/**
 * @typedef {HTMLInputElement & {
 *   ariaControlsElements: readonly Element[] | null,
 *   ariaActiveDescendantElement: Element | null,
 * }} ReflectingInput
 */

/**
 * @param {Element} element
 * @returns {boolean}
 */
const isEnabled = (element) => element.getAttribute('aria-disabled') !== 'true'

/**
 * @param {HTMLElement} host Receives `:state(open)` through `internals`.
 * @param {ElementInternals} internals
 * @param {object} config
 * @param {(list: Element) => HTMLElement[]} config.getOptions
 * @param {() => string} config.getAutocomplete The `aria-autocomplete` value.
 * @param {() => boolean} [config.opensOnClick] Whether clicking the input opens the popup.
 * @param {(reason: { escape: boolean, trigger: boolean }) => void} [config.onClose] Runs after
 *   the popup closes.
 * @param {() => void} [config.onPointerLeave] Runs when the pointer leaves the popup.
 * @param {() => { input: Element | null, surface: Element | null }} [config.findParts] Finds the
 *   parts the host would bind now. Until the host rebinds, a part it has since replaced or moved
 *   must not act for the host.
 */
export function createPickerPopup(
  host,
  internals,
  { getOptions, getAutocomplete, opensOnClick = () => true, onClose, onPointerLeave, findParts }
) {
  const semantics = createAttributeTracker()
  const highlighting = createAttributeTracker()
  const filtering = createAttributeTracker()
  const sequencing = createAttributeTracker()
  /** @type {Set<HTMLElement>} Options taken out of sequential focus. */
  const unsequenced = new Set()

  /** @type {ReflectingInput | null} */
  let input = null
  /** @type {HTMLElement | null} */
  let surface = null
  /** @type {HTMLElement | null} */
  let highlighted = null
  /** @type {Set<Element>} Elements whose `hidden` attribute may be overridden. */
  const filtered = new Set()
  /** @type {(option: HTMLElement) => boolean} */
  let matches = () => true
  let open = false
  /** Whether Escape is closing the popup. */
  let escaping = false
  /** Whether a trigger button is closing the popup. */
  let toggling = false

  /**
   * Sets an element-reflecting ARIA property while remembering the authored attribute, so that
   * releasing the input restores it unless another host has taken it over.
   * @param {ReflectingInput} target
   * @param {string} attribute
   * @param {'ariaControlsElements' | 'ariaActiveDescendantElement'} property
   * @param {Element | null} element
   */
  const reflect = (target, attribute, property, element) => {
    if (!element) {
      // Without an element, the authored value stands again.
      semantics.set(target, attribute, semantics.getBeforeBinding(target, attribute, { ignoreOwnChanges: true }))
      return
    }
    // Setting the property reflects as an empty attribute, which the tracker then owns.
    semantics.set(target, attribute, '')
    if (property === 'ariaControlsElements') target.ariaControlsElements = [element]
    else target.ariaActiveDescendantElement = element
  }

  /** @returns {Element | null} */
  const findList = () =>
    surface?.matches('[role="listbox"]')
      ? surface
      : (surface?.querySelector('[role="listbox"]') ?? null)

  const findOptions = () => {
    const list = findList()
    return list ? getOptions(list) : []
  }

  /** The options the highlight can move to. */
  const findNavigable = () =>
    findOptions().filter((option) => isEnabled(option) && !option.closest('[hidden]'))

  const isOpen = () => Boolean(surface?.matches(':popover-open'))

  /** Whether the input's state keeps the popup closed. */
  const isLocked = () => Boolean(input && (input.matches(':disabled') || input.readOnly))

  /** Whether the bound parts are still the ones the host would bind. */
  const isCurrent = () => {
    if (!input || !surface) return false
    if (!host.contains(input) || !host.contains(surface)) return false
    if (!findParts) return true
    const parts = findParts()
    return parts.input === input && parts.surface === surface
  }

  /** @param {EventTarget | null} node */
  const isInside = (node) =>
    node instanceof Node && (host.contains(node) || Boolean(surface?.contains(node)))

  /**
   * @param {EventTarget | null} target
   * @returns {HTMLElement | null} The option of this popup that contains `target`.
   */
  const optionFrom = (target) => {
    if (!(target instanceof Node) || !isCurrent()) return null
    return findOptions().find((option) => option.contains(target)) ?? null
  }

  /**
   * @param {HTMLElement | null} option
   * @param {{ scroll?: boolean }} [options]
   */
  const highlight = (option, { scroll = true } = {}) => {
    if (highlighted && highlighted !== option) highlighting.release(highlighted)
    highlighted = option
    if (input) reflect(input, 'aria-activedescendant', 'ariaActiveDescendantElement', option)
    if (!option) return
    highlighting.set(option, 'data-highlighted', '')
    if (scroll) option.scrollIntoView({ block: 'nearest' })
  }

  /**
   * @param {Element} element
   * @param {boolean} hidden
   */
  const setHidden = (element, hidden) => {
    filtered.add(element)
    filtering.set(
      element,
      'hidden',
      hidden ? '' : filtering.getBeforeBinding(element, 'hidden', { ignoreOwnChanges: true })
    )
  }

  const applyFilter = () => {
    const list = findList()
    const options = findOptions()
    for (const option of options) setHidden(option, !matches(option))

    for (const group of list?.querySelectorAll('[role="group"]') ?? []) {
      const empty = !options.some(
        (option) => group.contains(option) && !option.hasAttribute('hidden')
      )
      setHidden(group, empty)
    }

    const anyVisible = options.some((option) => !option.closest('[hidden]'))
    for (const part of surface?.querySelectorAll('[data-empty]') ?? []) {
      filtered.add(part)
      // An author may start the part hidden, so showing it removes the attribute.
      filtering.set(part, 'hidden', anyVisible ? '' : null)
    }

    // Nodes that left the managed collection get their own `hidden` back at once.
    const managed = new Set([
      ...options,
      ...(list?.querySelectorAll('[role="group"]') ?? []),
      ...(surface?.querySelectorAll('[data-empty]') ?? []),
    ])
    for (const element of filtered) {
      if (managed.has(element)) continue
      filtering.release(element)
      filtered.delete(element)
    }
  }

  const releaseFilter = () => {
    for (const element of filtered) filtering.release(element)
    filtered.clear()
  }

  /** Keeps Tab from reaching the options, which never take focus. */
  const syncTabStops = () => {
    const options = new Set(findOptions())
    for (const option of unsequenced) {
      if (options.has(option)) continue
      sequencing.release(option)
      unsequenced.delete(option)
    }
    for (const option of options) {
      // Also true for buttons and links without a `tabindex` attribute.
      if (option.tabIndex < 0) continue
      sequencing.set(option, 'tabindex', '-1')
      unsequenced.add(option)
    }
  }

  /** @param {boolean} next */
  const syncOpen = (next) => {
    const closed = open && !next
    open = next
    syncCustomState(internals, 'open', next)
    if (input) semantics.set(input, 'aria-expanded', next ? 'true' : 'false')
    if (next) return
    highlight(null)
    releaseFilter()
    if (closed) onClose?.({ escape: escaping, trigger: toggling })
  }

  /** Reconciles filtering, the highlight and the input's semantics. */
  const refresh = () => {
    if (!input) return
    const list = findList()
    semantics.set(input, 'role', 'combobox', { defaultOnly: true })
    semantics.set(input, 'aria-autocomplete', getAutocomplete())
    reflect(input, 'aria-controls', 'ariaControlsElements', list)
    syncTabStops()
    syncOpen(isOpen())
    if (!open) return
    applyFilter()
    if (highlighted && !findNavigable().includes(highlighted)) highlight(null)
  }

  /** @returns {boolean} Whether the popup is open afterwards. */
  const show = () => {
    if (!input || !surface?.isConnected) return false
    if (isOpen()) return true
    if (isLocked()) return false
    // The source is the popup's implicit anchor.
    const source = /** @type {HTMLElement} */ (input)
    surface.showPopover(
      /** @type {Parameters<HTMLElement['showPopover']>[0]} */ (
        /** @type {unknown} */ ({ source })
      )
    )
    refresh()
    return isOpen()
  }

  const hide = () => {
    if (isOpen()) surface?.hidePopover()
    syncOpen(false)
  }

  /**
   * Moves the highlight, opening a closed popup first. Moving past either end
   * clears it, so that the next move wraps around.
   * @param {1 | -1} direction
   */
  const move = (direction) => {
    const wasOpen = isOpen()
    if (!show()) return
    const options = findNavigable()
    const end = direction > 0 ? options[0] : options[options.length - 1]
    if (!wasOpen) {
      const selected = options.find((option) => option.getAttribute('aria-selected') === 'true')
      highlight(selected ?? end ?? null)
      return
    }
    const index = highlighted ? options.indexOf(highlighted) : -1
    highlight((index < 0 ? end : options[index + direction]) ?? null)
  }

  /** @param {KeyboardEvent} event */
  const isPlainKey = (event) =>
    !(event.defaultPrevented || event.isComposing) &&
    !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)

  /**
   * Listens on the host, so that Escape works from every control of the picker.
   * @param {Event} event
   */
  const onEscape = (event) => {
    const keyboard = /** @type {KeyboardEvent} */ (event)
    if (keyboard.key !== 'Escape' || !isPlainKey(keyboard) || !isOpen()) return
    // Also keeps a search input's text and an enclosing dialog or popover open.
    keyboard.preventDefault()
    // Focus can't stay in the closed popup, and leaving the host reverts the text.
    if (surface?.contains(/** @type {Node | null} */ (keyboard.target))) input?.focus()
    escaping = true
    hide()
    escaping = false
  }

  /** @param {KeyboardEvent} event */
  const onArrowKey = (event) => {
    if (!isPlainKey(event)) return
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    if (!input || isLocked()) return
    event.preventDefault()
    move(event.key === 'ArrowDown' ? 1 : -1)
  }

  /**
   * @param {EventTarget | null} target
   * @returns {boolean} Whether `target` is in a button of the host that invokes the surface.
   */
  const isTrigger = (target) => {
    const button = /** @type {(HTMLButtonElement & { commandForElement?: Element | null }) | null} */ (
      target instanceof Element ? target.closest('button') : null
    )
    return Boolean(button && host.contains(button) && button.commandForElement === surface)
  }

  /** @param {PointerEvent} event */
  const onPointerDown = (event) => {
    const target = /** @type {Node} */ (event.target)
    // Keeps focus in the input. Scrollbars can still be dragged.
    if (isTrigger(target) || surface?.contains(target)) event.preventDefault()
  }

  /** @param {Event} event */
  const onCommand = (event) => {
    const { command } = /** @type {Event & { command?: string }} */ (event)
    if (event.target !== surface) return
    if (command !== 'toggle-popover' && command !== 'show-popover') return
    // Opening here keeps the input, not the button, as the anchor.
    event.preventDefault()
    if (command === 'toggle-popover' && isOpen()) {
      toggling = true
      hide()
      toggling = false
    } else {
      show()
    }
    input?.focus()
  }

  const release = () => {
    if (isOpen()) surface?.hidePopover()
    open = false
    syncCustomState(internals, 'open', false)
    // The input may already belong to another host, so only the tracker may touch it.
    if (highlighted) highlighting.release(highlighted)
    highlighted = null
    releaseFilter()
    for (const option of unsequenced) sequencing.release(option)
    unsequenced.clear()
    if (input) semantics.release(input)
    input = null
    surface = null
  }

  return {
    get open() {
      return isOpen()
    },

    /** The option that Enter would choose. */
    get highlighted() {
      return isOpen() && isCurrent() ? highlighted : null
    },

    /** Whether the bound parts are still the host's current ones. */
    get current() {
      return isCurrent()
    },

    optionFrom,
    highlight,
    refresh,
    show,
    hide,

    /** Highlights the first option the highlight can move to. */
    highlightFirst() {
      if (isOpen()) highlight(findNavigable()[0] ?? null)
    },

    /**
     * Sets which options stay visible. It applies while the popup is open.
     * @param {(option: HTMLElement) => boolean} predicate
     */
    filter(predicate) {
      matches = predicate
      refresh()
    },

    /**
     * Binds the parts until `signal` aborts.
     * @param {HTMLInputElement} nextInput
     * @param {HTMLElement} nextSurface A `popover="manual"` element.
     * @param {AbortSignal} signal
     */
    attach(nextInput, nextSurface, signal) {
      if (signal.aborted) return
      input = /** @type {ReflectingInput} */ (nextInput)
      surface = nextSurface
      signal.addEventListener('abort', release, { once: true })

      // The pickers don't observe `tabindex`, which an author may set later.
      const tabStops = new MutationObserver(syncTabStops)
      tabStops.observe(nextSurface, { subtree: true, attributeFilter: ['tabindex'] })
      signal.addEventListener('abort', () => tabStops.disconnect(), { once: true })

      input.addEventListener('keydown', onArrowKey, { signal })
      host.addEventListener('keydown', onEscape, { signal })
      input.addEventListener(
        'click',
        () => {
          if (opensOnClick()) show()
        },
        { signal }
      )

      surface.addEventListener('command', onCommand, { signal })
      surface.addEventListener(
        'beforetoggle',
        (event) => {
          if (event.target !== surface) return
          // Closing is settled before native focus restoration runs.
          if (/** @type {ToggleEvent} */ (event).newState === 'closed') syncOpen(false)
          // `popovertarget` and `showPopover()` open without going through `show()`.
          else if (isLocked()) event.preventDefault()
        },
        { signal }
      )
      surface.addEventListener(
        'toggle',
        (event) => {
          if (event.target === surface) refresh()
        },
        { signal }
      )
      surface.addEventListener(
        'pointermove',
        (event) => {
          const option = optionFrom(event.target)
          if (option && option !== highlighted && isEnabled(option)) {
            highlight(option, { scroll: false })
          }
        },
        { signal }
      )
      surface.addEventListener('pointerleave', () => onPointerLeave?.(), { signal })

      host.addEventListener('pointerdown', onPointerDown, { signal })
      host.addEventListener(
        'focusout',
        (event) => {
          if (!isInside(event.relatedTarget)) hide()
        },
        { signal }
      )
      host.getRootNode().addEventListener(
        'pointerdown',
        (event) => {
          if (!event.composedPath().some((node) => node === host || node === surface)) hide()
        },
        { capture: true, signal }
      )

      refresh()
    },
  }
}
