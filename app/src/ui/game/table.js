// The "Gefechtstisch": the whole game at a glance, and the place where operatives are picked.
//   scoreline(e)        sticky header: CP as coins, VP with a tug bar, turning points as pips
//   battlefield(...)    both kill teams as round tokens (wound ring, order, ready/expended, guard, marker)
//   hand(g, prompt)     ploys, faction rules and equipment as a hand of cards, per player
//   fxFor(...)          short banner + haptics when the turn, the turning point or wounds change
// DOM only: every fact shown here is read from the engine state.
import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';
import { isInjured, effectiveApl, scoreOf, other } from '../../engine/game.js';
import { playerName } from './store.js';
import { teamItems, itemApplies, itemUsed, openItem } from './remind.js';

const side = (p) => (p === 'A' ? 'player-a' : 'player-b');
const MAX_COINS = 6;

/**
 * Sticky header strip: name, initiative, CP coins and VP per player, turning point pips, VP tug bar.
 * onExplain: tapping the strip opens its legend (what initiative, CP, VP and turning points are).
 */
export function scoreline(e, prev, { onExplain } = {}) {
  const vp = { A: scoreOf(e, 'A', { includeBonus: e.phase === 'ended' }), B: scoreOf(e, 'B', { includeBonus: e.phase === 'ended' }) };
  const total = vp.A + vp.B;
  const share = total ? Math.round((vp.A / total) * 100) : 50;
  const coins = (p) => {
    const n = e.players[p].cp;
    const gained = prev && n > prev.cp[p];
    return h(
      'span',
      { class: 'coins', title: t('badge.cpLong', { n }) },
      Array.from({ length: Math.min(n, MAX_COINS) }, (_, i) => h('span', { class: ['coin', { 'is-new': gained && i >= prev.cp[p] }], 'aria-hidden': 'true' })),
      h('span', { class: 'coins__n' }, t('game.play.cp', { n })),
    );
  };
  const block = (p) =>
    h(
      'div',
      { class: ['score-side', side(p), { 'has-initiative': e.initiative === p }] },
      h('span', { class: 'score-side__name' }, e.initiative === p ? h('span', { class: 'score-side__init', title: t('game.play.initiative') }, '★ ') : null, playerName(e, p)),
      h('span', { class: ['score-side__vp', { 'is-bump': prev && vp[p] > prev.vp[p] }], 'aria-label': t('game.play.vp', { n: vp[p] }) }, String(vp[p]), h('small', {}, t('game.table.vpUnit'))),
      coins(p),
    );
  const pipCls = (i) => ['tp-pip', { 'is-done': i + 1 < e.tp || e.phase === 'ended', 'is-now': i + 1 === e.tp && e.phase !== 'ended' }];
  const tpLabel = t('game.play.header', { tp: e.tp, total: e.tpCount });
  return h(
    'div',
    { class: 'scoreline' },
    block('A'),
    onExplain
      ? h(
          'button',
          { type: 'button', class: 'tp-pips tp-pips--btn', 'aria-label': `${tpLabel} · ${t('game.help.legendOpen')}`, onClick: () => onExplain() },
          Array.from({ length: e.tpCount }, (_, i) => h('span', { class: pipCls(i), 'aria-hidden': 'true' }, String(i + 1))),
          icon('info', 'tp-pips__info'),
        )
      : h('ol', { class: 'tp-pips', 'aria-label': tpLabel }, Array.from({ length: e.tpCount }, (_, i) => h('li', { class: pipCls(i) }, String(i + 1)))),
    block('B'),
    h('div', { class: 'tug', role: 'img', 'aria-label': `${vp.A} : ${vp.B}` }, h('span', { class: 'tug__a', style: `width:${share}%` })),
  );
}

/** Two letters for a token; operatives sharing them are numbered. */
function tokenMarks(e) {
  const marks = {};
  const groups = {};
  for (const o of Object.values(e.operatives)) {
    const words = o.name.replace(/\(.*?\)/g, ' ').split(/[\s\-–]+/).filter(Boolean);
    const ini = ((words[0]?.[0] || '?') + (words[1]?.[0] || words[0]?.[1] || '')).toUpperCase();
    (groups[`${o.player}:${ini}`] ||= []).push(o.id);
    marks[o.id] = { ini, n: null };
  }
  for (const ids of Object.values(groups)) if (ids.length > 1) ids.forEach((id, i) => (marks[id].n = i + 1));
  return marks;
}

