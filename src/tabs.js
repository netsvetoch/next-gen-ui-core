import {
  createLifecycleController,
  observeDirectChildren,
  setAttributeIfChanged,
  toggleAttributeIfChanged,
} from './lifecycle.js'

const FOCUSGROUP_VALUE = 'tablist nomemory wrap'
const HOST_CHILD_ATTRIBUTE_FILTER = ['role', 'aria-labelledby']
const TAB_ATTRIBUTE_FILTER = ['id', 'role', 'type', 'disabled']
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
 * direct `[role="tablist"]` and direct `[role="tabpanel"]` children.
 */
export class NguiTabsElement extends HTMLElement {
  #lifecycle = createLifecycleController()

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

  /** @type {WeakSet<HTMLElement>} */
  #ownedFocusgroup = new WeakSet()

  /** @type {WeakSet<HTMLElement>} */
  #ownedTabindex = new WeakSet()

  /** @type {WeakSet<HTMLButtonElement>} */
  #ownedFocusgroupstart = new WeakSet()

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
      this.#selectedTab.disabled ||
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
    })

    this.#reconcile()
  }

  disconnectedCallback() {
    this.#lifecycle.disconnect()
    this.#listenersBound = false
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
        this.#tablistObserver.observe(tablist, { childList: true })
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

  /** @param {HTMLElement | null} previous */
  #releaseTablist(previous) {
    if (previous && this.#ownedFocusgroup.has(previous)) {
      previous.removeAttribute('focusgroup')
      this.#ownedFocusgroup.delete(previous)
    }
  }

  /** @param {HTMLButtonElement} tab */
  #releaseTab(tab) {
    if (this.#ownedFocusgroupstart.has(tab)) {
      tab.removeAttribute('focusgroupstart')
      this.#ownedFocusgroupstart.delete(tab)
    }
  }

  /** @param {HTMLElement} panel */
  #releasePanel(panel) {
    if (this.#ownedTabindex.has(panel)) {
      panel.removeAttribute('tabindex')
      this.#ownedTabindex.delete(panel)
    }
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
    if (tab.disabled || !isTabButton(tab)) {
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
    const enabledPairs = pairs.filter((pair) => !pair.tab.disabled)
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
    if (nextTablist !== this.#tablist || (nextTablist && !this.#listenersBound)) {
      if (nextTablist !== this.#tablist) {
        this.#releaseTablist(this.#tablist)
      }
      const signal = this.#lifecycle.rebind()
      this.#tablist = nextTablist
      this.#listenersBound = false
      if (nextTablist) {
        if (!nextTablist.hasAttribute('focusgroup')) {
          this.#ownedFocusgroup.add(nextTablist)
          setAttributeIfChanged(nextTablist, 'focusgroup', FOCUSGROUP_VALUE)
        }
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
    const nextTabSet = new Set(tabs)
    const nextPanelSet = new Set(panels)

    for (const previousTab of this.#boundTabs) {
      if (!nextTabSet.has(previousTab)) {
        this.#releaseTab(previousTab)
      }
    }
    for (const previousPanel of this.#boundPanels) {
      if (!nextPanelSet.has(previousPanel)) {
        this.#releasePanel(previousPanel)
      }
    }
    this.#boundTabs = nextTabSet
    this.#boundPanels = nextPanelSet

    const pairs = this.#buildPairs(tabs, panels)
    const enabledPairs = pairs.filter((pair) => !pair.tab.disabled)

    const currentValid = enabledPairs.some((pair) => pair.tab === this.#selectedTab)
    if (!currentValid) {
      const marked = enabledPairs.find(
        (pair) => pair.tab.getAttribute('aria-selected') === 'true'
      )
      this.#selectedTab = marked?.tab ?? enabledPairs[0]?.tab ?? null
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
    const selectedTab =
      enabledPairs.find((pair) => pair.tab === this.#selectedTab)?.tab ?? null
    const selectedPair =
      selectedTab ? pairs.find((pair) => pair.tab === selectedTab) ?? null : null
    const enabledPanels = new Set(enabledPairs.map((pair) => pair.panel))

    for (const tab of tabs) {
      const isSelected = tab === selectedTab
      setAttributeIfChanged(tab, 'aria-selected', isSelected ? 'true' : 'false')
      if (isSelected && !tab.hasAttribute('focusgroupstart')) {
        this.#ownedFocusgroupstart.add(tab)
      }
      toggleAttributeIfChanged(tab, 'focusgroupstart', isSelected)
    }

    for (const panel of panels) {
      if (selectedPair && panel === selectedPair.panel) {
        if (panel.hasAttribute('hidden')) {
          panel.removeAttribute('hidden')
        }
        if (hasFocusableContent(panel)) {
          if (this.#ownedTabindex.has(panel)) {
            panel.removeAttribute('tabindex')
            this.#ownedTabindex.delete(panel)
          }
        } else if (!panel.hasAttribute('tabindex')) {
          this.#ownedTabindex.add(panel)
          setAttributeIfChanged(panel, 'tabindex', '0')
        }
      } else {
        if (this.#ownedTabindex.has(panel)) {
          panel.removeAttribute('tabindex')
          this.#ownedTabindex.delete(panel)
        }
        if (enabledPanels.has(panel)) {
          setAttributeIfChanged(panel, 'hidden', 'until-found')
        } else {
          setAttributeIfChanged(panel, 'hidden', '')
        }
      }
    }
  }
}
