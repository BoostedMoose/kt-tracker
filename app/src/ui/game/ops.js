// Operative overview for both teams + detail sheet (wounds, order, APL modifiers, marker, weapons, abilities).
import { h, icon, fill, add, clear } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { openSheet } from '../components/sheet.js';
import { ruleButton, openRuleSheet } from '../rule-view.js';
import { wrInfo } from '../roster/wr.js';
import { weaponProfile, parseWeaponRules } from '../../engine/weapon-rules.js';
import { isInjured, effectiveApl, effectiveMove } from '../../engine/game.js';
import { act, playerName, engineState, gameState } from './store.js';
import { app } from '../app.js';
import { button, playerTag, infoButton, whyLine } from './parts.js';
import { statusRefs } from './help.js';
import { resolveIncapacitated } from './incap.js';

/** Column head of the weapon table: the abbreviation opens the stat's rule (no hover-only title). */
const statHead = (key, stat) => h('th', { scope: 'col' }, h('button', { type: 'button', class: 'stat-link', 'aria-label': t('game.help.ruleOf', { name: t(`game.op.${key}Long`) }), onClick: () => openRuleSheet(`core/stats:${stat}`) }, t(`game.op.${key}`)));

export const orderLabel = (o) => t(`game.order.${o}`);

/** Weapon rule chips with Regel buttons. Labels come from the roster formatter (same text as in the editor). */
export function weaponRuleChips(tokens, team) {
  return h(
    'span',
    { class: 'wr-chips' },
    (tokens || []).map((tok) => {
      const info = wrInfo(tok, { team });
      if (info.ref) return h('button', { type: 'button', class: 'badge badge--info wr-chip', onClick: () => openRuleSheet(info.ref) }, info.label);
      if (info.teamRule) return h('button', { type: 'button', class: 'badge badge--neutral wr-chip', onClick: () => openSheet({ title: info.teamRule.name, content: h('div', { class: 'prose' }, h('p', {}, info.teamRule.text || t('roster.wr.noText'))) }) }, info.label);
      return h('span', { class: 'badge badge--neutral' }, info.label);
    }),
  );
}

/** Weapon table for an operative (ktpack weapons with profiles). */
export function weaponTable(op) {
  const rows = [];
  for (const w of op.weapons || []) {
    for (const [i, p] of (w.profiles || [{ ...w }]).entries()) {
      rows.push(
        h(
          'tr',
          {},
          h('th', { scope: 'row' }, icon(w.type === 'M' ? 'sword' : 'target'), ' ', w.name, p.name ? ` – ${p.name}` : '', i === 0 ? '' : ''),
          h('td', {}, p.atk),
          h('td', {}, `${p.hit}+`),
          h('td', {}, (p.dmg || []).join('/')),
          h('td', {}, weaponRuleChips(p.wr, gameState()?.rosters?.[op.player])),
        ),
      );
    }
  }
  if (!rows.length) return h('p', { class: 'muted' }, t('game.op.noWeapons'));
  return h(
    'table',
    { class: 'weapon-table' },
    h('thead', {}, h('tr', {}, h('th', {}, t('game.op.weapon')), statHead('atk', 'atk'), statHead('hit', 'hit'), statHead('dmg', 'dmg'), h('th', { scope: 'col' }, h('button', { type: 'button', class: 'stat-link', 'aria-label': t('game.help.ruleOf', { name: t('game.op.wr') }), onClick: () => openRuleSheet('core/stats:wr') }, t('game.op.wr'))))),
    h('tbody', {}, rows),
  );
}

/** Book damage entered by hand; at 0 wounds the players first decide what happens before removal (incap.js). */
async function bookDamage(op, amount) {
  const { actions } = await resolveIncapacitated(gameState(), [{ type: 'operative/damage', opId: op.id, amount }]);
  if (actions.length) act(actions, t('game.undo.damage', { name: op.name }));
}

