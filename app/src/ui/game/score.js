// Scoring: VP entry per op per turning point, kill grade display, scoreboard and final result.
import { h, icon, fill, add, clear } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { ruleButton } from '../rule-view.js';
import { OP_KEYS, opTotal, capOf, scoreOf, killGradeOf, primaryBonus } from '../../engine/game.js';
import { act, playerName, gameState } from './store.js';
import { button, playerTag, secretGate, infoButton, whyLine } from './parts.js';
import { scoreRef } from './help.js';

/** Without a mission pack (core only / Lite Rules) there are no ops: one plain VP row, kept in the first op slot. */
const plain = (engine) => engine.rules?.source !== 'mission';
const opLabel = (k, engine) => t(engine && plain(engine) ? 'game.score.op.plain' : `game.score.op.${k}`);
/** Ops scored in this game (the tac op can be left out via the game options). */
const opsInPlay = (engine) => (plain(engine) ? OP_KEYS.slice(0, 1) : OP_KEYS.filter((k) => k !== 'tac' || engine.rules?.options?.tacOps !== false));
/** Rule behind an op row (the op type, or plain VP without a mission pack). */
const opRef = (k, engine, mission) => scoreRef(plain(engine) ? 'plain' : k, { mission });

/** End-of-TP scoring: crit/tac VP steppers for this TP (kill op is automatic where the table applies). */
export function scoringPanel(engine) {
  const g = gameState();
  const pack = g?.mission;
  const tp = engine.tp;
  const cap = capOf(engine);
  const row = (p, k) => {
    const pl = engine.players[p];
    const thisTp = pl.vp[k][tp - 1];
    const auto = k === 'kill' && killGradeOf(engine, p) != null;
    return h(
      'div',
      { class: 'score-row' },
      h('span', { class: 'score-row__label' }, opLabel(k, engine), auto ? h('span', { class: 'muted small' }, ` · ${t('game.score.killGrade', { n: killGradeOf(engine, p) })}`) : null, infoButton(auto ? scoreRef('killGrade', { mission: pack }) : opRef(k, engine, pack), { contextPack: pack })),
      h(
        'span',
        { class: 'stepper' },
        button('−', () => act({ type: 'vp/score', player: p, op: k, vp: -1 }, t('game.undo.vp')), { small: true, disabled: thisTp <= 0 }),
        h('span', { class: 'stepper__value' }, String(thisTp)),
        button('+', () => act({ type: 'vp/score', player: p, op: k, vp: 1 }, t('game.undo.vp')), { small: true, disabled: cap != null && opTotal(pl, k, null) >= cap }),
      ),
      h('span', { class: 'muted small score-row__total' }, t('game.score.opTotal', { n: opTotal(pl, k, cap), cap: cap ?? '–' })),
    );
  };
  return h(
    'div',
    { class: 'stack' },
    engine.critOp && pack !== 'core'
      ? h('p', { class: 'score-ref' }, t('game.score.critOp'), ': ', h('strong', {}, i18n.text(pack, 'critOps', engine.critOp, 'name')), ' ', ruleButton(`${pack}/critOps:${engine.critOp}`, { contextPack: pack }))
      : null,
    ['A', 'B'].map((p) =>
      h(
        'div',
        { class: ['score-player', p === 'A' ? 'player-a' : 'player-b'] },
        h('h3', { class: 'section-title' }, playerTag(engine, p), ' ', h('span', { class: 'muted small' }, t('game.score.tpVp', { tp }))),
        opsInPlay(engine).map((k) => row(p, k)),
        engine.players[p].tacOp && pack !== 'core' && engine.rules?.options?.tacOps !== false ? (engine.players[p].tacOpRevealed ? tacOpOpen(engine, p, pack) : tacOpPeek(engine, p, pack)) : null,
      ),
    ),
    h('p', { class: 'muted small' }, t('game.score.hint')),
    // a greyed-out "+" means the op reached its maximum
    cap != null && ['A', 'B'].some((p) => opsInPlay(engine).some((k) => opTotal(engine.players[p], k, null) >= cap)) ? whyLine(scoreRef('cap', { mission: pack }), { contextPack: pack }) : null,
  );
}

