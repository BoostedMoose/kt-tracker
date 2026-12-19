// Reminders panel ("Nicht vergessen"): what each player can do or must keep in mind right now.
// Facts about the game state come from the engine (engine/reminders.js). This module adds the kill team's own
// items from the on-device roster (ploys, faction rules, equipment), each shown at its moment, plus a free note.
// The team items are also drawn as a hand of cards by table.js; here they are listed while they can be used.
import { h, icon, fill, add } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { renderMarkdown } from '../../core/markdown.js';
import { ruleButton } from '../rule-view.js';
import { openSheet } from '../components/sheet.js';
import { nextPrompt, other } from '../../engine/game.js';
import { reminders } from '../../engine/reminders.js';
import { act, setMeta, playerName, engineCtx, gameState } from './store.js';
import { button, playerTag, whyLine } from './parts.js';
import { factRef } from './help.js';

/** When a team item is shown. 'firefight' = the whole firefight phase, 'own'/'enemy' = that player's / the enemy's turn. */
export const TIMINGS = ['always', 'strategy', 'firefight', 'own', 'enemy', 'end', 'off'];
const DEFAULT_TIMING = { fr: 'always', sp: 'strategy', fp: 'firefight', eq: 'firefight' };

/** Every remindable item of a player's kill team: [{ key, kind, id, name, text, cp?, timing }]. */
export function teamItems(g, p) {
  const r = g.rosters?.[p];
  if (!r) return [];
  const timing = g.memo?.[p]?.timing || {};
  const chosen = g.engine.players[p].equipment || [];
  const mk = (kind, list) => (list || []).map((x) => ({ key: `${kind}:${x.id}`, kind, id: x.id, name: x.name, text: x.text || '', cp: kind === 'sp' || kind === 'fp' ? x.cp ?? 1 : null, timing: timing[`${kind}:${x.id}`] || DEFAULT_TIMING[kind] }));
  const ploys = g.engine.rules?.options?.ploys !== false; // game option: the teams' own ploys can be left out
  return [
    ...mk('fr', r.factionRules),
    ...(ploys ? mk('sp', r.ploys?.strategy) : []),
    ...(ploys ? mk('fp', r.ploys?.firefight) : []),
    // equipment: only what was chosen at setup, or all of it when no equipment step was played
    ...mk('eq', (r.equipment || []).filter((x) => !chosen.length || chosen.includes(`team:${x.id}`))),
  ];
}

/** Does an item with this timing apply now, for player p? */
export function itemApplies(timing, e, prompt, p) {
  if (timing === 'off') return false;
  if (timing === 'always') return true;
  if (timing === 'strategy') return e.phase === 'strategy';
  if (timing === 'end') return prompt.kind === 'end-turning-point';
  const inFight = e.phase === 'firefight' && prompt.kind !== 'end-turning-point';
  if (timing === 'firefight') return inFight;
  const actor = prompt.player ?? e.firefight?.turn;
  if (timing === 'own') return inFight && actor === p;
  if (timing === 'enemy') return inFight && actor === other(p);
  return false;
}

export const itemUsed = (e, p, it) => (it.kind === 'sp' ? e.players[p].gambitsUsed.includes(it.id) : it.kind === 'fp' ? e.players[p].firefightPloysUsed.includes(it.id) : false);

/** Text for one engine reminder. */
function factText(g, r) {
  const e = g.engine;
  const names = (ids) => ids.map((id) => e.operatives[id]?.name || id).join(', ');
  switch (r.code) {
    case 'initiative-tie': return t('game.remind.initiativeTie', { name: playerName(e, r.player) });
    case 'initiative-cards': return t('game.remind.initiativeCards', { cards: r.cards.map((c) => i18n.text(g.mission, 'initiativeCards', c, 'name')).join(', ') });
    case 'ready-cp': return t('game.remind.readyCp', { a: playerName(e, 'A'), ga: r.gains.A, b: playerName(e, 'B'), gb: r.gains.B });
    case 'required-gambit': return t('game.remind.requiredGambit');
    case 'cp-available': return t('game.remind.cpAvailable', { n: r.cp });
    case 'no-cp': return t('game.remind.noCp');
    case 'gambit-once': return t('game.remind.gambitOnce');
    case 'command-re-roll': return t('game.remind.commandReRoll', { n: r.cp });
    case 'last-ready': return t('game.remind.lastReady');
    case 'counteract-soon': return t('game.remind.counteractSoon');
    case 'counteract': return t('game.remind.counteract', { ops: names(r.ops) });
    case 'on-guard': return t('game.remind.onGuard', { ops: names(r.ops) });
    case 'injured': return t('game.remind.injured', { ops: names(r.ops) });
    case 'apl-changed': return t('game.remind.aplChanged', { ops: r.ops.map((o) => `${e.operatives[o.id]?.name} (${t('game.remind.apl', { n: o.apl })})`).join(', ') });
    case 'carrying': return t('game.remind.carrying', { ops: names(r.ops) });
    case 'score-now': return t('game.remind.scoreNow', { tp: r.tp });
    case 'kill-grade': return t('game.remind.killGrade', { n: r.grade });
    case 'primary-reveal': return t('game.remind.primaryReveal');
    default: return r.code;
  }
}
// the rule behind each reminder comes from ./help.js (factRef)
const FACT_TONE = { 'required-gambit': 'warn', counteract: 'brass', 'on-guard': 'warn', 'no-cp': 'muted', 'last-ready': 'warn' };

