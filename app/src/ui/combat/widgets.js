// Shared building blocks for the combat assistant: dice faces, dice entry (keypad), rule chips, toggles, steppers,
// player banners. DOM only, no rules logic: classifications come from the engine.

import { h, icon } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { renderMarkdown } from '../../core/markdown.js';
import { ruleButton, openRuleSheet } from '../rule-view.js';
import { badge } from '../components/badges.js';
import { toast } from '../components/toast.js';
import { COMBAT_ICONS } from './icons.js';
import { ruleParamKind, entryComplete } from './logic.js';

/** Combat icon (decorative). */
export function cIcon(name, cls = '') {
  const s = document.createElement('span');
  s.className = `icon ${cls}`.trim();
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = COMBAT_ICONS[name] || COMBAT_ICONS.step;
  return s;
}

export const playerClass = (p) => (p === 'B' ? 'player-b' : 'player-a');

/** Player label: "Spieler A" or the player's name. */
export function playerLabel(player, players) {
  const name = players?.[player]?.name;
  return name ? t('combat.playerNamed', { player, name }) : t('combat.player', { player });
}

/** "unbestätigt" badge pointing to an OPEN_QUESTIONS id (an interpretation the engine chose). */
export function interpretationBadge(qid) {
  return badge([icon('alert'), t('badge.unconfirmed'), ` · ${qid}`], 'warn', { title: t('combat.interpretation', { id: qid }) });
}

export function callout(tone, title, ...body) {
  return h(
    'aside',
    { class: ['callout', `callout--${tone}`, 'cbt-callout'] },
    title && h('h3', { class: 'callout__title' }, icon(tone === 'info' ? 'info' : 'alert'), title),
    ...body,
  );
}

export const md = (s) => h('div', { class: 'prose', html: renderMarkdown(s) });

export function showError(e) {
  const code = e?.code;
  const key = code ? `combat.err.${code}` : null;
  const msg = key && i18n.has(key) ? i18n.t(key) : t('combat.err.generic', { msg: e?.message || String(e) });
  toast(msg, { tone: 'danger' });
  if (!code) console.error(e);
}

// ---------------------------------------------------------------------------------------------------------------
// Weapon rules

/** Display label of a weapon-rule chip (from logic.weaponRuleChips). */
export function ruleLabel(chip) {
  if (chip.unknown) return chip.token;
  if (chip.custom) return chip.raw ? `${chip.id} ${chip.raw}` : chip.id;
  let name = i18n.text('core', 'weaponRules', chip.id, 'name');
  const kind = ruleParamKind(chip.id);
  if (chip.x != null) {
    const x = kind === 'distance' ? i18n.distance(chip.x) : kind === 'threshold' ? `${chip.x}+` : String(chip.x);
    if (/\bx\+?(?=\s|$)/.test(name)) name = name.replace(/\bx\+?(?=\s|$)/, x);
    else name = `${name} ${x}`;
  }
  if (chip.distance != null) name = `${name} (${i18n.distance(chip.distance)})`;
  if (chip.only) name = `${name} (${t('combat.wr.only', { action: i18n.text('core', 'actions', chip.only, 'name') })})`;
  return name;
}

/** Chip row: each known rule opens its Regel sheet; custom/unknown tokens are shown verbatim. */
export function ruleChips(chips) {
  if (!chips.length) return null;
  return h(
    'div',
    { class: 'cbt-chips' },
    chips.map((c) =>
      c.ref
        ? h('button', { class: 'cbt-chip', type: 'button', 'aria-label': t('combat.ruleOf', { rule: ruleLabel(c) }), onClick: (e) => { e.stopPropagation(); openRuleSheet(c.ref); } }, ruleLabel(c), icon('rules'))
        : h('span', { class: ['cbt-chip', 'cbt-chip--plain'], title: c.unknown ? t('combat.wr.unknown') : t('combat.wr.custom') }, ruleLabel(c)),
    ),
  );
}

