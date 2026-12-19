// Form controls for the roster editor. Values commit on "change" (blur / enter), not on every keystroke.
//
//   textField({ label, value, onCommit, placeholder, hint, required })
//   numberField({ label, abbr, value, onCommit, min, max, step, hint })     empty input commits null
//   textArea({ label, value, onCommit, rows, hint })
//   toggleField({ label, hint, checked, onChange })
//   chipToggle({ label, pressed, onToggle })
//   iconButton(iconName, label, onClick, { danger, disabled })

import { h, icon } from '../dom.js';

let seq = 0;
const nextId = () => `rf-${(++seq).toString(36)}`;

function wrap(id, label, control, { hint, abbr, cls } = {}) {
  const hintId = hint ? `${id}-h` : null;
  if (hintId) control.setAttribute('aria-describedby', hintId);
  return h(
    'div',
    { class: ['rf', cls] },
    h('label', { class: 'rf__label', for: id }, abbr ? h('span', { class: 'rf__abbr' }, abbr) : null, h('span', { class: abbr ? 'rf__long' : null }, label)),
    control,
    hint && h('p', { class: 'rf__hint', id: hintId }, hint),
  );
}

export function textField({ label, value = '', onCommit, placeholder, hint, required = false, cls, autocomplete = 'off' }) {
  const id = nextId();
  const input = h('input', { class: 'rf__input', id, type: 'text', value: value ?? '', placeholder, autocomplete, required, 'aria-invalid': required && !String(value ?? '').trim() ? 'true' : null });
  input.addEventListener('change', () => {
    const v = input.value.trim();
    if (required) input.setAttribute('aria-invalid', v ? 'false' : 'true');
    onCommit?.(v);
  });
  return wrap(id, label, input, { hint, cls });
}

export function numberField({ label, abbr, value, onCommit, min, max, step = 1, hint, cls, required = true }) {
  const id = nextId();
  const missing = value === null || value === undefined || value === '';
  const input = h('input', {
    class: 'rf__input rf__input--num',
    id,
    type: 'number',
    inputmode: step === 1 ? 'numeric' : 'decimal',
    min,
    max,
    step,
    value: missing ? '' : String(value),
    'aria-invalid': required && missing ? 'true' : null,
  });
  input.addEventListener('change', () => {
    const raw = input.value.trim();
    const n = raw === '' ? null : Number(raw);
    const v = n === null || Number.isFinite(n) ? n : null;
    input.setAttribute('aria-invalid', required && v === null ? 'true' : 'false');
    onCommit?.(v);
  });
  return wrap(id, label, input, { hint, abbr, cls: ['rf--num', cls] });
}

export function textArea({ label, value = '', onCommit, rows = 3, hint, placeholder, cls }) {
  const id = nextId();
  const ta = h('textarea', { class: 'rf__input rf__textarea', id, rows, placeholder });
  ta.value = value ?? '';
  ta.addEventListener('change', () => onCommit?.(ta.value));
  return wrap(id, label, ta, { hint, cls });
}

export function toggleField({ label, hint, checked = false, onChange }) {
  const id = nextId();
  const hintId = hint ? `${id}-h` : null;
  const input = h('input', { class: 'rf-toggle__input', id, type: 'checkbox', role: 'switch', checked, 'aria-describedby': hintId });
  input.addEventListener('change', () => onChange?.(input.checked));
  return h(
    'div',
    { class: 'rf rf-toggle' },
    h('label', { class: 'rf-toggle__row', for: id }, input, h('span', { class: 'rf-toggle__track', 'aria-hidden': 'true' }), h('span', { class: 'rf-toggle__label' }, label)),
    hint && h('p', { class: 'rf__hint', id: hintId }, hint),
  );
}

export function chipToggle({ label, pressed = false, onToggle }) {
  const b = h('button', { class: ['rf-chip', { 'is-on': pressed }], type: 'button', 'aria-pressed': String(pressed) }, pressed ? icon('check') : null, label);
  b.addEventListener('click', () => onToggle?.(!pressed));
  return b;
}

export function iconButton(iconName, label, onClick, { danger = false, disabled = false } = {}) {
  return h('button', { class: ['icon-btn', { 'icon-btn--danger': danger }], type: 'button', 'aria-label': label, title: label, disabled, onClick }, icon(iconName));
}
