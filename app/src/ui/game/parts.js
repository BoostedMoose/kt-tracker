// Shared game-area widgets: player tag, dice input (physical/virtual), pass-the-phone gate, step panel, and the
// help family: info button (rule of one value), "Warum?" line (rules behind an automatic effect), newcomer tips and
// the in-game glossary. Help texts are the packs' own texts; the refs come from ./help.js.
import { h, icon, fill, add, clear } from '../dom.js';
import { t, tn, i18n } from '../../core/i18n.js';
import { app } from '../app.js';
import { getData } from '../../core/data-service.js';
import { setSetting } from '../../core/settings.js';
import { buildSearchIndex, search } from '../../core/search.js';
import { ruleButton, openRuleSheet, ruleName, collectionLabel, loadAllLocales, glossaryTerms, isGlossary } from '../rule-view.js';
import { openSheet } from '../components/sheet.js';
import { toast } from '../components/toast.js';
import { newcomerOn } from './help.js';
import { playerName } from './store.js';

export const diceMode = () => app.store.getState().settings?.diceMode || 'physical';
const rollD6 = () => 1 + Math.floor(Math.random() * 6); // UI-side rng; the engine never rolls by itself

/** Inline player label in the player's colour. */
export function playerTag(engine, p, extra = '') {
  return h('span', { class: ['player-tag', p === 'A' ? 'player-a' : 'player-b'] }, playerName(engine, p), extra);
}

/**
 * Panel with a title, optional Regel button (ref) and body. `help` ({ now, watch } refs from ./help.js) adds the
 * newcomer tips under the title; they hide when the newcomer mode is off.
 */
export function stepPanel({ title, kicker, ruleRef, rulePack = 'core', help, body = [], actions = [] }) {
  return h(
    'section',
    { class: 'panel game-step' },
    kicker && h('p', { class: 'game-step__kicker' }, kicker),
    h('div', { class: 'game-step__head' }, h('h2', { class: 'panel__title' }, title), ruleRef && ruleButton(ruleRef, { contextPack: rulePack })),
    help ? helpTips(help, { contextPack: rulePack }) : null,
    ...[body].flat(),
    actions.length ? h('div', { class: 'btn-row btn-row--end game-step__actions' }, actions) : null,
  );
}

// ---- help family --------------------------------------------------------------------------------------------------

const resolveRef = (ref, contextPack = 'core') => (ref ? getData()?.catalog.resolve(ref, contextPack) || null : null);
const shortOf = (r) => i18n.textInfo(r.packId, r.collection, r.id, 'short')?.value || null;

/** Newcomer mode ("Hilfen für Einsteiger"): one-line explanations at each step. Rule buttons stay either way. */
export const newcomer = () => newcomerOn(app.store.getState().settings);
export function setNewcomer(on) {
  app.store.dispatch(setSetting('newcomerHelp', !!on));
  toast(t(on ? 'game.help.nowOn' : 'game.help.nowOff'));
}
/** Small switch for a tools row. */
export const newcomerToggle = () => {
  const on = newcomer();
  return h('button', { type: 'button', class: ['btn', 'btn--small', 'help-toggle', { 'is-on': on }], 'aria-pressed': String(on), onClick: () => setNewcomer(!on) }, icon('info'), t(on ? 'game.help.toggleOn' : 'game.help.toggleOff'));
};

/**
 * Icon-only "i" button (44 px) that opens the rule behind one value or choice. Same sheet as the Regel button;
 * used where a full "Regel" label would crowd the line. Returns null when the ref is not in the packs.
 */
export function infoButton(ref, { contextPack = 'core', label } = {}) {
  const r = resolveRef(ref, contextPack);
  if (!r) return null;
  const name = label || ruleName(r);
  return h('button', { type: 'button', class: 'icon-btn info-btn', 'aria-label': t('game.help.ruleOf', { name }), onClick: (ev) => { ev.stopPropagation(); openRuleSheet(ref, contextPack); } }, icon('info'));
}

/**
 * "Warum?" line for an automatic effect: names the rule(s) behind it; each name opens its rule sheet.
 * refs: one ref or a list. Refs not in the packs are left out; nothing left → null.
 */