/** A revealed tac op is public. */
function tacOpOpen(engine, p, pack) {
  return h('p', { class: 'score-ref' }, t('game.score.op.tac'), ': ', h('strong', {}, i18n.text(pack, 'tacOps', engine.players[p].tacOp, 'name')), ' ', ruleButton(`${pack}/tacOps:${engine.players[p].tacOp}`, { contextPack: pack }));
}

/** The tac op is secret: its card is only shown behind a pass-the-phone gate. */
function tacOpPeek(engine, p, pack) {
  const holder = h('div', { class: 'tac-peek' });
  add(holder, 
    button(t('game.score.showTacOp'), () => {
      fill(holder, 
        secretGate({
          engine,
          player: p,
          content: (done) =>
            h(
              'div',
              { class: 'stack' },
              h('p', {}, h('strong', {}, i18n.text(pack, 'tacOps', engine.players[p].tacOp, 'name')), ' ', ruleButton(`${pack}/tacOps:${engine.players[p].tacOp}`, { contextPack: pack })),
              h('p', { class: 'muted small' }, t('game.score.revealTacOpHint')),
              h('div', { class: 'btn-row' }, button(t('game.secret.done'), done, { primary: true, iconName: 'lock' }), button(t('game.score.revealTacOp'), () => act({ type: 'tac-op/reveal', player: p }, t('game.undo.tacReveal')), { iconName: 'eye' })),
            ),
        }),
      );
    }, { small: true, iconName: 'eye' }),
  );
  return holder;
}

/** Compact VP table: op × TP per player, plus bonus and total. Primary ops stay hidden until the game ends. */
export function scoreboard(engine) {
  const ended = engine.phase === 'ended';
  const cap = capOf(engine);
  const tps = Array.from({ length: engine.tpCount }, (_, i) => i + 1);
  const table = (p) => {
    const pl = engine.players[p];
    return h(
      'table',
      { class: ['score-table', p === 'A' ? 'player-a' : 'player-b'] },
      h('caption', {}, playerTag(engine, p)),
      h('thead', {}, h('tr', {}, h('th', {}, ''), tps.map((n) => h('th', { scope: 'col' }, t('game.score.tpShort', { n }))), h('th', { scope: 'col' }, t('game.score.sum')))),
      h(
        'tbody',
        {},
        opsInPlay(engine).map((k) =>
          h('tr', { class: { 'is-primary': ended && pl.primaryOp === k } }, h('th', { scope: 'row' }, opLabel(k, engine), ended && pl.primaryOp === k ? ' ★' : ''), tps.map((n) => h('td', {}, String(pl.vp[k][n - 1]))), h('td', {}, String(opTotal(pl, k, cap)))),
        ),
        ended && engine.rules?.primaryOp ? h('tr', {}, h('th', { scope: 'row' }, t('game.score.bonus'), infoButton(scoreRef('bonus', { mission: gameState()?.mission }))), tps.map(() => h('td', {}, '')), h('td', {}, String(primaryBonus(pl, cap)))) : null,
        h('tr', { class: 'score-table__total' }, h('th', { scope: 'row' }, t('game.score.total')), tps.map(() => h('td', {}, '')), h('td', {}, String(scoreOf(engine, p, { includeBonus: ended })))),
      ),
    );
  };
  return h('div', { class: 'scoreboard' }, table('A'), table('B'));
}

/** Final result view. */
export function resultView(engine) {
  const r = engine.result || {};
  const text = r.winner === 'draw' ? t('game.score.draw') : t('game.score.winner', { name: playerName(engine, r.winner) });
  return h(
    'div',
    { class: 'stack' },
    h('div', { class: 'result-banner' }, icon('skull'), h('p', { class: 'result-banner__text' }, text), h('p', { class: 'result-banner__score' }, `${r.A ?? 0} : ${r.B ?? 0}`)),
    !engine.rules?.primaryOp ? null : h('p', { class: 'muted small' }, ['A', 'B'].map((p) => `${playerName(engine, p)}: ${t('game.score.primaryWas', { op: engine.players[p].primaryOp ? opLabel(engine.players[p].primaryOp) : '–' })}`).join(' · '), ' ', infoButton(scoreRef('primary', { mission: gameState()?.mission }))),
    whyLine(scoreRef('result', { mission: gameState()?.mission })),
    scoreboard(engine),
  );
}