function token(e, op, mark, { pickable, picked, active, onTap, prev }) {
  const max = op.stats.wounds;
  const pct = Math.max(0, Math.min(100, (op.wounds / max) * 100));
  const injured = isInjured(op);
  const hit = prev && prev.wounds[op.id] != null && op.wounds < prev.wounds[op.id];
  const state = op.incapacitated ? t('game.op.incapacitated') : [t(`game.order.${op.order}`), op.ready ? t('game.op.ready') : t('game.op.expended'), injured ? t('game.op.injured') : null, op.onGuard ? t('game.op.onGuard') : null, op.carrying ? t('game.op.carrying') : null].filter(Boolean).join(', ');
  return h(
    'button',
    {
      type: 'button',
      class: ['token', side(op.player), { 'is-expended': !op.ready && !op.incapacitated, 'is-down': op.incapacitated, 'is-injured': injured, 'is-pickable': pickable, 'is-picked': picked, 'is-active': active, 'is-hit': hit }],
      'aria-label': t('game.table.tokenAria', { name: op.name, n: op.wounds, max, state }),
      'aria-pressed': pickable ? String(!!picked) : null,
      title: op.name,
      onClick: () => onTap(op),
    },
    h(
      'span',
      { class: 'token__disc', style: `--pct:${pct}` },
      h('span', { class: 'token__face' }, op.incapacitated ? icon('skull') : [mark.ini, mark.n ? h('sub', {}, String(mark.n)) : null]),
    ),
    op.incapacitated ? null : h('span', { class: ['token__order', `token__order--${op.order}`], 'aria-hidden': 'true' }),
    op.onGuard ? h('span', { class: 'token__flag token__flag--guard', 'aria-hidden': 'true' }, icon('eye')) : null,
    op.carrying ? h('span', { class: 'token__flag token__flag--carry', 'aria-hidden': 'true' }) : null,
    op.aplMods?.length && !op.incapacitated ? h('span', { class: 'token__flag token__flag--apl', 'aria-hidden': 'true' }, String(effectiveApl(op))) : null,
    h('span', { class: 'token__wounds', 'aria-hidden': 'true' }, op.incapacitated ? '–' : `${op.wounds}/${max}`),
  );
}

/**
 * Both kill teams facing each other across the front line.
 * pickable: operative ids the current step lets the player choose; onPick(op) for those, onOpen(op) for the rest.
 */
export function battlefield(g, prompt, { pickable = [], picked = null, onPick, onOpen, prev = null } = {}) {
  const e = g.engine;
  const marks = tokenMarks(e);
  const can = new Set(pickable);
  const activeId = e.firefight?.active?.opId || e.firefight?.counteract?.opId || null;
  const actor = e.phase === 'ended' ? null : prompt.player ?? (activeId ? e.operatives[activeId]?.player : null);
  const row = (p) => {
    const ops = Object.values(e.operatives).filter((o) => o.player === p);
    const alive = ops.filter((o) => !o.incapacitated);
    return h(
      'div',
      { class: ['field__side', side(p), { 'is-acting': actor === p }] },
      h('div', { class: 'field__head' }, h('span', { class: 'field__team' }, e.teams?.[p]?.name || playerName(e, p)), h('span', { class: 'field__count' }, t('game.table.readyCount', { n: alive.filter((o) => o.ready).length, total: alive.length }))),
      h('div', { class: 'field__tokens' }, ops.map((o) => token(e, o, marks[o.id], { pickable: can.has(o.id), picked: picked === o.id, active: activeId === o.id, prev, onTap: (op) => (can.has(op.id) ? onPick?.(op) : onOpen?.(op)) }))),
    );
  };
  const line =
    e.phase === 'ended'
      ? t('game.play.ended')
      : actor
        ? t('game.play.turnOf', { name: playerName(e, actor) })
        : t(`game.phase.${e.phase}`);
  return h(
    'section',
    { class: ['field', actor ? `field--${actor.toLowerCase()}` : null], 'aria-label': t('game.table.label') },
    row('A'),
    h('div', { class: ['field__front', actor ? side(actor) : null] }, h('span', { class: 'field__arrow', 'aria-hidden': 'true' }), h('span', { class: 'field__turn' }, line), h('span', { class: 'field__arrow', 'aria-hidden': 'true' })),
    row('B'),
  );
}