export function whyLine(refs, { contextPack = 'core', text } = {}) {
  const list = [...new Set([refs].flat().filter(Boolean))].map((ref) => ({ ref, r: resolveRef(ref, contextPack) })).filter((x) => x.r);
  if (!list.length) return null;
  return h(
    'p',
    { class: 'why-line' },
    h('span', { class: 'why-line__label' }, icon('info'), text || t('game.help.why')),
    list.map(({ ref, r }) => h('button', { type: 'button', class: 'why-link', onClick: (ev) => { ev.stopPropagation(); openRuleSheet(ref, contextPack); } }, ruleName(r))),
  );
}

/**
 * Newcomer tips: "Was passiert jetzt?" (help.now), "Worauf achten?" (help.watch) and a term the step is about
 * (help.term, labelled with the term's name), each the pack's `short` text of the ref; a tap opens the full rule.
 * Hidden when the newcomer mode is off or the ref has no short text.
 */
export function helpTips(help, { contextPack = 'core' } = {}) {
  if (!help || !newcomer()) return null;
  const line = (kind, ref) => {
    const r = resolveRef(ref, contextPack);
    const short = r && shortOf(r);
    if (!short) return null;
    const label = kind === 'term' ? ruleName(r) : t(`game.help.${kind}`);
    return h(
      'button',
      { type: 'button', class: ['tip', `tip--${kind}`], 'aria-label': `${label}: ${short}. ${t('game.help.ruleOf', { name: ruleName(r) })}`, onClick: () => openRuleSheet(ref, contextPack) },
      h('span', { class: 'tip__label' }, label),
      h('span', { class: 'tip__text' }, short),
    );
  };
  const items = [line('now', help.now), line('watch', help.watch), line('term', help.term)].filter(Boolean);
  return items.length ? h('div', { class: 'tips' }, items) : null;
}

/** Every pack entity, searchable by name, short text, text and (glossary) the term in other languages. */
let glossIndex = { key: null, index: null };
function glossaryIndex(data) {
  const key = `${data.version}|${i18n.locale}|${Object.keys(data.texts || {}).sort().join(',')}`;
  if (glossIndex.key !== key) {
    const extra = (e) => (isGlossary(e) ? glossaryTerms(e).flatMap((x) => [x.name, x.abbr]).filter(Boolean).join(' ') : '');
    glossIndex = { key, index: buildSearchIndex(data.catalog.entries(), (p, c, id, f) => i18n.text(p, c, id, f), extra) };
  }
  return glossIndex.index;
}

/**
 * Terms and rules without leaving the game: a search over every rule; with an empty query the glossary A–Z.
 * A tap opens the rule sheet on top, closing it returns to the list with the query kept.
 */
export function openGlossarySheet() {
  const data = getData();
  if (!data) return null;
  return openSheet({
    title: t('game.help.glossaryTitle'),
    className: 'sheet--glossary',
    content: (body) => {
      const input = h('input', { class: 'search__input', type: 'search', inputmode: 'search', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search', placeholder: t('game.help.glossarySearch'), 'aria-label': t('rules.searchLabel') });
      const list = h('div', { class: 'gloss-list' });
      const row = (res) => {
        const short = shortOf(res);
        return h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: 'gloss-row', onClick: () => openRuleSheet(`${res.packId}/${res.collection}:${res.id}`, res.packId) },
            h('span', { class: 'gloss-row__kicker' }, collectionLabel(res.collection)),
            h('span', { class: 'gloss-row__name' }, ruleName(res)),
            short ? h('span', { class: 'gloss-row__short' }, short) : null,
          ),
        );
      };
      const update = () => {
        const q = input.value.trim();
        let items;
        if (q) items = search(glossaryIndex(data), q, { limit: 40 }).map((hit) => data.catalog.resolve(`${hit.packId}/${hit.collection}:${hit.id}`, hit.packId)).filter(Boolean);
        else {
          items = data.catalog.packs.flatMap((p) => data.catalog.list(p.id, 'glossary').map((e) => ({ packId: p.id, collection: 'glossary', id: e.id, entity: e })));
          items.sort((a, b) => ruleName(a).localeCompare(ruleName(b), i18n.locale));
        }
        fill(
          list,
          h('p', { class: 'muted small', 'aria-live': 'polite' }, q ? (items.length ? tn('rules.results', items.length) : t('rules.noResults', { q })) : t('game.help.glossaryHint')),
          items.length ? h('ul', { class: 'gloss-list__items' }, items.map(row)) : null,
        );
      };
      let timer;
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(update, 120); });
      add(body, h('div', { class: 'search', role: 'search' }, icon('search', 'search__icon'), input), list);
      update();
      loadAllLocales().then(() => input.value.trim() && update());
    },
  });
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