function damageInput(op) {
  const input = h('input', { class: 'input input--num', type: 'number', min: 1, max: 99, inputmode: 'numeric', 'aria-label': t('game.op.damageAmount') });
  return h(
    'span',
    { class: 'damage-input' },
    input,
    button(t('game.op.applyDamage'), () => {
      const n = Math.floor(Number(input.value));
      if (n > 0) bookDamage(op, n);
    }, { danger: true }),
  );
}

function woundBar(op) {
  const pct = Math.max(0, Math.min(100, (op.wounds / op.stats.wounds) * 100));
  return h('div', { class: ['wound-bar', { 'is-injured': isInjured(op) }], role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': op.stats.wounds, 'aria-valuenow': op.wounds, 'aria-label': t('game.op.woundsAria', { n: op.wounds, max: op.stats.wounds }) }, h('span', { style: { width: `${pct}%` } }));
}

/** Compact operative card. onClick opens the detail sheet. */
export function opCard(engine, op, { onClick, highlight = false } = {}) {
  return h(
    'button',
    {
      type: 'button',
      class: ['op-card', op.player === 'A' ? 'player-a' : 'player-b', { 'is-expended': !op.ready && !op.incapacitated, 'is-down': op.incapacitated, 'is-highlight': highlight }],
      onClick: onClick || (() => openOperativeSheet(engine, op.id)),
    },
    h('span', { class: 'op-card__name' }, op.name),
    h(
      'span',
      { class: 'op-card__meta' },
      op.incapacitated
        ? h('span', { class: 'badge badge--danger' }, icon('skull'), t('game.op.incapacitated'))
        : [
            h('span', { class: ['badge', op.order === 'engage' ? 'badge--warn' : 'badge--neutral'] }, orderLabel(op.order)),
            h('span', { class: 'badge badge--neutral' }, op.ready ? t('game.op.ready') : t('game.op.expended')),
            isInjured(op) ? h('span', { class: 'badge badge--danger' }, t('game.op.injured')) : null,
            op.aplMods.length ? h('span', { class: 'badge badge--info' }, t('game.op.aplShort', { n: effectiveApl(op) })) : null,
            op.carrying ? h('span', { class: 'badge badge--brass' }, t('game.op.carrying')) : null,
            op.onGuard ? h('span', { class: 'badge badge--info' }, t('game.op.onGuard')) : null,
          ],
    ),
    h('span', { class: 'op-card__wounds' }, `${op.wounds}/${op.stats.wounds}`),
    woundBar(op),
  );
}

/** Both teams' operatives, player A first. */
export function opsOverview(engine) {
  return h(
    'section',
    { class: 'ops-overview' },
    ['A', 'B'].map((p) =>
      h(
        'div',
        { class: ['ops-team', p === 'A' ? 'player-a' : 'player-b'] },
        h('h2', { class: 'section-title' }, playerTag(engine, p), h('span', { class: 'muted small' }, ` · ${engine.teams?.[p]?.name || ''}`)),
        h('div', { class: 'ops-grid' }, Object.values(engine.operatives).filter((o) => o.player === p).map((o) => opCard(engine, o))),
      ),
    ),
  );
}

/** Detail sheet: stats, wounds +/-, order, APL modifier, marker, weapons, abilities from the roster. */
export function openOperativeSheet(engine, opId) {
  let unsub = null;
  return openSheet({
    onClose: () => unsub?.(),
    title: engine.operatives[opId]?.name || '',
    className: 'sheet--op',
    content: (body, sheet) => {
      const draw = () => {
        const e = engineState() || engine;
        const op = e.operatives[opId];
        if (!op) return clear(body);
        const rosterOp = gameState()?.rosters?.[op.player]?.operatives?.find((x) => x.id === op.teamOpId);
        fill(body, 
          h(
            'dl',
            { class: 'stat-row' },
            [
              ['apl', effectiveApl(op), op.stats.apl],
              ['move', `${effectiveMove(op)}"`, `${op.stats.move}"`],
              ['save', `${op.stats.save}+`],
              ['wounds', `${op.wounds}/${op.stats.wounds}`],
            ].map(([k, v, base]) => h('div', { class: 'stat' }, h('dt', {}, h('button', { type: 'button', class: 'stat-link', 'aria-label': t('game.help.ruleOf', { name: t(`game.stat.${k}`) }), onClick: () => openRuleSheet(`core/stats:${k}`) }, t(`game.stat.${k}`))), h('dd', {}, String(v), base != null && String(base) !== String(v) ? h('span', { class: 'muted small' }, ` (${base})`) : null))),
          ),
          // changed values (APL, Move): the rules behind the change; injured has its own callout below
          op.aplMods.length || effectiveMove(op) !== op.stats.move ? whyLine(statusRefs({ injured: false, aplMods: op.aplMods }).concat(isInjured(op) && effectiveMove(op) > op.stats.move - 2 ? ['core/concepts:move-minimum'] : [])) : null,
          isInjured(op) ? h('div', { class: 'callout callout--danger' }, h('p', {}, t('game.op.injuredHint')), ruleButton('core/concepts:injured')) : null,
          op.incapacitated
            ? null
            : h(
                'div',
                { class: 'btn-row' },
                button(t('game.op.damage1'), () => bookDamage(op, 1), { danger: true }),
                button(t('game.op.heal1'), () => act({ type: 'operative/heal', opId, amount: 1 }, t('game.undo.heal', { name: op.name }))),
                damageInput(op),
              ),
          op.incapacitated
            ? null
            : h(
                'div',
                { class: 'btn-row' },
                button(op.order === 'engage' ? t('game.op.setConceal') : t('game.op.setEngage'), () => act({ type: 'operative/set', opId, order: op.order === 'engage' ? 'conceal' : 'engage' }, t('game.undo.order'))),
                button(t('game.op.aplMinus'), () => act({ type: 'operative/apl-mod', opId, value: -1, expires: 'end-of-next-activation', source: 'manual' }, t('game.undo.apl'))),
                button(t('game.op.aplPlus'), () => act({ type: 'operative/apl-mod', opId, value: 1, expires: 'end-of-next-activation', source: 'manual' }, t('game.undo.apl'))),
                op.aplMods.length ? button(t('game.op.aplClear'), () => act({ type: 'operative/clear-apl-mods', opId }, t('game.undo.apl'))) : null,
                button(op.carrying ? t('game.op.dropMarker') : t('game.op.carryMarker'), () => act({ type: 'operative/set', opId, carrying: op.carrying ? null : 'marker' }, t('game.undo.marker'))),
                op.onGuard ? button(t('game.op.endGuard'), () => act({ type: 'operative/set', opId, onGuard: false }, t('game.undo.guardEnd'))) : null,
              ),
          op.incapacitated ? null : whyLine(['core/glossary:order', 'core/concepts:apl-limit', 'core/actions:pick-up-marker', op.onGuard ? 'core/actions:guard' : null], { text: t('game.help.rulesFor') }),
          h('h3', { class: 'section-title' }, t('game.op.weapons')),
          weaponTable(op),
          rosterOp?.abilities?.length ? [h('h3', { class: 'section-title' }, t('game.op.abilities')), rosterOp.abilities.map((a) => h('details', { class: 'ability' }, h('summary', {}, a.name), h('p', {}, a.text || '')))] : null,
          rosterOp?.actions?.length ? [h('h3', { class: 'section-title' }, t('game.op.uniqueActions')), rosterOp.actions.map((a) => h('details', { class: 'ability' }, h('summary', {}, a.name, a.ap != null ? ` · ${t('badge.ap', { n: a.ap })}` : ''), h('p', {}, a.text || '')))] : null,
          op.keywords.length ? h('p', { class: 'muted small keywords' }, op.keywords.join(', ')) : null,
        );
      };
      draw();
      unsub = app.store.subscribe(draw);
    },
  });
}

export { playerName };
