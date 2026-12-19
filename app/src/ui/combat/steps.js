// Step widgets shared by the Shoot and Fight assistants: dice entry, re-rolls and the retain step.
// They render engine data and turn player input into engine actions; the engine validates and decides.

import { h, icon } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { ruleButton } from '../rule-view.js';
import { applyRetain } from '../../engine/combat.js';
import {
  createDiceEntry, entryInput, entrySelect, entryBackspace, entryComplete, rerollMode, rerollableValues, rerollTargets, togglePick, cpStatus,
} from './logic.js';
import { cIcon, dieFace, dieProps, diceRow, entrySlots, keypad, bindKeypadKeys, interpretationBadge, callout, playerClass } from './widgets.js';
// ---------------------------------------------------------------------------------------------------------------
// Re-roll sources

const SOURCE_REF = {
  balanced: 'core/weaponRules:balanced',
  ceaseless: 'core/weaponRules:ceaseless',
  relentless: 'core/weaponRules:relentless',
  command: 'core/ploys:command-re-roll',
  'ammo-resupply': 'core/actions:ammo-resupply',
};
export const sourceRef = (s) => SOURCE_REF[s] || null;
export function sourceLabel(s) {
  const ref = SOURCE_REF[s];
  if (!ref) return s;
  const [, rest] = ref.split('/');
  const [coll, id] = rest.split(':');
  return i18n.text('core', coll, id, 'name');
}

// ---------------------------------------------------------------------------------------------------------------
// Dice entry (physical) with keypad

/**
 * Slots + keypad bound to `holder[key]` (an entry from createDiceEntry). Re-renders through api after each input.
 * classify(v) → kind for the live colour. Returns { nodes } for the body and { pad } (keypad) for the footer.
 */
