/**
 * Shared plain-HTML field pattern used by the Input, Field and Form recipes.
 * It needs no library module or library stylesheet. The author script keeps
 * `aria-invalid`, the error reference and the visible error in sync with
 * `:user-invalid` or a reported custom error because Chrome Canary does not expose native validity to the
 * accessibility tree on its own.
 */

let instanceCounter = 0;

/**
 * @param {string} prefix
 */
export function nextRecipeId(prefix) {
  instanceCounter += 1;
  return `${prefix}-${instanceCounter}`;
}

export const fieldPatternCss = `
  .recipe-field {
    display: grid;
    gap: 0.35rem;
    max-inline-size: 24rem;
    font-family: system-ui, sans-serif;
  }
  .recipe-field label {
    color: #0f172a;
    font-weight: 600;
  }
  .recipe-control {
    box-sizing: border-box;
    inline-size: 100%;
    padding: 0.55rem 0.65rem;
    border: 2px solid #64748b;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    font: inherit;
  }
  .recipe-control:focus-visible {
    outline: 3px solid #1d4ed8;
    outline-offset: 2px;
  }
  .recipe-control:user-invalid {
    border-color: #b91c1c;
  }
  .recipe-control:user-valid {
    border-color: #15803d;
  }
  .recipe-description {
    margin: 0;
    color: #475569;
    font-size: 0.875rem;
  }
  .recipe-error {
    margin: 0;
    color: #b91c1c;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .recipe-field-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-block-start: 0.25rem;
  }
  .recipe-field-button {
    appearance: none;
    border: 2px solid #334155;
    border-radius: 6px;
    background: #ffffff;
    color: #0f172a;
    padding: 0.5rem 0.9rem;
    font: inherit;
    cursor: pointer;
  }
  .recipe-field-button--primary {
    border-color: #0f766e;
    background: #0f766e;
    color: #ffffff;
  }
  .recipe-field-button:focus-visible {
    outline: 3px solid #be123c;
    outline-offset: 2px;
  }
  .recipe-status {
    display: block;
    margin-block-start: 0.25rem;
    color: #334155;
    font-size: 0.875rem;
  }
`;

/**
 * @param {{
 *   id: string,
 *   label: string,
 *   name: string,
 *   type?: string,
 *   description: string,
 *   errorMessage: string,
 *   required?: boolean,
 *   autocomplete?: string,
 *   placeholder?: string,
 * }} options
 */
export function fieldPatternHtml({
  id,
  label,
  name,
  type = 'text',
  description,
  errorMessage,
  required = true,
  autocomplete = '',
  placeholder = '',
}) {
  const controlId = `${id}-control`;
  const descriptionId = `${id}-description`;
  const errorId = `${id}-error`;
  const attributes = [
    `id="${controlId}"`,
    `name="${name}"`,
    `type="${type}"`,
    'class="recipe-control"',
    `aria-describedby="${descriptionId}"`,
  ];
  if (required) attributes.push('required');
  if (autocomplete) attributes.push(`autocomplete="${autocomplete}"`);
  if (placeholder) attributes.push(`placeholder="${placeholder}"`);

  return `
    <div class="recipe-field" data-recipe-field>
      <label for="${controlId}">${label}</label>
      <input ${attributes.join(' ')} />
      <p id="${descriptionId}" class="recipe-description">${description}</p>
      <p id="${errorId}" class="recipe-error" hidden>${errorMessage}</p>
    </div>
  `;
}

/**
 * Wires every `[data-recipe-field]` inside `root` using native validation and
 * `:user-invalid`. Shows one author-written error (or a custom validity
 * message, from the time it is reported until it is cleared) and references it
 * only while the error is visible.
 * @param {ParentNode} root
 */
export function bindFieldPatterns(root) {
  for (const field of root.querySelectorAll('[data-recipe-field]')) {
    bindFieldPattern(field);
  }
}

/**
 * @param {Element} field
 */
function bindFieldPattern(field) {
  const control = field.querySelector('.recipe-control');
  const description = field.querySelector('.recipe-description');
  const error = field.querySelector('.recipe-error');

  if (
    !(
      control instanceof HTMLInputElement ||
      control instanceof HTMLTextAreaElement ||
      control instanceof HTMLSelectElement
    )
  ) {
    return;
  }
  if (!(error instanceof HTMLElement)) return;

  const descriptionId = description instanceof HTMLElement ? description.id : '';
  const errorId = error.id;
  const defaultMessage = error.textContent ?? '';

  /** @param {boolean} invalid */
  const apply = (invalid) => {
    error.hidden = !invalid;
    if (invalid) {
      error.textContent =
        control.validity.customError && control.validationMessage
          ? control.validationMessage
          : defaultMessage;
      control.setAttribute('aria-invalid', 'true');
      const ids = [descriptionId, errorId].filter(Boolean).join(' ');
      if (ids) control.setAttribute('aria-describedby', ids);
    } else {
      error.textContent = defaultMessage;
      control.removeAttribute('aria-invalid');
      if (descriptionId) control.setAttribute('aria-describedby', descriptionId);
      else control.removeAttribute('aria-describedby');
    }
  };

  // reportValidity() alone does not set `:user-invalid`, so remember a reported
  // custom error and keep it exposed until the message is cleared.
  let reported = false;
  const sync = () => {
    reported &&= control.validity.customError;
    apply(reported || control.matches(':user-invalid'));
  };
  const syncSoon = () => {
    sync();
    queueMicrotask(sync);
  };

  // `invalid` fires on submit or reportValidity(), including server errors from
  // setCustomValidity(), so expose the message immediately.
  control.addEventListener('invalid', () => {
    reported = control.validity.customError;
    apply(true);
  });
  control.addEventListener('input', sync);
  control.addEventListener('change', sync);
  control.addEventListener('blur', syncSoon);

  const form = control.form;
  if (form) {
    form.addEventListener('submit', () => queueMicrotask(sync));
    // `reset` fires before the values and user validity are restored, and a
    // microtask can still run too early, so resync in a later task.
    form.addEventListener('reset', () => setTimeout(sync));
  }

  sync();
}