/** Reminders that come from the mission pack rather than the state machine. */
function missionFacts(g, prompt) {
  const e = g.engine;
  if (g.mission === 'core') return [];
  const out = [];
  const tacInPlay = e.rules.options?.tacOps !== false;
  const tacRef = `${g.mission}/opTypes:tac-op`;
  if (prompt.kind === 'gambit' && e.tp >= 2 && tacInPlay) for (const p of ['A', 'B']) if (e.players[p].tacOp && !e.players[p].gambitsUsed.includes('tac-op')) out.push({ player: p, text: t('game.remind.tacGambit'), tone: 'brass', ref: tacRef, pack: g.mission });
  if (e.critOp && (e.phase === 'firefight' || prompt.kind === 'end-turning-point')) out.push({ player: null, text: t('game.remind.critOp', { name: i18n.text(g.mission, 'critOps', e.critOp, 'name') }), ref: `${g.mission}/critOps:${e.critOp}`, pack: g.mission });
  if (prompt.kind === 'end-turning-point' && tacInPlay) for (const p of ['A', 'B']) if (e.players[p].tacOp) out.push({ player: p, text: t(e.players[p].tacOpRevealed ? 'game.remind.tacScore' : 'game.remind.tacScoreSecret'), ref: tacRef, pack: g.mission });
  return out;
}

/** Detail sheet for a team item: text, use button for ploys, and when to be reminded of it. */
export function openItem(g0, p, key) {
  openSheet({
    title: teamItems(g0, p).find((x) => x.key === key)?.name || '',
    content: (body, sheet) => {
      const draw = () => {
        const g = gameState();
        const it = g && teamItems(g, p).find((x) => x.key === key);
        if (!it) return sheet.close();
        const e = g.engine;
        const prompt = nextPrompt(e);
        const isUsed = itemUsed(e, p, it);
        const cp = e.players[p].cp;
        let use = null;
        if (it.kind === 'sp' && prompt.kind === 'gambit') {
          const myTurn = prompt.player === p;
          use = button(isUsed ? t('game.prompt.used') : t('game.remind.usePloy', { n: it.cp }), () => { if (act({ type: 'gambit/use', player: p, gambitId: it.id, cp: it.cp }, t('game.undo.gambit', { name: it.name }))) draw(); }, { primary: true, disabled: isUsed || !myTurn || cp < it.cp });
          if (!myTurn && !isUsed) use = [use, h('p', { class: 'muted small' }, t('game.remind.notYourGambit'))];
        }
        if (use && !isUsed && cp < it.cp) use = [use, h('p', { class: 'blocked-why' }, t('game.help.notEnoughCp', { n: cp }))];
        if (use && isUsed) use = [use, h('p', { class: 'blocked-why' }, t('game.help.usedThisTp'))];
        if (it.kind === 'fp' && e.phase === 'firefight') {
          use = button(isUsed ? t('game.prompt.used') : t('game.remind.usePloy', { n: it.cp }), () => { if (act({ type: 'ploy/firefight', player: p, ployId: it.id, cp: it.cp }, t('game.undo.ploy'))) draw(); }, { primary: true, disabled: isUsed || cp < it.cp });
        }
        fill(
          body,
          h('p', { class: 'muted small' }, playerTag(e, p), ' · ', t(`game.remind.kind.${it.kind}`), it.cp != null ? ` · ${t('badge.cp', { n: it.cp })}` : ''),
          h('div', { class: 'prose', html: renderMarkdown(it.text || t('game.remind.noText')) }),
          use ? h('div', { class: 'btn-row' }, use) : null,
          whyLine(it.kind === 'sp' || it.kind === 'fp' ? 'core/ploys:ploy-rules' : it.kind === 'eq' ? 'core/equipment:equipment-rules' : null, { text: t('game.help.rulesFor') }),
          h('h3', { class: 'section-title' }, t('game.remind.when')),
          h(
            'div',
            { class: 'remind-timing', role: 'radiogroup' },
            TIMINGS.map((tm) =>
              h('button', { type: 'button', class: ['chip-btn', { 'is-on': it.timing === tm }], role: 'radio', 'aria-checked': it.timing === tm ? 'true' : 'false', onClick: () => { setMeta({ memo: { [p]: { timing: { [it.key]: tm } } } }, t('game.undo.memo')); draw(); } }, t(`game.remind.timing.${tm}`)),
            ),
          ),
        );
      };
      draw();
    },
  });
}

