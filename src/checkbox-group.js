import {
  createAttributeTracker,
  createLifecycleController,
  normalizeGroupValue,
  observeFormReset,
  syncCustomState,
  toggleAttributeIfChanged,
} from './lifecycle.js'
import { CHECKED_WRITTEN, NguiCheckboxElement } from './checkbox.js'

const OBSERVED_SUBTREE_ATTRIBUTE_FILTER = [
  'parent',
  'value',
  'disabled',
  'readonly',
  'type',
  'name',
  'checked',
]

/**
 * @typedef {{ checkbox: Element, input: HTMLInputElement }} CheckboxEntry
 */

/**
 * @param {Element} checkbox
 * @returns {HTMLInputElement | null}
 */
function findDirectCheckboxInput(checkbox) {
  for (const child of checkbox.children) {
    if (child instanceof HTMLInputElement && child.type === 'checkbox') {
      return child
    }
  }
  return null
}

/**
 * @param {Element} checkbox
 * @param {boolean} indeterminate
 */
function setCheckboxIndeterminate(checkbox, indeterminate) {
  toggleAttributeIfChanged(checkbox, 'indeterminate', indeterminate)
  if (checkbox instanceof NguiCheckboxElement) {
    checkbox.indeterminate = indeterminate
  }
}

/**
 * Autonomous custom element coordinating native checkboxes in its light DOM
 * as one scriptable value, with an optional parent checkbox, nested-group
 * isolation and group-level disabling.
 */
export class NguiCheckboxGroupElement extends HTMLElement {
  static observedAttributes = ['disabled']

  /** @type {ElementInternals} */
  #internals

  #lifecycle = createLifecycleController()
  #attributes = createAttributeTracker()

  /** @type {Set<HTMLInputElement>} */
  #managedInputs = new Set()

  #connected = false

  /** Set while the group writes `checked`, to ignore its own notifications. */
  #writing = false

  constructor() {
    super()
    this.#internals = this.attachInternals()
  }

  /** @returns {string[]} */
  get value() {
    /** @type {string[]} */
    const values = []
    for (const { input } of this.#findEntries().members) {
      if (input.checked) values.push(input.value)
    }
    return values
  }

  /** @param {Iterable<string> | string | null | undefined} value */
  set value(value) {
    const selected = new Set(normalizeGroupValue(value))
    const entries = this.#findEntries()
    for (const { checkbox, input } of entries.members) {
      this.#setChecked(checkbox, selected.has(input.value))
    }
    this.#syncParents(entries.members, entries.parents)
  }

  /** @returns {boolean} */
  get disabled() {
    return this.hasAttribute('disabled')
  }

  /** @param {boolean} value */
  set disabled(value) {
    toggleAttributeIfChanged(this, 'disabled', Boolean(value))
  }