/** "A 4 · TW 3+ · SW 3/4" profile line. */
export function statLine(p, { hit } = {}) {
  const shownHit = hit ?? p.hit;
  return h(
    'span',
    { class: 'cbt-stats' },
    h('span', {}, h('abbr', { title: t('combat.stat.atkLong') }, t('combat.stat.atk')), ` ${p.atk}`),
    h('span', {}, h('abbr', { title: t('combat.stat.hitLong') }, t('combat.stat.hit')), ` ${shownHit}+`, hit != null && hit !== p.hit ? h('s', { class: 'muted' }, ` ${p.hit}+`) : null),
    h('span', {}, h('abbr', { title: t('combat.stat.dmgLong') }, t('combat.stat.dmg')), ` ${p.dmg?.[0]}/${p.dmg?.[1]}`),
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Dice

const KIND_ICON = { crit: 'crit', normal: 'normal', fail: 'fail' };

/**
 * One die face.
 * opts: kind ('crit'|'normal'|'fail'), value, auto ('accurate'|'cover'|…), marks [string], onClick, selected, suggested,
 *       target (highlight as a legal target), resolved (strike|blocked|shock|block|discard), label (aria prefix), small
 */
export function dieFace({ kind, value, via, rerolled, original, marks = [], onClick, selected, suggested, target, resolved, disabled, label, small }) {
  const k = kind || 'fail';
  const kindText = t(`combat.kind.${k}`);
  const shown = value ?? '–';
  const autoIcon = value == null && (via === 'accurate' || via === 'cover') ? cIcon(via === 'accurate' ? 'accurate' : 'cover', 'die__auto') : null;
  const aria = [label, value != null ? t('combat.die.value', { v: value }) : t(`combat.via.${via || 'auto'}`), kindText, rerolled ? t('combat.die.rerolledFrom', { v: original }) : null, ...marks, resolved ? t(`combat.resolved.${resolved}`) : null, suggested ? t('combat.suggestion') : null]
    .filter(Boolean)
    .join(', ');
  const inner = [
    h('span', { class: 'die__value' }, autoIcon || String(shown)),
    h('span', { class: 'die__kind' }, cIcon(KIND_ICON[k]), h('span', { class: 'die__kindtext' }, kindText)),
    rerolled ? h('span', { class: 'die__mark die__mark--reroll', title: t('combat.die.rerolledFrom', { v: original }) }, cIcon('reroll'), String(original ?? '')) : null,
    marks.length ? h('span', { class: 'die__marks' }, marks.join(' · ')) : null,
  ];
  const cls = ['die', `die--${k}`, { 'is-selected': selected, 'is-suggested': suggested, 'is-target': target, 'is-resolved': !!resolved, 'die--small': small }];
  if (onClick && !disabled) {
    return h('button', { class: cls, type: 'button', 'aria-label': aria, 'aria-pressed': selected ? 'true' : 'false', onClick }, inner);
  }
  return h('span', { class: cls, role: 'img', 'aria-label': aria }, inner);
}

/** Marks for an engine die (via rules, obscured, …). */
export function dieMarks(d) {
  const m = [];
  if (d.via && !['roll', 'accurate', 'cover'].includes(d.via)) m.push(t(`combat.via.${d.via}`));
  if (d.downgraded) m.push(t('combat.die.downgraded'));
  if (d.discarded) m.push(t('combat.die.discarded'));
  return m;
}

/** Engine die → dieFace props. retained: show the retained kind instead of the roll. */
export function dieProps(d, retained) {
  const kind = retained ? d.kind || 'fail' : d.roll || 'fail';
  return { kind, value: d.value, via: d.via || (d.auto ? 'accurate' : null), rerolled: d.rerolled, original: d.original, marks: dieMarks(d) };
}

/** Labelled row of dice. */
export function diceRow(items, { cls } = {}) {
  return h('div', { class: ['dice-row', cls] }, items);
}

/**
 * Dice entry slots (physical mode). classify(v) → 'crit'|'normal'|'fail' for the live colour.
 * prefix: optional labels per slot (e.g. which die is re-rolled).
 */
export function entrySlots(entry, { classify, onSelect, labels = [], active = true, autoDice = [] }) {
  const slots = entry.values.map((v, i) => {
    const kind = v != null ? classify(v) : null;
    const isActive = active && i === entry.active;
    const aria = [labels[i] || t('combat.die.n', { n: i + 1 }), v != null ? `${t('combat.die.value', { v })}, ${t(`combat.kind.${kind}`)}` : t('combat.entry.empty'), isActive ? t('combat.entry.active') : null].filter(Boolean).join(', ');
    return h(
      'button',
      { class: ['die', 'die--slot', kind ? `die--${kind}` : 'die--empty', { 'is-active': isActive }], type: 'button', 'aria-label': aria, onClick: () => onSelect(i) },
      h('span', { class: 'die__value' }, v != null ? String(v) : '?'),
      h('span', { class: 'die__kind' }, kind ? [cIcon(KIND_ICON[kind]), h('span', { class: 'die__kindtext' }, t(`combat.kind.${kind}`))] : h('span', { class: 'die__kindtext' }, labels[i] || String(i + 1))),
    );
  });
  return h('div', { class: 'dice-row dice-row--entry' }, autoDice, slots);
}

/** Big 1–6 keypad + backspace. Also listens to number keys while mounted (desktop). */
export function keypad({ onInput, onBackspace, disabled = false }) {
  const pad = h(
    'div',
    { class: 'keypad', role: 'group', 'aria-label': t('combat.entry.keypad') },
    [1, 2, 3, 4, 5, 6].map((v) => h('button', { class: 'keypad__key', type: 'button', disabled, 'aria-label': t('combat.entry.enter', { v }), onClick: () => onInput(v) }, String(v))),
    h('button', { class: 'keypad__key keypad__key--back', type: 'button', disabled, 'aria-label': t('combat.entry.backspace'), onClick: () => onBackspace() }, icon('back')),
  );
  return pad;
}

/** Global key handler for the keypad (1–6, Backspace). Returns a remover. */
export function bindKeypadKeys(handler) {
  const onKey = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.querySelector('.dialog')) return;
    if (/^[1-6]$/.test(e.key)) { e.preventDefault(); handler.input(Number(e.key)); }
    else if (e.key === 'Backspace') { e.preventDefault(); handler.backspace(); }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}

export const entryDone = entryComplete;

// ---------------------------------------------------------------------------------------------------------------
// Form controls

/** Checkbox row with label, hint and a Regel button. */
export function toggleRow({ label, hint, checked, onChange, ref, extra, disabled }) {
  const input = h('input', { type: 'checkbox', checked: !!checked, disabled, onChange: (e) => onChange(e.target.checked) });
  return h(
    'div',
    { class: ['cbt-toggle', { 'is-on': checked, 'is-disabled': disabled }] },
    h('label', { class: 'cbt-toggle__main' }, input, h('span', { class: 'cbt-toggle__box', 'aria-hidden': 'true' }), h('span', { class: 'cbt-toggle__text' }, h('span', { class: 'cbt-toggle__label' }, label), hint && h('span', { class: 'cbt-toggle__hint' }, hint))),
    extra,
    ref && ruleButton(ref),
  );
}

/** Segmented single choice (radio group). options: [{ value, label, hint?, badge? }] */
export function segmented({ name, legend, options, value, onChange, ref, suggested }) {
  return h(
    'fieldset',
    { class: 'cbt-seg' },
    h('legend', { class: 'cbt-seg__legend' }, h('span', {}, legend), ref && ruleButton(ref)),
    h(
      'div',
      { class: 'cbt-seg__opts' },
      options.map((o) =>
        h(
          'label',
          { class: ['choice', 'cbt-seg__opt', { 'is-selected': o.value === value, 'is-suggested': suggested === o.value }] },
          h('input', { type: 'radio', name, value: String(o.value), checked: o.value === value, onChange: () => onChange(o.value) }),
          h('span', { class: 'choice__text' }, h('span', { class: 'choice__label' }, o.label), o.hint && h('span', { class: 'choice__hint' }, o.hint), suggested === o.value && h('span', { class: 'cbt-suggest-tag' }, t('combat.suggestion'))),
        ),
      ),
    ),
  );
}

/** − n + stepper. */
export function stepper({ label, value, min = 0, max = 9, onChange, ref, hint }) {
  const dec = h('button', { class: 'btn btn--small cbt-stepper__btn', type: 'button', disabled: value <= min, 'aria-label': t('combat.stepper.dec', { label }), onClick: () => onChange(Math.max(min, value - 1)) }, '−');
  const inc = h('button', { class: 'btn btn--small cbt-stepper__btn', type: 'button', disabled: value >= max, 'aria-label': t('combat.stepper.inc', { label }), onClick: () => onChange(Math.min(max, value + 1)) }, '+');
  return h(
    'div',
    { class: 'cbt-stepper' },
    h('span', { class: 'cbt-stepper__text' }, h('span', { class: 'cbt-stepper__label' }, label), hint && h('span', { class: 'cbt-toggle__hint' }, hint)),
    h('span', { class: 'cbt-stepper__ctl' }, dec, h('output', { class: 'cbt-stepper__val', 'aria-live': 'polite' }, String(value)), inc),
    ref && ruleButton(ref),
  );
}

/** Player-coloured banner: who acts now. */
export function whoBanner({ player, players, opName, text }) {
  return h(
    'div',
    { class: ['cbt-who', playerClass(player)], role: 'status' },
    h('span', { class: 'cbt-who__player' }, playerLabel(player, players)),
    h('span', { class: 'cbt-who__text' }, opName ? h('strong', {}, opName) : null, opName && text ? ' · ' : null, text),
  );
}

/** Section with a title and optional Regel button. */
export function section(title, { ref, cls, badges } = {}, ...children) {
  return h('section', { class: ['cbt-section', cls] }, h('h3', { class: 'cbt-section__title' }, h('span', {}, title), badges, ref && ruleButton(ref)), ...children);
}

/** Wounds bar "LP 8/12" with injured marker. */
export function woundsLine(current, max) {
  const cur = Math.max(0, current);
  const pct = max > 0 ? Math.round((cur / max) * 100) : 0;
  return h(
    'span',
    { class: ['cbt-wounds', { 'is-injured': cur * 2 < max && cur > 0, 'is-out': cur <= 0 }], 'aria-label': t('combat.woundsAria', { cur, max }) },
    h('span', { class: 'cbt-wounds__text' }, t('combat.wounds', { cur, max })),
    h('span', { class: 'cbt-wounds__bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${pct}%` } })),
  );
}
