import {
  createAttributeTracker,
  createLifecycleController,
  observeDirectChildren,
} from './lifecycle.js'

const FOCUSGROUP_VALUE = 'tablist nomemory wrap'
const HOST_CHILD_ATTRIBUTE_FILTER = ['role', 'aria-labelledby', 'tabindex']
const TAB_ATTRIBUTE_FILTER = ['id', 'role', 'type', 'disabled', 'tabindex']
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  'iframe',
  'summary',
  '[tabindex]',
  '[contenteditable]:not([contenteditable="false"])',
].join(', ')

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
 * @param {Element} element
 * @returns {element is HTMLElement}
 */
function isTablist(element) {
  return element instanceof HTMLElement && element.getAttribute('role') === 'tablist'
}

/**
 * @param {Element} element
 * @returns {element is HTMLButtonElement}
 */
function isTabButton(element) {
  return (
    element instanceof HTMLButtonElement &&
    element.getAttribute('type')?.toLowerCase() === 'button' &&
    element.getAttribute('role') === 'tab' &&
    Boolean(element.id)
  )
}

/**
 * @param {Element} element
 * @returns {element is HTMLElement}
 */
function isTabpanel(element) {
  return element instanceof HTMLElement && element.getAttribute('role') === 'tabpanel'
}

/**
 * @param {HTMLElement} candidate
 * @returns {boolean}
 */
function isRenderedFocusCandidate(candidate) {
  if (candidate instanceof HTMLAreaElement) {
    // Image map areas can receive focus through their image without a box of their own.
    const mapName = candidate.closest('map')?.getAttribute('name')
    const root = candidate.getRootNode()
    return Boolean(
      mapName &&
      (root instanceof Document || root instanceof ShadowRoot) &&
      root.querySelector(`img[usemap="#${CSS.escape(mapName)}"]`)
        ?.checkVisibility({ visibilityProperty: true })
    )
  }
  return candidate.checkVisibility({ visibilityProperty: true })
}

/**
 * @param {Element} candidate
 * @returns {candidate is HTMLInputElement}
 */
function isRadioButton(candidate) {
  return candidate instanceof HTMLInputElement && candidate.type === 'radio'
}

/**
 * Whether a radio button is eligible to be its group's sequential focus stop.
 * Disabled, hidden, inert, and explicitly non-tabbable radios are ignored by
 * the browser when it picks the stop for a radio group.
 * @param {HTMLInputElement} radio
 * @returns {boolean}
 */
function isFocusableRadioGroupMember(radio) {
  return (
    radio.tabIndex >= 0 &&
    !radio.matches(':disabled') &&
    !radio.closest('[hidden], [inert]') &&
    isRenderedFocusCandidate(radio)
  )
}

/**
 * Native radio groups expose only one Tab stop: the checked radio if one is
 * focusable, otherwise the first focusable radio in the group. An unchecked
 * radio is not a keyboard stop when its group's stop lives elsewhere.
 * @param {HTMLInputElement} radio
 * @returns {boolean}
 */
function isRadioGroupTabStop(radio) {
  if (radio.checked) return true
  const name = radio.getAttribute('name')
  // Radios without a non-empty name are not grouped and each is its own stop.
  if (!name) return true
  const root = radio.getRootNode()
  if (
    !(root instanceof Document) &&
    !(root instanceof ShadowRoot) &&
    !(root instanceof DocumentFragment) &&
    !(root instanceof Element)
  ) {
    return true
  }
  /** @type {HTMLInputElement[]} */
  const group = []
  for (const member of root.querySelectorAll('input')) {
    if (
      !isRadioButton(member) ||
      member.getAttribute('name') !== name ||
      member.form !== radio.form
    ) {
      continue
    }
    if (member === radio) {
      group.push(member)
    } else if (isFocusableRadioGroupMember(member)) {
      group.push(member)
    }
  }
  if (group.some((member) => member.checked)) return false
  return group[0] === radio
}

/**
 * Returns whether the given visible panel contains any descendant that
 * participates in sequential keyboard navigation.
 * @param {HTMLElement} panel
 * @returns {boolean}
 */
function hasFocusableContent(panel) {
  for (const candidate of panel.querySelectorAll(FOCUSABLE_SELECTOR)) {
    if (
      !(candidate instanceof HTMLElement) ||
      candidate.tabIndex < 0 ||
      candidate.matches(':disabled')
    ) {
      continue
    }
    const hiddenAncestor = candidate.closest('[hidden], [inert]')
    if ((!hiddenAncestor || !panel.contains(hiddenAncestor)) && isRenderedFocusCandidate(candidate)) {
      if (isRadioButton(candidate) && !isRadioGroupTabStop(candidate)) {
        continue
      }
      return true
    }
  }
  return false
}

