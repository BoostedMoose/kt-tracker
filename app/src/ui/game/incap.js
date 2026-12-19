// "Kampfunfähig" step: when damage would bring an operative to 0 wounds, the players decide what happens before it is
// removed (core/concepts:incapacitated; core rules update log Nov '26): remove it (default), one free action before
// removal (at most one, Place Marker excluded), or a "would be incapacitated" rule keeps it in play.
// No rules logic here: the choice is passed to the engine with the damage action (`lastAction` / `survive`).
import { h, fill } from '../dom.js';
import { t } from '../../core/i18n.js';
import { renderMarkdown } from '../../core/markdown.js';
import { ruleButton } from '../rule-view.js';
import { openSheet } from '../components/sheet.js';
import { other } from '../../engine/game.js';
import { playerName } from './store.js';
import { button } from './parts.js';
import { teamItems } from './remind.js';

const MENTIONS = /kampfunfähig|incapacitat|aus der killzone entfernt|removed from the killzone/i;

/** Team rules and datacard abilities of both players that mention incapacitation or removal: [{ player, name, text }]. */
export function incapHints(g, op) {
  const out = [];
  for (const p of [op.player, other(op.player)]) {
    const items = teamItems(g, p).filter((it) => it.timing !== 'off');
    const ros = g.rosters?.[p];
    const cards = p === op.player ? (ros?.operatives || []).filter((x) => x.id === op.teamOpId) : [];
    const abilities = cards.flatMap((x) => [...(x.abilities || []), ...(x.actions || [])]);
    for (const it of [...items, ...abilities]) if (MENTIONS.test(`${it.name} ${it.text || ''}`)) out.push({ player: p, name: it.name, text: it.text || '' });
  }
  return out;
}

/** Ask what happens to an operative at 0 wounds. Resolves {} (remove), { lastAction: true } or { survive: n }. */
function ask(g, op) {
  const e = g.engine;
  return new Promise((resolve) => {
    let settled = false;
    let mode = 'ask';
    let lp = 1;
    const done = (r) => {
      settled = true;
      s.close?.();
      resolve(r);
    };
    const hints = incapHints(g, op);
    const s = openSheet({
      title: t('game.incap.title', { name: op.name }),
      className: 'incap-sheet',
      onClose: () => !settled && resolve({}), // closing the sheet = the normal case: removed
      content: (body) => {
        const draw = () => {
          if (mode === 'last') {
            return fill(
              body,
              h('p', {}, t('game.incap.lastActionText', { name: op.name })),
              h('div', { class: 'btn-row' }, button(t('header.back'), () => { mode = 'ask'; draw(); }), button(t('game.incap.lastActionDone'), () => done({ lastAction: true }), { primary: true })),
            );
          }
          if (mode === 'stay') {
            const input = h('input', { class: 'input input--num', type: 'number', min: 1, max: op.stats.wounds, value: String(lp), inputmode: 'numeric', 'aria-label': t('game.incap.stayLp') });
            const apply = () => {
              lp = Math.min(op.stats.wounds, Math.max(1, Math.floor(Number(input.value)) || 1));
              done({ survive: lp });
            };
            return fill(
              body,
              h('p', {}, t('game.incap.stayText')),
              h('label', { class: 'incap-lp' }, h('span', {}, t('game.incap.stayLp')), input, h('span', { class: 'muted' }, t('game.incap.stayMax', { n: op.stats.wounds }))),
              h('div', { class: 'btn-row' }, button(t('header.back'), () => { mode = 'ask'; draw(); }), button(t('game.incap.stayApply'), apply, { primary: true })),
            );
          }
          fill(
            body,
            h('p', {}, t('game.incap.text')),
            h('p', { class: 'muted small' }, t('game.incap.order'), ' ', ruleButton('core/concepts:incapacitated')),
            op.carrying ? h('p', { class: 'callout callout--info' }, t('game.incap.marker'), ' ', ruleButton('core/actions:place-marker')) : null,
            hints.length
              ? h(
                  'div',
                  { class: 'incap-hints' },
                  h('h3', { class: 'section-title' }, t('game.incap.hints')),
                  hints.map((x) => h('details', { class: 'ability' }, h('summary', {}, x.name, h('span', { class: 'muted small' }, ` · ${playerName(e, x.player)}`)), h('div', { class: 'prose', html: renderMarkdown(x.text) }))),
                )
              : null,
            h(
              'div',
              { class: 'incap-choices' },
              button(t('game.incap.remove'), () => done({}), { primary: true, iconName: 'skull' }),
              button(t('game.incap.lastAction'), () => { mode = 'last'; draw(); }),
              button(t('game.incap.stay'), () => { mode = 'stay'; draw(); }),
            ),
          );
        };
        draw();
      },
    });
  });
}

/**
 * Go through engine actions about to be dispatched: for every damage action that would bring an operative to 0
 * wounds, ask the players and add their choice to the action. Later damage to a removed operative is dropped.
 * Returns { actions, survived: Set<opId> }.
 */
export async function resolveIncapacitated(g, actions) {
  const e = g.engine;
  const wounds = {};
  const out = [];
  const survived = new Set();
  for (const a of actions) {
    const op = a.type === 'operative/damage' ? e.operatives[a.opId] : null;
    if (!op || op.incapacitated) {
      out.push(a);
      continue;
    }
    const w = wounds[op.id] ?? op.wounds;
    if (w <= 0) continue;
    if (w - a.amount > 0) {
      wounds[op.id] = w - a.amount;
      out.push(a);
      continue;
    }
    const r = await ask(g, op);
    wounds[op.id] = r.survive ? Math.min(op.stats.wounds, r.survive) : 0;
    if (r.survive) survived.add(op.id);
    out.push({ ...a, ...r });
  }
  return { actions: out, survived };
}