export function entryBlock({ api, holder, key, classify, labels, autoDice }) {
  const entry = holder[key];
  const update = (fn) => {
    holder[key] = fn(holder[key]);
    api.rerender();
  };
  api.onRerender(bindKeypadKeys({ input: (v) => update((e) => entryInput(e, v)), backspace: () => update(entryBackspace) }));
  return {
    nodes: [
      entrySlots(entry, { classify, labels, autoDice, onSelect: (i) => update((e) => entrySelect(e, i)) }),
      entry.values.length ? h('p', { class: 'cbt-hint' }, t('combat.entry.hint')) : null,
    ],
    pad: entry.values.length ? keypad({ onInput: (v) => update((e) => entryInput(e, v)), onBackspace: () => update(entryBackspace) }) : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Re-rolls

/**
 * Re-roll step for one pool.
 * @param {object} p
 *  dice, options {sources, rerollable, suggestion}, side ('attack'|'defence'|'attacker'|'defender'), sel (mutable UI state),
 *  classify(v), diceMode, cp, player, spent (command re-rolls used by this player), retainedView,
 *  onApply(action), onEnd(), api, title, endLabel
 * @returns {{ body: Node[], foot: Node[], pad: Node|null }}
 */
export function rerollStep(p) {
  const { dice, options, sel, api, diceMode, classify, player } = p;
  const sources = options.sources || [];
  const rerollable = options.rerollable || [];
  const can = new Set(rerollable);
  const cp = cpStatus(p.cp, player, p.spent || 0);
  const sug = options.suggestion?.type === 'reroll' ? options.suggestion : null;
  const mode = sel.source ? rerollMode(sel.source) : null;
  // Ceaseless: choosing a result preselects every die showing it; the player may then leave some out
  if (mode === 'any-of-value' && sel.value != null && sel.valueFor !== sel.value) {
    sel.dice = dice.filter((d) => can.has(d.id) && d.value === sel.value).map((d) => d.id);
    sel.valueFor = sel.value;
  }
  if (sel.value == null) sel.valueFor = null;
  const targets = sel.source ? rerollTargets(dice, rerollable, { source: sel.source, dice: sel.dice, value: sel.value }) : [];
  const targetKey = `${sel.source}|${targets.join(',')}`;
  if (diceMode === 'physical' && sel.entryKey !== targetKey) {
    sel.entry = createDiceEntry(targets.length);
    sel.entryKey = targetKey;
  }
  const choose = (patch) => {
    Object.assign(sel, patch);
    api.rerender();
  };
  const dieNo = (id) => dice.findIndex((d) => d.id === id) + 1;
  const sugText = sug
    ? t('combat.reroll.suggest', {
        source: sourceLabel(sug.source),
        dice: sug.value != null ? t('combat.reroll.allOfValue', { v: sug.value }) : (sug.dice || []).map((id) => t('combat.die.n', { n: dieNo(id) })).join(', '),
      })
    : t('combat.reroll.suggestNone');

  const pool = diceRow(
    dice.map((d, i) => {
      const pickable = sel.source && can.has(d.id) && (mode !== 'any-of-value' || (sel.value != null && d.value === sel.value));
      const isTarget = targets.includes(d.id);
      return dieFace({
        ...dieProps(d, false),
        label: t('combat.die.n', { n: i + 1 }),
        onClick: pickable ? () => choose({ dice: togglePick(sel.dice, d.id, sel.source) }) : null,
        selected: isTarget,
        suggested: !sel.source && sug && (sug.dice || []).includes(d.id),
        target: pickable && !isTarget,
      });
    }),
  );

  const srcButtons = h(
    'div',
    { class: 'cbt-sources' },
    sources.map((s) => {
      const isCmd = s === 'command';
      const disabled = isCmd && !cp.enough;
      return h(
        'div',
        { class: ['cbt-source', { 'is-on': sel.source === s, 'is-suggested': sug?.source === s && !sel.source }] },
        h(
          'button',
          { class: 'cbt-source__btn', type: 'button', disabled, 'aria-pressed': sel.source === s ? 'true' : 'false', onClick: () => choose({ source: sel.source === s ? null : s, dice: [], value: null }) },
          cIcon('reroll'),
          h('span', { class: 'cbt-source__name' }, sourceLabel(s)),
          h('span', { class: 'cbt-source__hint' }, t(`combat.reroll.mode.${rerollMode(s)}`)),
          isCmd ? h('span', { class: 'badge badge--brass' }, t('badge.cp', { n: 1 })) : null,
        ),
        sourceRef(s) && ruleButton(sourceRef(s)),
      );
    }),
  );

  const cpNote = cp.known
    ? h('p', { class: ['cbt-hint', { 'cbt-hint--danger': !cp.enough }] }, cp.enough ? t('combat.cp.have', { player, n: cp.remaining }) : t('combat.cp.notEnough', { player, n: cp.remaining }))
    : null;

  const body = [
    h('div', { class: ['cbt-pool', playerClass(player)] }, h('h4', { class: 'cbt-pool__title' }, p.title), pool),
    h('p', { class: 'cbt-suggest' }, cIcon('step'), sugText, sug && !sel.source ? h('button', { class: 'btn btn--small', type: 'button', onClick: () => choose({ source: sug.source, dice: sug.dice ? [...sug.dice] : [], value: sug.value ?? null }) }, t('combat.reroll.takeSuggestion')) : null),
    sources.length ? h('h4', { class: 'cbt-subtitle' }, t('combat.reroll.sources')) : h('p', { class: 'muted' }, t('combat.reroll.none')),
    srcButtons,
    cpNote,
  ];
  let pad = null;
  if (sel.source) {
    if (mode === 'any-of-value') {
      const vals = rerollableValues(dice, rerollable);
      body.push(
        h('p', { class: 'cbt-hint' }, t('combat.reroll.pickValue')),
        h('div', { class: 'cbt-values' }, vals.map((v) => h('button', { class: ['keypad__key', { 'is-on': sel.value === v }], type: 'button', 'aria-pressed': sel.value === v ? 'true' : 'false', onClick: () => choose({ value: v }) }, String(v)))),
      );
    } else {
      body.push(h('p', { class: 'cbt-hint' }, t(mode === 'one' ? 'combat.reroll.pickOne' : 'combat.reroll.pickAny')));
    }
    if (targets.length && diceMode === 'physical') {
      const labels = targets.map((id) => t('combat.reroll.slotLabel', { n: dieNo(id), v: dice.find((d) => d.id === id)?.value }));
      const eb = entryBlock({ api, holder: sel, key: 'entry', classify, labels });
      body.push(h('h4', { class: 'cbt-subtitle' }, t('combat.reroll.enterNew')), eb.nodes);
      pad = eb.pad;
    }
  }
  const ready = targets.length > 0 && (diceMode === 'virtual' || entryComplete(sel.entry));
  const action = () => {
    const a = { type: 'reroll', side: p.side, source: sel.source };
    if (mode === 'any-of-value') { a.value = sel.value; a.dice = [...targets]; }
    else a.dice = [...sel.dice];
    if (diceMode === 'physical') a.values = [...sel.entry.values];
    return a;
  };
  const foot = [
    h(
      'div',
      { class: 'cbt-foot__row' },
      h('button', { class: 'btn btn--ghost', type: 'button', onClick: p.onEnd }, p.endLabel || t('combat.reroll.end')),
      h('button', { class: 'btn btn--primary', type: 'button', disabled: !ready, onClick: () => p.onApply(action()) }, cIcon('reroll'), diceMode === 'virtual' ? t('combat.reroll.rollNow') : t('combat.reroll.apply')),
    ),
  ];
  return { body, foot, pad };
}

// ---------------------------------------------------------------------------------------------------------------
// Retain

const RETAIN_RULES = ['punishing', 'rending', 'severe'];

/**
 * Retain choices for one pool (Punishing, Rending, Severe, Obscured discard). sel.choices is prefilled with the
 * engine's suggestion (shown as such) and stays editable.
 * @returns {{ body: Node[], choices: () => object, valid: boolean }}
 */
export function retainBlock({ dice, profile, options, sel, api, obscured = false, player, title }) {
  if (!sel.init) {
    const s = options.suggestion || {};
    sel.choices = { punishing: s.punishing ?? null, rending: s.rending ?? null, severe: s.severe ?? null, discard: s.discard ?? null };
    sel.suggested = { ...sel.choices };
    sel.init = true;
  }
  const ch = sel.choices;
  const clean = () => Object.fromEntries(Object.entries(ch).filter(([, v]) => v != null));
  let preview = null;
  let error = null;
  try {
    preview = applyRetain(dice, profile, clean(), { obscured }).dice;
  } catch (e) {
    error = e;
  }
  const dieNo = (id) => dice.findIndex((d) => d.id === id) + 1;
  const set = (k, v) => {
    ch[k] = v;
    api.rerender();
  };
  const hasAccurate = dice.some((d) => d.auto);
  const rows = [];
  for (const rule of RETAIN_RULES) {
    if (!profile[rule]) continue;
    const o = options[rule];
    const ref = `core/weaponRules:${rule}`;
    const name = i18n.text('core', 'weaponRules', rule, 'name');
    if (!o.available) {
      rows.push(
        h('div', { class: 'cbt-retain is-off' }, h('span', { class: 'cbt-retain__name' }, name), h('span', { class: 'cbt-retain__reason' }, t(`combat.retain.reason.${o.reason || 'none'}`)), o.reason === 'obscured' ? interpretationBadge('C7') : null, ruleButton(ref)),
      );
      continue;
    }
    rows.push(
      h(
        'div',
        { class: 'cbt-retain' },
        h('div', { class: 'cbt-retain__head' }, h('span', { class: 'cbt-retain__name' }, name), h('span', { class: 'cbt-retain__reason' }, t(`combat.retain.what.${rule}`)), (rule === 'rending' || rule === 'severe') && hasAccurate ? interpretationBadge('C8') : null, ruleButton(ref)),
        h(
          'div',
          { class: 'cbt-retain__opts' },
          o.candidates.map((id) => {
            const d = dice.find((x) => x.id === id);
            return dieFace({ ...dieProps(d, false), small: true, label: t('combat.die.n', { n: dieNo(id) }), selected: ch[rule] === id, suggested: sel.suggested[rule] === id, onClick: () => set(rule, ch[rule] === id ? null : id) });
          }),
          h('button', { class: ['btn', 'btn--small', { 'btn--ghost': ch[rule] != null }], type: 'button', 'aria-pressed': ch[rule] == null ? 'true' : 'false', onClick: () => set(rule, null) }, t('combat.retain.dontUse')),
        ),
      ),
    );
  }
  if (options.discard?.required) {
    rows.push(
      h(
        'div',
        { class: 'cbt-retain cbt-retain--must' },
        h('div', { class: 'cbt-retain__head' }, cIcon('discard'), h('span', { class: 'cbt-retain__name' }, t('combat.retain.discardTitle')), h('span', { class: 'cbt-retain__reason' }, t('combat.retain.discardWhat')), interpretationBadge('C7'), ruleButton('core/concepts:obscured')),
        h(
          'div',
          { class: 'cbt-retain__opts' },
          options.discard.candidates.map((id) => {
            const d = dice.find((x) => x.id === id);
            return dieFace({ ...dieProps(d, false), small: true, label: t('combat.die.n', { n: dieNo(id) }), selected: ch.discard === id, suggested: sel.suggested.discard === id, onClick: () => set('discard', id) });
          }),
        ),
      ),
    );
  }
  const shown = preview || dice;
  const body = [
    h(
      'div',
      { class: ['cbt-pool', playerClass(player)] },
      h('h4', { class: 'cbt-pool__title' }, title, h('span', { class: 'cbt-pool__tag' }, t('combat.retain.preview'))),
      diceRow(shown.map((d, i) => dieFace({ ...dieProps(d, !!preview), label: t('combat.die.n', { n: i + 1 }) }))),
    ),
    obscured ? callout('warn', t('combat.retain.obscuredTitle'), h('p', {}, t('combat.retain.obscuredText')), h('div', { class: 'badges badges--compact' }, interpretationBadge('C7'), ruleButton('core/concepts:obscured'))) : null,
    rows.length ? h('div', { class: 'cbt-retains' }, rows) : h('p', { class: 'muted' }, t('combat.retain.nothing')),
    error ? h('p', { class: 'cbt-hint cbt-hint--danger' }, icon('alert'), i18n.has(`combat.err.${error.code}`) ? i18n.t(`combat.err.${error.code}`) : error.message) : null,
  ];
  return { body, choices: clean, valid: !error };
}

/** Accurate choice (how many dice to retain unrolled as normal successes). */
export function accurateBlock({ max, value, onChange, stepperFn }) {
  if (!max) return null;
  return stepperFn({ label: t('combat.accurate.label', { max }), hint: t('combat.accurate.hint'), value, min: 0, max, onChange, ref: 'core/weaponRules:accurate' });
}