/**
 * @typedef {{ tab: HTMLButtonElement, panel: HTMLElement }} TabPair
 */

/**
 * Autonomous custom element coordinating single selection, accessible state,
 * native `focusgroup` keyboard navigation, and panel visibility across a
 * direct `[role="tablist"]` and direct, block-level `[role="tabpanel"]` children.
 */
export class NguiTabsElement extends HTMLElement {
  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {HTMLElement | null} */
  #tablist = null

  #listenersBound = false

  /** @type {HTMLButtonElement | null} */
  #selectedTab = null

  /** @type {MutationObserver | null} */
  #tablistObserver = null

  /** @type {MutationObserver | null} */
  #hostAttributeObserver = null

  /** @type {MutationObserver | null} */
  #tabAttributeObserver = null

  /** @type {MutationObserver | null} */
  #fieldsetObserver = null

  /** @type {MutationObserver | null} */
  #panelContentObserver = null

  /** @type {HTMLElement | null} */
  #observedPanel = null

  /** @type {Set<HTMLButtonElement>} */
  #boundTabs = new Set()

  /** @type {Set<HTMLElement>} */
  #boundPanels = new Set()

  /** @returns {string | null} */
  get selectedId() {
    if (!this.#selectedTab || !this.#tablist) return null
    if (
      this.#tablist.parentElement !== this ||
      this.#selectedTab.parentElement !== this.#tablist ||
      this.#selectedTab.matches(':disabled') ||
      !this.#selectedTab.id
    ) {
      return null
    }
    return this.#selectedTab.id
  }

  connectedCallback() {
    const connectionSignal = this.#lifecycle.connect()
    this.#listenersBound = false

    this.addEventListener(
      'beforematch',
      (event) => {
        this.#onBeforeMatch(event)
      },
      { signal: connectionSignal }
    )

    this.#tablistObserver = new MutationObserver(() => {
      this.#reconcile()
    })
    this.#hostAttributeObserver = new MutationObserver(() => {
      this.#reconcile()
    })
    this.#tabAttributeObserver = new MutationObserver(() => {
      this.#reconcile()
    })
    this.#fieldsetObserver = new MutationObserver(() => {
      this.#reconcile()
    })
    for (let ancestor = this.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor instanceof HTMLFieldSetElement) {
        this.#fieldsetObserver.observe(ancestor, {
          attributes: true,
          attributeFilter: ['disabled'],
          // Changing the first legend can change which descendants are disabled.
          childList: true,
        })
      }
    }
    this.#panelContentObserver = new MutationObserver((records) => {
      const panel = this.#observedPanel
      if (panel?.parentElement !== this) return

      // Ignore changes to the panel attributes managed by the component itself.
      if (records.some(({ target, attributeName }) =>
        target !== panel || (attributeName !== 'tabindex' && attributeName !== 'hidden')
      )) {
        this.#syncPanelTabStop(panel, true)
      }
    })

    this.#lifecycle.onDisconnect(
      observeDirectChildren(this, () => {
        this.#reconcile()
      })
    )
    this.#lifecycle.onDisconnect(() => {
      this.#tablistObserver?.disconnect()
      this.#tablistObserver = null
      this.#hostAttributeObserver?.disconnect()
      this.#hostAttributeObserver = null
      this.#tabAttributeObserver?.disconnect()
      this.#tabAttributeObserver = null
      this.#fieldsetObserver?.disconnect()
      this.#fieldsetObserver = null
      this.#panelContentObserver?.disconnect()
      this.#panelContentObserver = null
      this.#observedPanel = null
    })

    this.#reconcile()
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    this.#listenersBound = false

    // Keep the selection for reconnection, but release the attributes now.
    if (this.#tablist) this.#attributes.release(this.#tablist)
    for (const tab of this.#boundTabs) {
      this.#attributes.release(tab)
    }
    for (const panel of this.#boundPanels) {
      this.#attributes.release(panel)
    }
    this.#boundTabs.clear()
    this.#boundPanels.clear()
  }

  /** @returns {HTMLElement | null} */
  #findTablist() {
    for (const child of this.children) {
      if (isTablist(child)) {
        return child
      }
    }
    return null
  }

  /**
   * @param {HTMLElement | null} tablist
   * @returns {HTMLButtonElement[]}
   */
  #findTabs(tablist) {
    if (!tablist) return []
    /** @type {HTMLButtonElement[]} */
    const tabs = []
    for (const child of tablist.children) {
      if (isTabButton(child)) {
        tabs.push(child)
      }
    }
    return tabs
  }

  /** @returns {HTMLElement[]} */
  #findPanels() {
    /** @type {HTMLElement[]} */
    const panels = []
    for (const child of this.children) {
      if (isTabpanel(child)) {
        panels.push(child)
      }
    }
    return panels
  }

  /**
   * Pairs each direct tab button with the first unclaimed direct panel whose
   * `aria-labelledby` references that tab's ID.
   * @param {HTMLButtonElement[]} tabs
   * @param {HTMLElement[]} panels
   * @returns {TabPair[]}
   */
  #buildPairs(tabs, panels) {
    /** @type {Set<HTMLElement>} */
    const claimed = new Set()
    /** @type {TabPair[]} */
    const pairs = []

    for (const tab of tabs) {
      const panel = panels.find(
        (candidate) =>
          !claimed.has(candidate) &&
          splitTokens(candidate.getAttribute('aria-labelledby')).includes(tab.id)
      )
      if (panel) {
        claimed.add(panel)
        pairs.push({ tab, panel })
      }
    }

    return pairs
  }

  /**
   * @param {HTMLButtonElement[]} tabs
   * @param {TabPair[]} pairs
   * @returns {TabPair[]}
   */
  #syncTabAvailability(tabs, pairs) {
    const pairedTabs = new Set(pairs.map(({ tab }) => tab))
    for (const tab of tabs) {
      // Native focusgroup skips disabled buttons. Restore authored state before
      // checking whether a newly paired tab is eligible for selection.
      this.#attributes.set(tab, 'disabled', pairedTabs.has(tab) ? null : 'disabled', {
        defaultOnly: true,
      })
    }
    return pairs.filter(({ tab }) => !tab.matches(':disabled'))
  }

  #observeHostChildAttributes() {
    if (!this.#hostAttributeObserver) return
    this.#hostAttributeObserver.disconnect()
    for (const child of this.children) {
      if (child instanceof HTMLElement) {
        this.#hostAttributeObserver.observe(child, {
          attributes: true,
          attributeFilter: HOST_CHILD_ATTRIBUTE_FILTER,
        })
      }
    }
  }

  /** @param {HTMLElement | null} tablist */
  #observeTablist(tablist) {
    if (this.#tablistObserver) {
      this.#tablistObserver.disconnect()
      if (tablist) {
        this.#tablistObserver.observe(tablist, tablist instanceof HTMLFieldSetElement
          ? { childList: true, attributes: true, attributeFilter: ['disabled'] }
          : { childList: true }
        )
      }
    }
    if (this.#tabAttributeObserver) {
      this.#tabAttributeObserver.disconnect()
      if (tablist) {
        for (const child of tablist.children) {
          if (child instanceof HTMLElement) {
            this.#tabAttributeObserver.observe(child, {
              attributes: true,
              attributeFilter: TAB_ATTRIBUTE_FILTER,
            })
          }
        }
      }
    }
  }

  /** @param {HTMLElement | null} panel */
  #observePanelContent(panel) {
    if (panel === this.#observedPanel) return
    this.#panelContentObserver?.disconnect()
    this.#observedPanel = panel
    if (panel) {
      this.#panelContentObserver?.observe(panel, {
        childList: true,
        subtree: true,
        attributes: true,
      })
    }
  }

  /**
   * @param {HTMLElement} panel
   * @param {boolean} isSelected
   */
  #syncPanelTabStop(panel, isSelected) {
    // A hidden-until-found panel can still be a tab stop if it has a tabindex.
    // A visible panel without a tab stop inside it needs to be reachable itself.
    const needsTabStop = isSelected && !hasFocusableContent(panel)
    this.#attributes.set(panel, 'tabindex', needsTabStop ? '0' : null, {
      defaultOnly: isSelected && !needsTabStop,
    })
  }

  /**
   * @param {HTMLElement} tablist
   * @param {Event} event
   */
  #onTabInteraction(tablist, event) {
    if (
      !this.isConnected ||
      this.#tablist !== tablist ||
      tablist.parentElement !== this
    ) {
      return
    }
    const target = event.target
    if (!(target instanceof Element)) return
    const tab = target.closest('button[role="tab"]')
    if (!(tab instanceof HTMLButtonElement) || tab.parentElement !== tablist) {
      return
    }
    if (tab.matches(':disabled') || !isTabButton(tab)) {
      return
    }
    this.#select(tab)
  }

  /** @param {Event} event */
  #onBeforeMatch(event) {
    if (!this.isConnected) return
    const target = event.target
    if (!(target instanceof HTMLElement) || target.parentElement !== this || !isTabpanel(target)) {
      return
    }
    this.#selectMatchingPair((pair) => pair.panel === target)
  }

  /** @param {HTMLButtonElement} tab */
  #select(tab) {
    const tablist = this.#tablist
    if (!tablist || tablist.parentElement !== this || tab.parentElement !== tablist) {
      return
    }
    this.#selectMatchingPair((pair) => pair.tab === tab)
  }

  /** @param {(pair: TabPair) => boolean} predicate */
  #selectMatchingPair(predicate) {
    const tablist = this.#tablist
    if (!tablist || tablist.parentElement !== this) {
      return
    }
    const tabs = this.#findTabs(tablist)
    const panels = this.#findPanels()
    const pairs = this.#buildPairs(tabs, panels)
    const enabledPairs = this.#syncTabAvailability(tabs, pairs)
    const match = enabledPairs.find(predicate)
    if (!match) return
    if (this.#selectedTab === match.tab) {
      this.#sync(tabs, panels, pairs, enabledPairs)
      return
    }
    this.#selectedTab = match.tab
    this.#sync(tabs, panels, pairs, enabledPairs)
  }

  #reconcile() {
    this.#observeHostChildAttributes()

    const nextTablist = this.#findTablist()
    const tablistChanged = nextTablist !== this.#tablist
    if (tablistChanged || (nextTablist && !this.#listenersBound)) {
      if (tablistChanged && this.#tablist) {
        this.#attributes.release(this.#tablist)
      }
      const signal = this.#lifecycle.rebind()
      this.#tablist = nextTablist
      this.#listenersBound = false
      if (nextTablist) {
        this.#attributes.set(nextTablist, 'focusgroup', FOCUSGROUP_VALUE, { defaultOnly: true })
        if (signal) {
          const onInteract = (/** @type {Event} */ event) =>
            this.#onTabInteraction(nextTablist, event)
          nextTablist.addEventListener('click', onInteract, { signal })
          nextTablist.addEventListener('focusin', onInteract, { signal })
          this.#listenersBound = true
        }
      }
    }

    this.#observeTablist(nextTablist)

    const tabs = this.#findTabs(nextTablist)
    const panels = this.#findPanels()
    const pairs = this.#buildPairs(tabs, panels)
    const enabledPairs = this.#syncTabAvailability(tabs, pairs)

    const selectedPair = enabledPairs.find(({ tab }) =>
      tab === this.#selectedTab || (tablistChanged && tab.id === this.#selectedTab?.id)
    )
    if (selectedPair) {
      this.#selectedTab = selectedPair.tab
    } else {
      // Read authored selection only when there is no existing selection to recover.
      // Unpaired tabs may already have been rendered unselected before their panels arrived.
      const authoredPair = this.#selectedTab === null
        ? enabledPairs.find(({ tab }) =>
            this.#attributes.getBeforeBinding(tab, 'aria-selected', {
              ignoreOwnChanges: true,
            }) === 'true'
          )
        : undefined
      this.#selectedTab = authoredPair?.tab ?? enabledPairs[0]?.tab ?? null
    }

    this.#sync(tabs, panels, pairs, enabledPairs)
  }

  /**
   * @param {HTMLButtonElement[]} tabs
   * @param {HTMLElement[]} panels
   * @param {TabPair[]} pairs
   * @param {TabPair[]} enabledPairs
   */
  #sync(tabs, panels, pairs, enabledPairs) {
    const nextTabSet = new Set(tabs)
    const nextPanelSet = new Set(panels)
    for (const previousTab of this.#boundTabs) {
      if (!nextTabSet.has(previousTab)) {
        this.#attributes.release(previousTab)
      }
    }
    for (const previousPanel of this.#boundPanels) {
      if (!nextPanelSet.has(previousPanel)) {
        this.#attributes.release(previousPanel)
      }
    }
    this.#boundTabs = nextTabSet
    this.#boundPanels = nextPanelSet

    const selectedTab =
      enabledPairs.find((pair) => pair.tab === this.#selectedTab)?.tab ?? null
    const selectedPanel =
      selectedTab ? pairs.find((pair) => pair.tab === selectedTab)?.panel ?? null : null
    const enabledPanels = new Set(enabledPairs.map((pair) => pair.panel))

    for (const tab of tabs) {
      const isSelected = tab === selectedTab
      // Let focusgroup navigate enabled buttons using their normal tab order.
      this.#attributes.set(tab, 'tabindex', tab.tabIndex === 0 ? tab.getAttribute('tabindex') : null, {
        defaultOnly: tab.matches(':disabled'),
      })
      this.#attributes.set(tab, 'aria-selected', isSelected ? 'true' : 'false')
      this.#attributes.set(
        tab,
        'focusgroupstart',
        isSelected ? this.#attributes.getBeforeBinding(tab, 'focusgroupstart') ?? '' : null
      )
    }

    for (const panel of panels) {
      const isSelected = panel === selectedPanel
      if (isSelected) {
        this.#attributes.set(panel, 'hidden', null)
      } else {
        this.#attributes.set(panel, 'hidden', enabledPanels.has(panel) ? 'until-found' : '')
      }
      this.#syncPanelTabStop(panel, isSelected)
    }
    this.#observePanelContent(selectedPanel)
  }
}
