import {
  createAttributeTracker,
  createLifecycleController,
  normalizeGroupValue,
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
  'form',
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

  /** @type {HTMLFormElement | null} */
  #boundForm = null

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

    this.#lifecycle.onDisconnect(() => {
      observer.disconnect()
      for (const input of this.#managedInputs) {
        this.#attributes.release(input)
      }
      this.#managedInputs.clear()
      this.#boundForm = null
    })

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
   * Whether a member is enabled for parent calculations. Group-imposed
   * disabling does not change the state the parent reflects, and disabled
   * members keep their state when the parent is activated.
   * @param {HTMLInputElement} input
   * @returns {boolean}
   */
  #isMemberEnabled(input) {
    if (this.disabled) {
      return (
        this.#attributes.getBeforeBinding(input, 'disabled', {
          ignoreOwnChanges: true,
        }) === null
      )
    }
    return !input.matches(':disabled')
  }

  /**
   * Whether the parent reflects and controls a member. Read-only members are
   * left out because a parent activation is a user change.
   * @param {CheckboxEntry} member
   * @returns {boolean}
   */
  #isMemberWritable({ checkbox, input }) {
    return !checkbox.hasAttribute('readonly') && this.#isMemberEnabled(input)
  }

  /**
   * @param {CheckboxEntry[]} members
   * @param {CheckboxEntry[]} parents
   */
  #syncParents(members, parents) {
    let writableCount = 0
    let checkedCount = 0
    for (const member of members) {
      if (!this.#isMemberWritable(member)) continue
      writableCount += 1
      if (member.input.checked) checkedCount += 1
    }

    const allChecked = writableCount > 0 && checkedCount === writableCount
    const mixed = checkedCount > 0 && checkedCount < writableCount

    for (const { checkbox } of parents) {
      this.#setChecked(checkbox, allChecked)
      setCheckboxIndeterminate(checkbox, mixed)
    }
  }

  /**
   * Binds reset handling to the form owning the group's first input, which
   * includes inputs associated through the `form` attribute.
   * @param {HTMLFormElement | null} form
   */
  #syncFormBinding(form) {
    if (form === this.#boundForm) return
    const signal = this.#lifecycle.rebind()
    this.#boundForm = form
    if (!form || !signal) return

    const reconcileAfterReset = () => {
      if (!this.#connected || !this.isConnected) return
      this.#reconcile()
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
    form.addEventListener(
      'reset',
      () => {
        // The reset event fires before the form resets its controls. A
        // programmatic reset() finishes before the microtask, while a native
        // reset button can run microtasks before the controls are reset, so
        // also reconcile in a later task.
        queueMicrotask(reconcileAfterReset)
        clearTimeout(resetTimer)
        resetTimer = setTimeout(reconcileAfterReset, 0)
      },
      { signal }
    )
  }

  #reconcile() {
    const entries = this.#findEntries()
    this.#syncDisabled(entries.inputs)
    syncCustomState(this.#internals, 'disabled', this.disabled)
    this.#syncFormBinding(entries.inputs[0]?.form ?? null)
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
      const nextChecked = target.checked
      for (const member of entries.members) {
        if (!this.#isMemberWritable(member)) continue
        this.#setChecked(member.checkbox, nextChecked)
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
