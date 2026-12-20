/**
 * The option model shared by the collection pickers, so they find options, read
 * labels and match text the same way.
 */

const TYPEAHEAD_TIMEOUT = 500

/**
 * Returns the options below `root` in document order, skipping those that
 * belong to a nested `ngui-*` host.
 * @param {Element} root
 * @param {{ requireValue?: boolean }} [options] `requireValue` also skips options
 *   without a non-empty `data-value`.
 * @returns {HTMLElement[]}
 */
export function getOptions(root, { requireValue = false } = {}) {
  return Array.from(
    /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[role="option"]'))
  ).filter((option) => {
    if (requireValue && !option.getAttribute('data-value')) return false
    for (let parent = option.parentElement; parent !== root; parent = parent.parentElement) {
      if (!parent || parent.localName.startsWith('ngui-')) return false
    }
    return true
  })
}

/**
 * @param {Element} option
 * @returns {boolean} Whether the option may become selected.
 */
export const isEnabled = (option) => option.getAttribute('aria-disabled') !== 'true'

/**
 * Picks the one option that stands for each value: the first enabled one, or
 * the first when all are disabled. Only it shows the value as selected.
 * @param {HTMLElement[]} options
 * @returns {Map<string, HTMLElement>}
 */
export function canonicalOptions(options) {
  /** @type {Map<string, HTMLElement>} */
  const canonical = new Map()
  for (const option of options) {
    const value = option.getAttribute('data-value') ?? ''
    const current = canonical.get(value)
    if (!current || (!isEnabled(current) && isEnabled(option))) canonical.set(value, option)
  }
  return canonical
}

/**
 * @param {Element} option
 * @returns {string}
 */
export function labelOf(option) {
  return option.getAttribute('data-label') || (option.textContent ?? '').trim()
}

/**
 * Creates a locale-aware matcher that ignores case, accents and punctuation.
 * An empty query matches every label.
 * @param {string | null | undefined} lang An invalid tag falls back to the default locale.
 * @param {'contains' | 'starts-with'} [mode]
 * @returns {(label: string, query: string) => boolean}
 */
export function createMatcher(lang, mode = 'contains') {
  // The default locale is part of the key so that a changed browser language
  // is picked up. The number of distinct `lang` values on a page is small.
  const key = `${mode}|${lang || ''}|${lang ? '' : (globalThis.navigator?.language ?? '')}`
  let matcher = matchers.get(key)
  if (!matcher) {
    matcher = buildMatcher(lang, mode)
    matchers.set(key, matcher)
  }
  return matcher
}

/** @type {Map<string, (label: string, query: string) => boolean>} */
const matchers = new Map()

/**
 * @param {string | null | undefined} lang
 * @param {'contains' | 'starts-with'} mode
 * @returns {(label: string, query: string) => boolean}
 */
function buildMatcher(lang, mode) {
  /** @type {Intl.CollatorOptions} */
  const options = { usage: 'search', sensitivity: 'base', ignorePunctuation: true }
  let collator
  try {
    collator = new Intl.Collator(lang || undefined, options)
  } catch {
    collator = new Intl.Collator(undefined, options)
  }

  return (label, query) => {
    // Composed forms keep an accented letter the same length as a plain one.
    const text = label.normalize()
    const search = query.normalize()
    if (!search) return true
    const last = mode === 'starts-with' ? 0 : text.length - search.length
    for (let start = 0; start <= last; start++) {
      if (collator.compare(text.slice(start, start + search.length), search) === 0) return true
    }
    return false
  }
}

/**
 * Keeps the typed text for moving through options by label. It resets after a
 * pause, without a timer to clean up.
 */
export function createTypeahead() {
  let buffer = ''
  let typedAt = 0
  /** @type {HTMLElement | null} The option that was current when typing began. */
  let origin = null

  const isActive = () => buffer !== '' && performance.now() - typedAt < TYPEAHEAD_TIMEOUT

  return {
    /** Whether typing is in progress, so that Space extends it. */
    get active() {
      return isActive()
    },

    reset() {
      buffer = ''
      origin = null
    },

    /**
     * Adds a typed character and finds the next matching option, wrapping around.
     * @param {string} character
     * @param {HTMLElement[]} options
     * @param {HTMLElement | null} current
     * @param {(label: string, query: string) => boolean} startsWith
     * @returns {HTMLElement | null}
     */
    search(character, options, current, startsWith) {
      if (!isActive()) {
        buffer = ''
        origin = current
      }
      buffer += character
      typedAt = performance.now()

      // A repeated character cycles through the options with that initial.
      const repeated = Array.from(buffer).every((typed) => typed === character)
      const query = repeated ? character : buffer
      const from = repeated ? current : origin
      const start = from ? options.indexOf(from) + 1 : 0
      for (let offset = 0; offset < options.length; offset++) {
        const option = options[(start + offset) % options.length]
        if (startsWith(labelOf(option), query)) return option
      }
      return null
    },
  }
}

/**
 * Observes changes that affect which options exist below `root`, their labels
 * or their state, and returns a teardown function. Changes made in the same
 * turn arrive as one callback in a microtask.
 * @param {Element} root
 * @param {() => void} onChange
 * @returns {() => void}
 */
export function observeOptions(root, onChange) {
  const observer = new MutationObserver(() => {
    onChange()
  })
  observer.observe(root, {
    childList: true,
    subtree: true,
    // Labels come from text, so editing an existing text node changes them.
    characterData: true,
    attributeFilter: ['role', 'data-value', 'data-label', 'aria-disabled'],
  })
  return () => observer.disconnect()
}
