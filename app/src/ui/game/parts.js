// Shared game-area widgets: player tag, dice input (physical/virtual), pass-the-phone gate, step panel.
import { h, icon, fill, add, clear } from '../dom.js';
import { t } from '../../core/i18n.js';
import { app } from '../app.js';
import { ruleButton } from '../rule-view.js';
import { playerName } from './store.js';

export const diceMode = () => app.store.getState().settings?.diceMode || 'physical';
const rollD6 = () => 1 + Math.floor(Math.random() * 6); // UI-side rng; the engine never rolls by itself

/** Inline player label in the player's colour. */
export function playerTag(engine, p, extra = '') {
  return h('span', { class: ['player-tag', p === 'A' ? 'player-a' : 'player-b'] }, playerName(engine, p), extra);
}

/** Panel with a title, optional Regel button (ref) and body. */
export function stepPanel({ title, kicker, ruleRef, rulePack = 'core', body = [], actions = [] }) {
  return h(
    'section',
    { class: 'panel game-step' },
    kicker && h('p', { class: 'game-step__kicker' }, kicker),
    h('div', { class: 'game-step__head' }, h('h2', { class: 'panel__title' }, title), ruleRef && ruleButton(ruleRef, { contextPack: rulePack })),
    ...[body].flat(),
    actions.length ? h('div', { class: 'btn-row btn-row--end game-step__actions' }, actions) : null,
  );
}

// Stepper buttons show only a sign: screen readers get a spoken label instead.
const SIGN_LABEL = { '−': 'game.a11y.decrease', '+': 'game.a11y.increase' };
export const button = (label, onClick, { primary = false, danger = false, small = false, disabled = false, iconName, ariaLabel } = {}) =>
  h('button', { type: 'button', class: ['btn', { 'btn--primary': primary, 'btn--danger': danger, 'btn--small': small }], onClick, disabled, 'aria-label': ariaLabel || (SIGN_LABEL[label] ? t(SIGN_LABEL[label]) : null) }, iconName && icon(iconName), label);

/**
 * One D6 per entry in `labels` (e.g. one per player for a roll-off).
 * Physical: tap 1–6 per die. Virtual: one "Würfeln" button. Calls onChange(values[]) whenever all dice have a value.
 */
export function diceInput({ labels, onChange, values: initial = [] }) {
  const values = labels.map((_, i) => initial[i] ?? null);
  const wrap = h('div', { class: 'dice-input' });
  const draw = () => {
    const virtual = diceMode() === 'virtual';
    fill(wrap, 
      ...labels.map((label, i) =>
        h(
          'div',
          { class: 'dice-input__row' },
          h('span', { class: 'dice-input__label' }, label),
          virtual
            ? h('span', { class: ['die', { 'die--empty': values[i] == null }], 'aria-label': t('game.dice.value', { n: values[i] ?? '–' }) }, values[i] ?? '–')
            : h(
                'div',
                { class: 'die-pick', role: 'group', 'aria-label': label },
                [1, 2, 3, 4, 5, 6].map((n) =>
                  h('button', { type: 'button', class: ['die', 'die--btn', { 'is-selected': values[i] === n }], 'aria-pressed': String(values[i] === n), onClick: () => set(i, n) }, String(n)),
                ),
              ),
        ),
      ),
      virtual ? h('div', { class: 'btn-row' }, button(t('game.dice.roll'), rollAll, { primary: true, iconName: 'dice' })) : null,
    );
  };
  const set = (i, n) => {
    values[i] = n;
    draw();
    if (values.every((v) => v != null)) onChange([...values]);
  };
  const rollAll = () => {
    labels.forEach((_, i) => (values[i] = rollD6()));
    draw();
    onChange([...values]);
  };
  draw();
  return wrap;
}

/**
 * Pass-the-phone gate for a secret choice. Shows "hand the device to X", then renders content(done) on reveal.
 * content(done) must call done() when the player has finished; the gate then hides the content again.
 */
export function secretGate({ engine, player, content, onDone }) {
  const wrap = h('div', { class: ['secret-gate', player === 'A' ? 'player-a' : 'player-b'] });
  const showCover = () =>
    fill(wrap, 
      h('div', { class: 'secret-gate__cover' }, icon('lock'), h('p', { class: 'secret-gate__msg' }, t('game.secret.handTo', { name: playerName(engine, player) })), button(t('game.secret.reveal', { name: playerName(engine, player) }), showContent, { primary: true })),
    );
  const showContent = () => {
    fill(wrap, 
      content(() => {
        fill(wrap, h('div', { class: 'secret-gate__cover' }, icon('lock'), h('p', { class: 'secret-gate__msg' }, t('game.secret.hidden'))));
        onDone?.();
      }),
    );
  };
  showCover();
  return wrap;
}

/** Simple checkbox list. items: [{value, label, hint?, disabled?}] */
export function checkList({ items, selected, onToggle, max }) {
  return h(
    'div',
    { class: 'choices choices--check' },
    items.map((it) =>
      h(
        'label',
        { class: ['choice', { 'is-selected': selected.has(it.value), 'is-disabled': it.disabled }] },
        h('input', {
          type: 'checkbox',
          checked: selected.has(it.value),
          disabled: it.disabled || (!selected.has(it.value) && max != null && selected.size >= max),
          onChange: () => onToggle(it.value),
        }),
        h('span', { class: 'choice__text' }, h('span', { class: 'choice__label' }, it.label), it.hint && h('span', { class: 'choice__hint' }, it.hint)),
        it.extra || null,
      ),
    ),
  );
}

/** Radio list. items: [{value, label, hint?, extra?}] */
export function radioList({ name, items, value, onChange }) {
  // The list keeps its own highlight in sync, so callers need not re-render on every pick.
  const pick = (ev, v) => {
    for (const el of wrap.children) el.classList.toggle('is-selected', el === ev.target.closest('.choice'));
    onChange(v);
  };
  const wrap = h(
    'div',
    { class: 'choices', role: 'radiogroup' },
    items.map((it) =>
      h(
        'label',
        { class: ['choice', { 'is-selected': it.value === value }] },
        h('input', { type: 'radio', name, value: it.value, checked: it.value === value, onChange: (ev) => pick(ev, it.value) }),
        h('span', { class: 'choice__text' }, h('span', { class: 'choice__label' }, it.label), it.hint && h('span', { class: 'choice__hint' }, it.hint)),
        it.extra || null,
      ),
    ),
  );
  return wrap;
}