  connectedCallback() {
    /** @type {Array<['value' | 'disabled', unknown]>} */
    const replayed = []
    for (const property of /** @type {const} */ (['value', 'disabled'])) {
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

    const observer = new MutationObserver(() => {
      if (this.#connected) this.#reconcile()
    })
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: OBSERVED_SUBTREE_ATTRIBUTE_FILTER,
    })
    // Enclosing fieldsets disable members from outside the subtree, through
    // `disabled` or by which child is their first legend. Moving an ancestor
    // reconnects the group, so the set found here stays current.
    for (let node = this.parentElement; node; node = node.parentElement) {
      if (node instanceof HTMLFieldSetElement) {
        observer.observe(node, { childList: true, attributeFilter: ['disabled'] })
      }
    }

    this.#lifecycle.onDisconnect(() => {
      observer.disconnect()
      for (const input of this.#managedInputs) {
        this.#attributes.release(input)
      }
      this.#managedInputs.clear()
    })

    observeFormReset(
      this,
      () => this.#findEntries().inputs,
      () => this.#reconcile(),
      signal
    )

    this.#reconcile()

    for (const [property, value] of replayed) {
      if (property === 'value') {
        this.value = /** @type {Iterable<string> | string | null | undefined} */ (value)
      } else {
        this.disabled = Boolean(value)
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
    syncCustomState(this.#internals, 'disabled', this.disabled)
    if (this.#connected) this.#reconcile()
  }

  /** Recalculates parents after a script write to a checkbox, without events. */
  [CHECKED_WRITTEN]() {
    if (this.#writing || !this.#connected) return
    const entries = this.#findEntries()
    this.#syncParents(entries.members, entries.parents)
  }

  /**
   * @param {Element} checkbox
   * @param {boolean} checked
   */
  #setChecked(checkbox, checked) {
    const input = findDirectCheckboxInput(checkbox)
    if (input) input.checked = checked
    if (checkbox instanceof NguiCheckboxElement) {
      this.#writing = true
      checkbox.checked = checked
      this.#writing = false
    }
  }

  /**
   * @returns {{ members: CheckboxEntry[], parents: CheckboxEntry[], inputs: HTMLInputElement[] }}
   */
  #findEntries() {
    /** @type {CheckboxEntry[]} */
    const members = []
    /** @type {CheckboxEntry[]} */
    const parents = []

    for (const element of this.querySelectorAll('ngui-checkbox')) {
      if (element.closest('ngui-checkbox-group') !== this) continue
      const input = findDirectCheckboxInput(element)
      if (!input) continue
      const entry = { checkbox: element, input }
      if (element.hasAttribute('parent')) {
        parents.push(entry)
      } else {
        members.push(entry)
      }
    }

    /** @type {HTMLInputElement[]} */
    const inputs = []
    for (const { input } of members) inputs.push(input)
    for (const { input } of parents) inputs.push(input)
    return { members, parents, inputs }
  }

  /** @param {HTMLInputElement[]} inputs */
  #syncDisabled(inputs) {
    const nextInputs = new Set(inputs)
    for (const input of this.#managedInputs) {
      if (!nextInputs.has(input)) this.#attributes.release(input)
    }
    this.#managedInputs = nextInputs

    if (this.disabled) {
      for (const input of inputs) {
        const authored = this.#attributes.getBeforeBinding(input, 'disabled', {
          ignoreOwnChanges: true,
        })
        this.#attributes.set(input, 'disabled', authored ?? '')
      }
    } else {
      for (const input of inputs) {
        this.#attributes.release(input)
      }
    }
  }

  /**
   * The members the parent reflects and controls, with their current
   * selection. Disabled members are left out, whatever disables them, as are
   * read-only ones because a parent activation is a user change.
   * @param {CheckboxEntry[]} members
   */
  #writableSelection(members) {
    const writable = members.filter(
      ({ checkbox, input }) => !checkbox.hasAttribute('readonly') && !input.matches(':disabled')
    )
    const checkedCount = writable.filter(({ input }) => input.checked).length
    return {
      writable,
      allChecked: writable.length > 0 && checkedCount === writable.length,
      mixed: checkedCount > 0 && checkedCount < writable.length,
    }
  }

  /**
   * @param {CheckboxEntry[]} members
   * @param {CheckboxEntry[]} parents
   */
  #syncParents(members, parents) {
    const { allChecked, mixed } = this.#writableSelection(members)
    for (const { checkbox } of parents) {
      this.#setChecked(checkbox, allChecked)
      setCheckboxIndeterminate(checkbox, mixed)
    }
  }

  #reconcile() {
    const entries = this.#findEntries()
    this.#syncDisabled(entries.inputs)
    syncCustomState(this.#internals, 'disabled', this.disabled)
    this.#syncParents(entries.members, entries.parents)
  }

  /** @param {Event} event */
  #onChange(event) {
    if (!this.#connected || !this.isConnected) return
    const target = event.target
    if (!(target instanceof HTMLInputElement) || target.type !== 'checkbox') return

    const checkbox = target.closest('ngui-checkbox')
    if (!(checkbox instanceof HTMLElement)) return
    if (checkbox.closest('ngui-checkbox-group') !== this) return

    const entries = this.#findEntries()
    const parent = entries.parents.find(
      (entry) => entry.checkbox === checkbox && entry.input === target
    )
    if (parent) {
      // The parent's native toggle may start from a state not yet recalculated.
      const { writable, allChecked } = this.#writableSelection(entries.members)
      for (const member of writable) {
        this.#setChecked(member.checkbox, !allChecked)
      }
      this.#syncParents(entries.members, entries.parents)
      return
    }

    const member = entries.members.find(
      (entry) => entry.checkbox === checkbox && entry.input === target
    )
    if (!member) return
    this.#syncParents(entries.members, entries.parents)
  }
}