/**
 * The kill teams' own items as a hand of cards. One hand is laid out at a time (the player on turn by default, the
 * tabs switch); all its cards are visible at once: playable ploys first and glowing, used ones last and greyed.
 */
export function hand(g, prompt, { show = null, onShow } = {}) {
  const e = g.engine;
  if (e.phase === 'setup' || e.phase === 'ended') return null;
  const actor = prompt.player ?? e.firefight?.turn ?? e.initiative ?? 'A';
  const cardsOf = (p) => {
    const cp = e.players[p].cp;
    return teamItems(g, p)
      .filter((it) => itemApplies(it.timing, e, prompt, p))
      .map((it) => {
        const used = itemUsed(e, p, it);
        const playable = !used && it.cp != null && cp >= it.cp && ((it.kind === 'sp' && prompt.kind === 'gambit' && prompt.player === p) || (it.kind === 'fp' && e.phase === 'firefight'));
        return { it, used, playable };
      })
      .sort((a, b) => Number(b.playable) - Number(a.playable) || Number(a.used) - Number(b.used));
  };
  const hands = { A: cardsOf('A'), B: cardsOf('B') };
  if (!hands.A.length && !hands.B.length) return null;
  const shown = show && hands[show].length ? show : hands[actor].length ? actor : other(actor);
  return h(
    'section',
    { class: ['hand', side(shown)] },
    h(
      'div',
      { class: 'hand__tabs', role: 'tablist', 'aria-label': t('game.table.hands') },
      [actor, other(actor)].filter((p) => hands[p].length).map((p) =>
        h('button', { type: 'button', role: 'tab', 'aria-selected': String(p === shown), class: ['hand__tab', side(p), { 'is-on': p === shown }], onClick: () => onShow?.(p) }, t('game.table.hand', { name: playerName(e, p) }), h('span', { class: 'hand__n' }, String(hands[p].filter((c) => !c.used).length))),
      ),
    ),
    h(
      'div',
      { class: 'hand__cards', role: 'tabpanel' },
      hands[shown].map(({ it, used, playable }) =>
        h(
          'button',
          { type: 'button', class: ['card', `card--${it.kind}`, { 'is-used': used, 'is-playable': playable }], onClick: () => openItem(g, shown, it.key) },
          h('span', { class: 'card__kind' }, t(`game.remind.kind.${it.kind}`)),
          it.cp != null ? h('span', { class: 'card__cost' }, used ? t('game.prompt.used') : t('badge.cp', { n: it.cp })) : null,
          h('span', { class: 'card__name' }, it.name),
        ),
      ),
    ),
  );
}

/** What the effects compare against on the next draw. */
export function snapshot(e, prompt) {
  const wounds = {};
  for (const o of Object.values(e.operatives)) wounds[o.id] = o.wounds;
  return { wounds, cp: { A: e.players.A.cp, B: e.players.B.cp }, vp: { A: scoreOf(e, 'A'), B: scoreOf(e, 'B') }, tp: e.tp, phase: e.phase, actor: prompt.player ?? null };
}

/** Banner (new turning point, change of turn) and a short buzz on damage. Returns a node to append, or null. */
export function fxFor(e, prompt, prev) {
  if (!prev || e.phase === 'ended') return null;
  if (Object.values(e.operatives).some((o) => o.wounds < (prev.wounds[o.id] ?? o.wounds))) {
    // browsers block vibration until the page was tapped
    if (navigator.userActivation?.hasBeenActive) try { navigator.vibrate?.(40); } catch { /* not supported */ }
  }
  let text = null;
  let cls = null;
  if (e.tp !== prev.tp) text = t('game.table.tpBanner', { n: e.tp });
  else if (prompt.player && prev.actor && prompt.player !== prev.actor && e.phase === 'firefight') {
    text = playerName(e, prompt.player);
    cls = side(prompt.player);
  }
  if (!text) return null;
  const node = h('div', { class: ['fx-banner', cls], 'aria-hidden': 'true' }, h('span', {}, text));
  setTimeout(() => node.remove(), 1300);
  return node;
}