/** Note editor (e.g. the faction option chosen for this battle). */
export function openNote(g, p) {
  const area = h('textarea', { class: 'own-text__input', rows: 5, placeholder: t('game.remind.notePlaceholder'), 'aria-label': t('game.remind.note') });
  area.value = g.memo?.[p]?.note || '';
  openSheet({
    title: t('game.remind.noteFor', { name: playerName(g.engine, p) }),
    content: (body, sheet) =>
      add(body, h('p', { class: 'muted small' }, t('game.remind.noteHint')), area, h('div', { class: 'btn-row btn-row--end' }, button(t('common.save'), () => { setMeta({ memo: { [p]: { note: area.value.trim() } } }, t('game.undo.memo')); sheet.close(); }, { primary: true }))),
  });
}

/**
 * The panel. Players are listed with the one on turn first. `open` keeps it expanded (compact view);
 * in the guided view it is a collapsed summary so the step itself stays in front.
 */
export function remindersPanel(g, { open = false } = {}) {
  const e = g.engine;
  if (e.phase === 'setup' || e.phase === 'ended') return null;
  const prompt = nextPrompt(e);
  const facts = reminders(e, engineCtx());
  const mission = missionFacts(g, prompt);
  const actor = prompt.player ?? e.firefight?.turn ?? e.initiative ?? 'A';
  const order = [actor, other(actor)];
  let count = 0;

  const general = [...facts.filter((r) => !r.player), ...mission.filter((m) => !m.player).map((m) => ({ ...m, mission: true }))];
  const line = (text, { tone, ref, pack } = {}) => h('li', { class: ['remind__fact', tone ? `remind__fact--${tone}` : null] }, h('span', {}, text), ref ? ruleButton(ref, pack ? { contextPack: pack } : {}) : null);
  const factLine = (r) => (r.mission ? line(r.text, r) : line(factText(g, r), { tone: FACT_TONE[r.code], ref: factRef(r.code, { mission: g.mission }), pack: g.mission }));

  const playerBlock = (p) => {
    const mine = [...facts.filter((r) => r.player === p), ...mission.filter((m) => m.player === p).map((m) => ({ ...m, mission: true }))];
    const note = g.memo?.[p]?.note;
    // the team's own items at their moment; a ploy only while it can still be paid and was not used this turning point
    const items = teamItems(g, p).filter((it) => itemApplies(it.timing, e, prompt, p) && !itemUsed(e, p, it) && (it.cp == null || e.players[p].cp >= it.cp));
    count += mine.length + items.length + (note ? 1 : 0);
    return h(
      'div',
      { class: ['remind__player', p === 'A' ? 'player-a' : 'player-b', { 'is-acting': p === actor && !!prompt.player }] },
      h('h4', { class: 'remind__name' }, playerTag(e, p), p === actor && prompt.player ? h('span', { class: 'badge badge--brass' }, t('game.remind.onTurn')) : null),
      mine.length ? h('ul', { class: 'remind__facts' }, mine.map(factLine)) : null,
      items.length
        ? h('ul', { class: 'remind__items' }, items.map((it) => h('li', {}, h('button', { type: 'button', class: ['remind-item', `remind-item--${it.kind}`], onClick: () => openItem(g, p, it.key) }, h('span', { class: 'remind-item__kind' }, t(`game.remind.kind.${it.kind}`)), h('span', { class: 'remind-item__name' }, it.name), it.cp != null ? h('span', { class: 'remind-item__cp' }, t('badge.cp', { n: it.cp })) : null))))
        : null,
      note ? h('p', { class: 'remind__note' }, icon('info'), note) : null,
      g.rosters?.[p] || note ? null : h('p', { class: 'muted small' }, t('game.remind.noTeam')),
      h('div', { class: 'btn-row' }, button(t(note ? 'game.remind.editNote' : 'game.remind.addNote'), () => openNote(g, p), { small: true })),
    );
  };

  const blocks = order.map(playerBlock);
  count += general.length;
  const content = [general.length ? h('ul', { class: 'remind__facts remind__facts--general' }, general.map(factLine)) : null, ...blocks];
  const title = [icon('alert'), ' ', t('game.remind.title'), ' ', h('span', { class: 'remind__count' }, String(count))];
  return h('details', { class: 'panel remind', open: open || null }, h('summary', { class: 'remind__summary' }, title), h('div', { class: 'remind__body' }, content));
}

