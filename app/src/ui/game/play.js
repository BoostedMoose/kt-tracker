// Game screen: status strip, the current prompt (driven by engine nextPrompt), operatives, tools.
// No rules logic here: availability, CP gain, alternation etc. all come from the engine.
import { h, icon, fill, add, clear } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { renderMarkdown } from '../../core/markdown.js';
import { getData } from '../../core/data-service.js';
import { navigate, href } from '../router.js';
import { ruleButton, openRuleSheet } from '../rule-view.js';
import { openSheet } from '../components/sheet.js';
import { toast } from '../components/toast.js';
import { nextPrompt, availableActions, effectiveApl, effectiveMove, isInjured, initiativeDecider, other, requiredGambitsMissing, scoreOf, opsOf, readyCpGains } from '../../engine/game.js';
import { ensureGameSlice, gameState, act, playerName, engineCtx, setMeta } from './store.js';
import { remindersPanel, optionsOf, chosenOptions, openOptions } from './remind.js';
import { resolveIncapacitated } from './incap.js';
import { stepPanel, button, diceInput, secretGate, playerTag, radioList, checkList, helpTips, whyLine, infoButton, newcomerToggle, openGlossarySheet } from './parts.js';
import { promptHelp, reasonRef, conditionRef, statusRefs, turningPointRef, combatStepHelp, SCORELINE_REFS } from './help.js';
import { opCard, orderLabel, openOperativeSheet } from './ops.js';
import { scoreline, battlefield, hand, snapshot, fxFor } from './table.js';
import { scoringPanel, scoreboard, resultView } from './score.js';

/** Rule of an action for this game: core, mission pack, or none for a datacard (unique) action. */
const actionRef = (pack, id) => (pack === 'unique' ? null : `${pack}/actions:${id}`);
/** Rules behind an operative's changed values (injured, Move minimum, APL limit, Stun). */
const opStatusRefs = (op) => statusRefs({ injured: isInjured(op), aplMods: op.aplMods, baseMove: op.stats.move, move: effectiveMove(op) });

const actionText = (pack, id, field = 'name') => i18n.text(pack, 'actions', id, field);
const SHOOT_LIKE = new Set(['shoot']); // Guard only puts the operative on guard; the free Shoot/Fight comes with the interrupt
const FIGHT_LIKE = new Set(['fight', 'hatchway-fight', 'door-fight', 'bunker-fight']);

/** Label for an engine availability reason / condition code; falls back to the raw code. */
function reasonLabel(code) {
  const [k, ...rest] = String(code).split(':');
  const arg = rest.join(':');
  if (k === 'exclusive-with') return t('game.reason.exclusiveWith', { action: actionText('core', arg) || arg });
  if (k === 'not-before-tp') return t('game.reason.notBeforeTp', { n: arg });
  if (k === 'requires') return t('game.reason.requires', { cond: condLabel(arg) });
  const key = `game.reason.${k}`;
  return i18n.has(key) ? t(key) : t('game.reason.forbiddenIf', { cond: condLabel(k) });
}
function condLabel(code) {
  const neg = code.startsWith('not:');
  const c = neg ? code.slice(4) : code;
  const key = `game.cond.${c}`;
  const base = i18n.has(key) ? t(key) : c.replace(/-/g, ' ');
  return neg ? t('game.cond.negated', { cond: base }) : base;
}

/** Unique actions from the operative's datacard (roster, on-device): offered like any other action. */
function uniqueActions(g, op) {
  const r = g?.rosters?.[op.player]?.operatives?.find((x) => x.id === op.teamOpId);
  return (r?.actions || []).map((a) => ({ id: `unique:${a.id}`, type: 'unique', ap: a.ap ?? 1, _pack: 'unique', _def: a }));
}
/** Every action beyond the core list this operative can take: mission actions and its own unique actions. */
const extraActionsOf = (g, op) => [...missionActions(g, op.player), ...uniqueActions(g, op)];
/** Display name of an action id for this operative (core, mission pack or datacard). */
function actionName(g, op, id) {
  const x = extraActionsOf(g, op).find((a) => a.id === id);
  if (x?._def) return x._def.name || id;
  return actionText(x?._pack || 'core', id) || id;
}

/** Mission actions available to this player (crit op + own tac op), from the mission pack. */
function missionActions(g, player) {
  if (!g || g.mission === 'core') return [];
  const list = getData()?.catalog.list(g.mission, 'actions') || [];
  const e = g.engine;
  return list.filter((a) => a.op === `critOps:${e.critOp}` || (e.players[player].tacOp && a.op === `tacOps:${e.players[player].tacOp}`)).map((a) => ({ ...a, _pack: g.mission }));
}

async function combatApi() {
  try {
    const m = await import('../combat/index.js');
    return typeof m.openShootAssistant === 'function' ? m : null;
  } catch {
    return null;
  }
}

export function renderPlay({ el, ctx }) {
  ensureGameSlice();
  // Situation answers (e.g. in enemy control range) are only valid until the next action: a move can change them.
  const ui = { key: null, situation: {}, pickOp: null, rollWinner: null, adjust: {}, prev: null };

  const draw = () => {
    const g = gameState();
    if (!g) {
      ctx.shell.setHeader({ title: t('game.play.title'), back: '/' });
      return fill(el, h('div', { class: 'callout callout--info' }, h('p', {}, t('game.play.noGame')), h('a', { class: 'btn btn--primary', href: href('/game/new') }, icon('play'), t('home.newGame'))));
    }
    if (g.status === 'setup') return navigate('/game/new', { replace: true });
    const e = g.engine;
    const p = nextPrompt(e);
    const key = `${e.tp}:${e.firefight?.active?.opId || e.firefight?.counteract?.opId || ''}:${e.firefight?.active?.actions.length ?? ''}`;
    if (key !== ui.key) ui.situation = {};
    if (p.player !== ui.handActor) ui.handOf = null; // the hand follows the player on turn until a tab is tapped
    ui.handActor = p.player;
    ui.key = key;
    ctx.shell.setHeader({ title: headerTitle(e), subtitle: [e.phase !== 'ended' ? t(`game.phase.${e.phase}`) : null, p.player ? t('game.play.turnOf', { name: playerName(e, p.player) }) : null].filter(Boolean).join(' · ') || null, back: '/', context: scoreline(e, ui.prev, { onExplain: scorelineLegend }) });
    fill(el,
      h(
        'div',
        { class: 'stack game-screen' },
        phaseTrack(g, p),
        battlefield(g, p, { ...pickSpec(e, p), prev: ui.prev, onOpen: (op) => openOperativeSheet(e, op.id) }),
        promptView(g, p),
        hand(g, p, { show: ui.handOf, onShow: (x) => { ui.handOf = x; draw(); } }),
        remindersPanel(g, { open: g.view === 'compact' }),
        toolsRow(g),
      ),
    );
    const fx = fxFor(e, p, ui.prev);
    if (fx) el.append(fx);
    ui.prev = snapshot(e, p);
  };

  /** Which tokens on the table the current step lets the player tap, and what a tap does. */
  const pickSpec = (e, p) => {
    if (p.kind === 'choose-operative') return { pickable: p.ready, picked: pickedOp(e, p)?.id ?? null, onPick: (op) => { ui.pickOp = op.id; draw(); } };
    if (p.kind === 'counteract-offer') return { pickable: p.candidates, onPick: (op) => act({ type: 'counteract/start', opId: op.id }, t('game.undo.counteract')) };
    return {};
  };
  /** The operative picked for activation. A single ready operative is pre-selected: its order is still chosen. */
  const pickedOp = (e, p) => {
    const id = ui.pickOp && p.ready.includes(ui.pickOp) ? ui.pickOp : p.ready.length === 1 ? p.ready[0] : null;
    return id ? e.operatives[id] : null;
  };

  /** Where the turning point stands: Initiative › Bereit › Manöver › Gefecht › Wertung. A tap opens the turning point rule. */
  const phaseTrack = (g, p) => {
    const e = g.engine;
    if (e.phase === 'ended') return null;
    const at = e.phase === 'strategy' ? e.step : p.kind === 'end-turning-point' ? 'score' : 'firefight';
    const steps = ['initiative', 'ready', 'gambit', 'firefight', 'score'];
    const idx = steps.indexOf(at);
    const ref = turningPointRef(g.mission);
    const pack = ref.split('/')[0];
    return h(
      'div',
      { class: 'phase-track-wrap' },
      h('ol', { class: 'phase-track', 'aria-label': t('game.track.label') }, steps.map((s, i) => h('li', { class: ['phase-track__step', { 'is-done': i < idx, 'is-now': i === idx }], 'aria-current': i === idx ? 'step' : null }, t(`game.track.${s}`)))),
      infoButton(ref, { contextPack: pack, label: t('game.help.trackRule') }),
    );
  };

  /** Legend for the score bar in the header: each term with its pack short text; a tap opens the rule. */
  function scorelineLegend() {
    const data = getData();
    openSheet({
      title: t('game.help.legendTitle'),
      content: (body) =>
        add(body, h('ul', { class: 'gloss-list__items' }, SCORELINE_REFS.map((ref) => {
          const r = data?.catalog.resolve(ref, 'core');
          if (!r) return null;
          return h('li', {}, h('button', { type: 'button', class: 'gloss-row', onClick: () => openRuleSheet(ref) }, h('span', { class: 'gloss-row__name' }, i18n.text(r.packId, r.collection, r.id, 'name')), h('span', { class: 'gloss-row__short' }, i18n.textInfo(r.packId, r.collection, r.id, 'short')?.value || '')));
        }))),
    });
  }

  const headerTitle = (e) => {
    if (e.phase === 'ended') return t('game.play.ended');
    return t('game.play.header', { tp: e.tp, total: e.tpCount });
  };

  // ---------------------------------------------------------------------------------------------
  // Every prompt panel carries the newcomer tips of its step (hidden when the newcomer mode is off).
  let curHelp = null;
  const panel = (o) => stepPanel({ help: curHelp, ...o });
  const panelOf = panel; // for views that keep a local `panel` node

  function promptView(g, p) {
    const e = g.engine;
    curHelp = promptHelp(p.kind, { mission: g.mission });
    switch (p.kind) {
      case 'initiative-roll-off':
        return g.view === 'compact' ? compactInitiative(g) : coreInitiative(e);
      case 'initiative-roll':
        if (g.view === 'compact') return compactInitiative(g);
        return panel({
          title: t('game.prompt.initiativeRoll'),
          ruleRef: `${g.mission}/procedures:ao-initiative`,
          rulePack: g.mission,
          body: [diceInput({ labels: ['A', 'B'].map((x) => playerName(e, x)), onChange: ([A, B]) => act({ type: 'initiative/roll', rolls: { A, B } }, t('game.undo.initiativeRoll')) })],
        });
      case 'initiative-cards':
        return initiativeCards(g, p);
      case 'initiative-decide':
        return panel({
          title: t('game.prompt.initiativeDecide', { name: playerName(e, p.player) }),
          ruleRef: `${g.mission}/procedures:ao-initiative`,
          rulePack: g.mission,
          body: [h('p', {}, t('game.prompt.initiativeResult', { a: e.initRoll?.results.A, b: e.initRoll?.results.B }))],
          actions: [
            button(t('game.wizard.takeInitiative', { name: playerName(e, p.player) }), () => act({ type: 'initiative/set', player: p.player }, t('game.undo.initiative')), { primary: true }),
            button(t('game.wizard.giveInitiative', { name: playerName(e, other(p.player)) }), () => act({ type: 'initiative/set', player: other(p.player) }, t('game.undo.initiative'))),
          ],
        });
      case 'ready':
        return readyPrompt(e);
      case 'gambit':
        return gambitPrompt(g, p);
      case 'choose-operative':
        return chooseOperative(e, p);
      case 'activation':
        return g.view === 'compact' ? compactActivation(g, p, false) : activationPrompt(g, p, false);
      case 'counteract-offer':
        return counteractOffer(e, p);
      case 'counteract-action':
        return g.view === 'compact' ? compactActivation(g, p, true) : activationPrompt(g, p, true);
      case 'end-turning-point':
        return panel({
          title: t('game.prompt.endTp', { tp: e.tp }),
          ruleRef: turningPointRef(g.mission),
          rulePack: g.mission,
          body: [scoringPanel(e)],
          actions: [button(p.last ? t('game.prompt.endGame') : t('game.prompt.endTpButton'), () => act({ type: 'tp/end' }, t('game.undo.tpEnd')), { primary: true })],
        });
      case 'game-over':
        return h('div', { class: 'stack' }, helpTips(curHelp, { contextPack: g.mission }), resultView(e));
      default:
        return h('p', { class: 'muted' }, t('game.prompt.none'));
    }
  }

  /**
   * Compact view: the roll-off is played at the table (dice, ties, initiative cards). The app reminds of the rules
   * and records who won it and who that player gives the initiative to.
   */
  function compactInitiative(g) {
    const e = g.engine;
    const cards = !!e.rules.initiative?.cards;
    const win = ui.rollWinner;
    const set = (to) => { ui.rollWinner = null; act({ type: 'initiative/set', player: to, ...(cards ? { rollWinner: win } : { decidedBy: win }) }, t('game.undo.initiative')); };
    const held = cards ? ['A', 'B'].filter((x) => e.players[x].initiativeCards.length) : [];
    return panel({
      title: t('game.prompt.initiativeRoll'),
      ruleRef: cards ? `${g.mission}/procedures:ao-initiative` : 'core/procedures:strategy-phase',
      rulePack: cards ? g.mission : 'core',
      body: [
        h('p', {}, t(cards ? 'game.compact.rollOffCards' : 'game.compact.rollOff')),
        held.map((x) => h('div', { class: 'held-cards' }, playerTag(e, x), e.players[x].initiativeCards.map((c) => h('span', { class: 'rule-pair' }, button(t('game.compact.cardSpent', { name: i18n.text(g.mission, 'initiativeCards', c, 'name') }), () => act({ type: 'initiative/card-spent', player: x, cardId: c }, t('game.undo.card')), { small: true }), infoButton(`${g.mission}/initiativeCards:${c}`, { contextPack: g.mission }))))),
        h('h3', { class: 'section-title' }, t('game.compact.whoWon')),
        h('div', { class: 'btn-row pick-row' }, ['A', 'B'].map((x) => h('button', { type: 'button', class: ['btn', 'pick-btn', x === 'A' ? 'player-a' : 'player-b', { 'is-on': win === x }], 'aria-pressed': String(win === x), onClick: () => { ui.rollWinner = x; draw(); } }, playerName(e, x)))),
        win ? h('p', {}, playerTag(e, win), ' ', t('game.wizard.winnerDecides')) : null,
      ],
      actions: win ? [button(t('game.wizard.takeInitiative', { name: playerName(e, win) }), () => set(win), { primary: true }), button(t('game.wizard.giveInitiative', { name: playerName(e, other(win)) }), () => set(other(win)))] : [],
    });
  }

  function coreInitiative(e) {
    const panel = h('div');
    const help = curHelp;
    const draw2 = (vals) => {
      const body = [diceInput({ labels: ['A', 'B'].map((x) => playerName(e, x)), values: vals || [], onChange: (v) => draw2(v) })];
      if (vals) {
        const decider = initiativeDecider(vals[0], vals[1], e.initiative);
        if (!decider) body.push(h('p', {}, t('game.wizard.tieReroll'), ' ', infoButton('core/concepts:roll-off')));
        else {
          body.push(
            h('p', {}, playerTag(e, decider), ' ', t('game.wizard.winnerDecides')),
            h('div', { class: 'btn-row' }, button(t('game.wizard.takeInitiative', { name: playerName(e, decider) }), () => act({ type: 'initiative/set', player: decider, decidedBy: decider }, t('game.undo.initiative')), { primary: true }), button(t('game.wizard.giveInitiative', { name: playerName(e, other(decider)) }), () => act({ type: 'initiative/set', player: other(decider), decidedBy: decider }, t('game.undo.initiative')))),
          );
        }
      }
      fill(panel, panelOf({ title: t('game.prompt.initiativeRoll'), ruleRef: 'core/procedures:strategy-phase', help, body }));
    };
    draw2(null);
    return panel;
  }

  function initiativeCards(g, p) {
    const e = g.engine;
    const pl = e.players[p.player];
    const cards = pl.initiativeCards;
    const res = p.results;
    // each card: its name, the way to play it and its rule
    const cardRow = (c, ...controls) => h('div', { class: 'card-use' }, h('span', { class: 'card-use__name' }, i18n.text(g.mission, 'initiativeCards', c, 'name')), ...controls, infoButton(`${g.mission}/initiativeCards:${c}`, { contextPack: g.mission }));
    const cardBtns = cards.map((c) => {
      const eff = e.rules.initiative.cards[c] || {};
      if (eff.reRollOwnDie) {
        return cardRow(c, button(t('game.prompt.cardReroll'), () => {
          const s = openSheet({
            title: t('game.prompt.cardReroll'),
            content: (body) => add(body, diceInput({ labels: [playerName(e, p.player)], onChange: ([v]) => { s.close?.(); act({ type: 'initiative/card', player: p.player, cardId: c, roll: v }, t('game.undo.card')); } })),
          });
        }));
      }
      const n = eff.modifyOwnResult;
      return cardRow(c, button(`+${n}`, () => act({ type: 'initiative/card', player: p.player, cardId: c, delta: n }, t('game.undo.card'))), button(`−${n}`, () => act({ type: 'initiative/card', player: p.player, cardId: c, delta: -n }, t('game.undo.card'))), h('span', { class: 'muted small' }, t('game.prompt.cardPm', { n })));
    });
    const adjust = p.canAdjust
      ? h(
          'details',
          { class: 'adjust' },
          h('summary', {}, t('game.prompt.teamRuleAdjust')),
          ['A', 'B'].map((x) => {
            const inp = h('input', { class: 'input input--num', type: 'number', value: res[x], 'aria-label': playerName(e, x) });
            return h('div', { class: 'btn-row' }, playerTag(e, x), inp, button(t('common.confirm'), () => act({ type: 'initiative/adjust', player: x, result: Math.floor(Number(inp.value)), reason: 'team-rule' }, t('game.undo.initiativeAdjust')), { small: true }));
          }),
        )
      : null;
    return panel({
      title: t('game.prompt.initiativeCards', { name: playerName(e, p.player) }),
      ruleRef: `${g.mission}/procedures:ao-initiative`,
      rulePack: g.mission,
      body: [
        h('p', { class: 'initiative-standing' }, playerTag(e, 'A'), ` ${res.A} : ${res.B} `, playerTag(e, 'B'), p.standing.tie ? [h('span', { class: 'muted small' }, ` · ${t('game.prompt.tieWinner', { name: playerName(e, p.standing.winner) })}`), infoButton(`${g.mission}/procedures:ao-initiative`, { contextPack: g.mission })] : null),
        cards.length ? h('div', { class: 'stack' }, cardBtns) : h('p', { class: 'muted' }, t('game.prompt.noCards')),
        adjust,
      ],
      actions: [button(t('game.prompt.pass'), () => act({ type: 'initiative/pass', player: p.player }, t('game.undo.pass')))],
    });
  }

  function readyPrompt(e) {
    const gains = readyCpGains(e, engineCtx());
    return panel({
      title: t('game.prompt.ready'),
      ruleRef: 'core/procedures:strategy-phase',
      body: [h('p', {}, t('game.prompt.readyHint')), h('ul', {}, ['A', 'B'].map((x) => h('li', {}, playerTag(e, x), ` +${t('badge.cp', { n: gains[x] })}`))), whyLine('core/procedures:strategy-phase')],
      actions: [button(t('game.prompt.readyButton'), () => act({ type: 'strategy/ready' }, t('game.undo.ready')), { primary: true })],
    });
  }

  /**
   * approved-ops tacOps: a tac op can have its own STRATEGIC GAMBIT (or is revealed as one) in certain turning points.
   * The tac op is secret until then, so the offer sits behind the pass-the-phone gate; using it reveals the tac op.
   */
  function tacOpGambit(g, player) {
    const e = g.engine;
    const pl = e.players[player];
    if (g.mission === 'core' || !pl.tacOp || e.rules.options?.tacOps === false) return null;
    const def = (getData()?.catalog.list(g.mission, 'tacOps') || []).find((x) => x.id === pl.tacOp);
    const inTp = (x) => (x.tps ? x.tps.includes(e.tp) : e.tp >= (x.tpMin ?? 1));
    const used = pl.gambitsUsed.includes('tac-op');
    const content = (done) => {
      const gambits = (def?.gambits || []).filter(inTp);
      const revealNow = def?.reveal?.when === 'gambit' && inTp(def.reveal) && !pl.tacOpRevealed;
      const can = !used && (gambits.length > 0 || revealNow);
      return h(
        'div',
        { class: 'stack' },
        h('p', {}, h('strong', {}, i18n.text(g.mission, 'tacOps', pl.tacOp, 'name')), ' ', ruleButton(`${g.mission}/tacOps:${pl.tacOp}`, { contextPack: g.mission })),
        h('p', { class: 'muted small' }, t(used ? 'game.prompt.tacGambitUsed' : can ? (pl.tacOpRevealed ? 'game.prompt.tacGambitHint' : 'game.prompt.tacGambitReveals') : 'game.prompt.tacGambitNone')),
        h(
          'div',
          { class: 'btn-row' },
          can ? button(t(gambits.length ? 'game.prompt.tacGambitUse' : 'game.prompt.tacReveal'), () => act({ type: 'gambit/use', player, gambitId: 'tac-op', cp: 0 }, t('game.undo.tacGambit')), { primary: true }) : null,
          done ? button(t('game.secret.done'), done, { iconName: 'lock' }) : null,
        ),
      );
    };
    return h('div', { class: 'stack tac-gambit' }, h('h3', { class: 'section-title' }, t('game.prompt.tacGambit')), pl.tacOpRevealed ? content(null) : secretGate({ engine: e, player, content }));
  }

  function gambitPrompt(g, p) {
    const e = g.engine;
    const roster = g.rosters?.[p.player];
    const pl = e.players[p.player];
    const ploysOn = e.rules.options?.ploys !== false;
    const ploys = ploysOn ? roster?.ploys?.strategy || [] : [];
    const req = p.required || [];
    const body = [];
    if (req.includes('primary-op')) {
      body.push(
        h('div', { class: 'callout callout--warn' }, h('p', {}, t('game.prompt.primaryRequired')), ruleButton(`${g.mission}/opTypes:primary-op`, { contextPack: g.mission })),
        secretGate({
          engine: e,
          player: p.player,
          content: (done) => {
            let choice = null;
            return h('div', { class: 'stack' }, radioList({ name: 'primary', value: null, onChange: (v) => (choice = v), items: ['crit', 'tac', 'kill'].filter((k) => !e.rules.primaryOp?.options || e.rules.primaryOp.options.includes(`${k}-op`)).map((k) => ({ value: k, label: t(`game.score.op.${k}`) })) }), button(t('game.secret.done'), () => (choice ? (done(), act({ type: 'gambit/use', player: p.player, gambitId: 'primary-op', op: choice, cp: 0 }, t('game.undo.primary'))) : toast(t('game.err.pickPrimary'), { tone: 'warn' })), { primary: true, iconName: 'lock' }));
          },
        }),
      );
    }
    const tac = tacOpGambit(g, p.player);
    if (tac) body.push(tac);
    body.push(
      ploys.length
        ? h(
            'div',
            { class: 'ploy-list' },
            ploys.map((pl2) => {
              const used = pl.gambitsUsed.includes(pl2.id);
              return h(
                'div',
                { class: ['ploy', { 'is-used': used }] },
                h('details', {}, h('summary', {}, h('strong', {}, pl2.name), ` · ${t('badge.cp', { n: pl2.cp ?? 1 })}`), h('div', { class: 'prose', html: renderMarkdown(pl2.text || '') })),
                button(used ? t('game.prompt.used') : t('game.prompt.use'), () => act({ type: 'gambit/use', player: p.player, gambitId: pl2.id, cp: pl2.cp ?? 1 }, t('game.undo.gambit', { name: pl2.name })), { small: true, disabled: used || pl.cp < (pl2.cp ?? 1) }),
                ployBlocked(used, pl.cp, pl2.cp ?? 1),
              );
            }),
          )
        : h('p', { class: 'muted' }, t(ploysOn ? 'game.prompt.noPloys' : 'game.prompt.ploysOff')),
      ploys.length ? whyLine('core/ploys:ploy-rules', { text: t('game.help.rulesFor') }) : null,
      button(t('game.prompt.otherGambit'), () => act({ type: 'gambit/use', player: p.player, gambitId: `other-${e.log.length}`, cp: 0 }, t('game.undo.gambitOther')), { small: true }),
    );
    return panel({
      title: t('game.prompt.gambit', { name: playerName(e, p.player) }),
      ruleRef: 'core/procedures:strategy-phase',
      body,
      actions: [button(t('game.prompt.pass'), () => act({ type: 'gambit/pass', player: p.player }, t('game.undo.pass')), { disabled: req.length > 0 })],
    });
  }

  /** Pick on the table, then choose the order: the order tile starts the activation. Same in both views. */
  function chooseOperative(e, p) {
    const picked = pickedOp(e, p);
    const start = (order) => { ui.pickOp = null; act({ type: 'activation/start', opId: picked.id, order }, t('game.undo.activate', { name: picked.name })); };
    const body = picked
      ? [
          h('div', { class: ['picked-op', picked.player === 'A' ? 'player-a' : 'player-b'] }, h('span', { class: 'picked-op__name' }, picked.name), h('span', { class: 'picked-op__wounds' }, `${picked.wounds}/${picked.stats.wounds}`), isInjured(picked) ? h('span', { class: 'badge badge--danger' }, t('game.op.injured')) : null, button(t('game.table.details'), () => openOperativeSheet(e, picked.id), { small: true })),
          whyLine(opStatusRefs(picked)),
          h('p', { class: 'muted small' }, t('game.table.orderHint')),
          h('div', { class: 'order-pick' }, ['engage', 'conceal'].map((o) =>
            h('div', { class: 'order-pick__col' },
              h('button', { type: 'button', class: ['btn', 'order-btn', `order-btn--${o}`, { 'btn--primary': picked.order === o }], onClick: () => start(o) }, h('span', { class: ['token__order', `token__order--${o}`], 'aria-hidden': 'true' }), h('span', { class: 'order-btn__name' }, orderLabel(o)), h('span', { class: 'order-btn__hint' }, i18n.text('core', 'orders', o, 'short'))),
              ruleButton(`core/orders:${o}`),
            ))),
        ]
      : [h('p', { class: 'pick-hint' }, t('game.table.pickHint'))];
    return panel({ title: t('game.prompt.chooseOperative', { name: playerName(e, p.player) }), ruleRef: 'core/procedures:activation', body });
  }

  function counteractOffer(e, p) {
    return panel({
      title: t('game.prompt.counteract', { name: playerName(e, p.player) }),
      ruleRef: 'core/procedures:counteract',
      body: [h('p', {}, t('game.prompt.counteractHint')), h('p', { class: 'pick-hint' }, t('game.table.counteractPick'))],
      actions: [button(t('game.prompt.noCounteract'), () => act({ type: 'counteract/pass' }, t('game.undo.pass')))],
    });
  }

  // --- compact view: track whose turn it is, not every action --------------------------------------
  // The engine still runs the exact alternation (activation, counteract, end of the turning point). Single actions,
  // AP and conditions are not recorded here: the players play them at the table. The dice assistant stays optional.
  function compactActivation(g, p, counteract) {
    const e = g.engine;
    const op = e.operatives[p.opId];
    const rosterOp = g.rosters?.[op.player]?.operatives?.find((x) => x.id === op.teamOpId);
    const own = [...(rosterOp?.abilities || []), ...(rosterOp?.actions || []).map((a) => ({ ...a, name: `${a.name} · ${t('badge.ap', { n: a.ap ?? 1 })}` }))];
    const guards = counteract ? [] : opsOf(e, other(op.player)).filter((o) => o.onGuard);
    const end = () =>
      counteract
        // the once-per-TP counteract is spent by its action; the compact view records it as one untracked action
        ? act([{ type: 'counteract/action', actionId: 'untracked', custom: true }, { type: 'counteract/end' }], t('game.undo.endActivation', { name: op.name }))
        : act({ type: 'activation/end' }, t('game.undo.endActivation', { name: op.name }));
    return panel({
      title: counteract ? t('game.prompt.counteracting', { name: op.name }) : t('game.prompt.activating', { name: op.name }),
      ruleRef: counteract ? 'core/procedures:counteract' : 'core/procedures:activation',
      body: [
        opCard(e, op, { onClick: () => openOperativeSheet(e, op.id) }),
        h('p', { class: 'activation-meta' }, counteract ? t('game.prompt.counteractLimits') : t('game.compact.apl', { n: effectiveApl(op) }), ' · ', t('game.prompt.move', { n: effectiveMove(op) }), ' · ', orderLabel(op.order), isInjured(op) ? h('span', { class: 'badge badge--danger' }, t('game.op.injured')) : null, infoButton(counteract ? 'core/procedures:counteract' : 'core/stats:apl')),
        whyLine(opStatusRefs(op)),
        h('p', { class: 'muted small' }, i18n.text('core', 'orders', op.order, 'short')),
        own.length ? h('div', { class: 'compact-own' }, h('h4', { class: 'team-ref__head' }, t('game.compact.ownRules')), own.map((a) => h('details', { class: 'ability' }, h('summary', {}, a.name), h('div', { class: 'prose', html: renderMarkdown(a.text || '') })))) : null,
        guards.length && !e.firefight.active?.guardInterrupted
          ? h('div', { class: 'callout callout--info guard-offer' }, h('p', {}, t('game.compact.guardHint'), ' ', ruleButton('core/actions:guard')), guards.map((o) => h('div', { class: 'btn-row' }, button(t('game.compact.guardUsed', { name: o.name }), () => act({ type: 'guard/interrupt', opId: o.id, untracked: true }, t('game.undo.guard', { name: o.name })), { small: true, iconName: 'target' }))))
          : null,
        h('p', { class: 'muted small' }, t('game.compact.rollsAtTable')),
        h('div', { class: 'btn-row' }, ['shoot', 'fight'].map((k) => h('span', { class: 'rule-pair' }, actionText('core', k), ' ', ruleButton(`core/actions:${k}`)))),
        h(
          'div',
          { class: 'btn-row' },
          counteract ? null : [button(op.onGuard ? t('game.op.endGuard') : t('game.compact.setGuard'), () => act({ type: 'operative/set', opId: op.id, onGuard: !op.onGuard }, t('game.undo.guardEnd')), { small: true }), infoButton('core/actions:guard')],
        ),
      ],
      actions: [button(counteract ? t('game.compact.counteractDone') : t('game.compact.activationDone'), end, { primary: true })],
    });
  }

  // --- activation / counteract ------------------------------------------------------------------
  function activationPrompt(g, p, counteract) {
    const e = g.engine;
    const op = e.operatives[p.opId];
    const run = counteract ? e.firefight.counteract : e.firefight.active;
    const extra = extraActionsOf(g, op);
    const sit = ui.situation;
    const opts = availableActions(e, engineCtx(), op.id, sit, { counteract, extraActions: extra });
    const packOf = (id) => extra.find((x) => x.id === id)?._pack || 'core';
    const done = run.actions.map((a) => actionName(g, op, a.id));
    const crQ = sit['in-enemy-control-range'];
    const allowed = opts.filter((o) => o.allowed);
    const blocked = opts.filter((o) => !o.allowed);
    const body = [
      opCard(e, op, {}),
      h('p', { class: 'activation-meta' }, counteract ? t('game.prompt.counteractLimits') : t('game.prompt.apLeft', { n: p.apLeft, apl: effectiveApl(op) }), ' · ', t('game.prompt.move', { n: effectiveMove(op) }), isInjured(op) ? h('span', { class: 'badge badge--danger' }, t('game.op.injured')) : null, infoButton(counteract ? 'core/procedures:counteract' : 'core/stats:apl')),
      whyLine(opStatusRefs(op)),
      done.length ? h('p', { class: 'muted small' }, t('game.prompt.done', { list: done.join(', ') })) : null,
      h(
        'div',
        { class: 'situation' },
        h('span', {}, t('game.cond.in-enemy-control-range'), ' ', ruleButton('core/concepts:control-range')),
        h('span', { class: 'btn-row' }, button(t('common.yes'), () => { sit['in-enemy-control-range'] = true; draw(); }, { small: true, primary: crQ === true }), button(t('common.no'), () => { sit['in-enemy-control-range'] = false; draw(); }, { small: true, primary: crQ === false })),
      ),
      guardOffer(g, op, run),
      counteract && run.actions.length ? null : h('div', { class: 'action-list' }, allowed.map((o) => actionButton(g, op, o, packOf(o.id), counteract))),
      blocked.length ? h('details', { class: 'blocked-actions' }, h('summary', {}, t('game.prompt.blocked', { n: blocked.length })), h('ul', {}, blocked.map((o) => blockedItem(g, op, o, packOf(o.id))))) : null,
    ];
    return panel({
      title: counteract ? t('game.prompt.counteracting', { name: op.name }) : t('game.prompt.activating', { name: op.name }),
      ruleRef: counteract ? 'core/procedures:counteract' : 'core/procedures:activation',
      body,
      actions: [button(counteract ? t('game.prompt.endCounteract') : t('game.prompt.endActivation'), () => act({ type: counteract ? 'counteract/end' : 'activation/end' }, t('game.undo.endActivation', { name: op.name })), { primary: true })],
    });
  }

  /** core/actions:guard — enemy operatives on guard may interrupt once after an action of the active operative. */
  function guardOffer(g, activeOp, run) {
    const e = g.engine;
    const guards = opsOf(e, other(activeOp.player)).filter((o) => o.onGuard);
    // once per enemy activation; a counteract is not an activation
    if (!guards.length || run.guardInterrupted || e.firefight.counteract) return null;
    const ready = run.actions.length > 0;
    return h(
      'div',
      { class: 'callout callout--info guard-offer' },
      h('p', {}, t(ready ? 'game.guard.offer' : 'game.guard.wait'), ' ', ruleButton('core/actions:guard')),
      guards.map((o) => h('div', { class: 'btn-row' }, button(t('game.guard.interrupt', { name: o.name }), () => guardInterrupt(g, o), { small: true, disabled: !ready, iconName: 'target' }), button(t('game.guard.end', { name: o.name }), () => act({ type: 'operative/set', opId: o.id, onGuard: false }, t('game.undo.guardEnd')), { small: true }))),
    );
  }

  async function guardInterrupt(g, guardOp) {
    const kind = await new Promise((resolve) => {
      let settled = false;
      const pick = (v) => { settled = true; s.close?.(); resolve(v); };
      const s = openSheet({
        title: t('game.guard.title', { name: guardOp.name }),
        onClose: () => !settled && resolve(null),
        content: (body) => add(body, h('p', {}, t('game.guard.hint'), ' ', ruleButton('core/actions:guard')), h('p', { class: 'muted small' }, t('game.guard.pointBlank')), h('div', { class: 'btn-row' }, button(actionText('core', 'shoot'), () => pick('shoot'), { primary: true, iconName: 'target' }), button(actionText('core', 'fight'), () => pick('fight'), { iconName: 'sword' }))),
      });
    });
    if (!kind) return;
    const outcome = await runCombat(g, guardOp, kind);
    if (outcome === undefined) return;
    const e = gameState().engine;
    const follow = await settle(g, outcome, [...outcomeActions(e, outcome), ...(await askSplash(e, outcome, outcomeActions(e, outcome)))]);
    act([{ type: 'guard/interrupt', opId: guardOp.id }, ...follow], t('game.undo.guard', { name: guardOp.name }));
  }

  /** Why a ploy cannot be played now (the button is greyed out). */
  function ployBlocked(used, cp, cost) {
    if (used) return h('p', { class: 'blocked-why' }, t('game.help.usedThisTp'));
    if (cp < cost) return h('p', { class: 'blocked-why' }, t('game.help.notEnoughCp', { n: cp }));
    return null;
  }

  /** A blocked action: its name with its rule, and each reason with the rule behind it. */
  function blockedItem(g, op, o, pack) {
    const aRef = actionRef(pack, o.id);
    return h(
      'li',
      { class: 'blocked-item' },
      h('span', { class: 'blocked-item__name' }, h('strong', {}, actionName(g, op, o.id)), aRef ? infoButton(aRef, { contextPack: pack }) : null),
      h('ul', { class: 'blocked-item__reasons' }, o.reasons.map((c) => {
        const ref = reasonRef(c, aRef);
        return h('li', {}, h('span', {}, reasonLabel(c)), ref && ref !== aRef ? infoButton(ref, { contextPack: pack }) : null);
      })),
    );
  }

  function actionButton(g, op, o, pack, counteract) {
    const name = actionName(g, op, o.id);
    const short = pack === 'unique' ? null : i18n.text(pack, 'actions', o.id, 'short');
    return h(
      'div',
      { class: 'action-row' },
      h(
        'button',
        { type: 'button', class: 'btn action-btn', onClick: () => performAction(g, op, o, pack, counteract) },
        h('span', { class: 'action-btn__name' }, name),
        h('span', { class: 'badge badge--brass' }, counteract ? t('game.prompt.free') : t('badge.ap', { n: o.reducedAp != null ? `${o.reducedAp}–${o.ap}` : o.ap })),
        short && short !== 'short' ? h('span', { class: 'action-btn__short muted small' }, short) : null,
        o.confirm.length ? h('span', { class: 'action-btn__confirm small' }, icon('alert'), t('game.prompt.needsConfirm')) : null,
      ),
      pack === 'unique'
        ? button(t('rules.ruleSheet'), () => { const d = uniqueActions(g, op).find((a) => a.id === o.id)?._def; openSheet({ title: d?.name || o.id, content: h('div', { class: 'prose', html: renderMarkdown(d?.text || '') }) }); }, { small: true })
        : ruleButton(`${pack}/actions:${o.id}`, { contextPack: pack }),
    );
  }

  async function performAction(g, op, o, pack, counteract) {
    // 1. unanswered conditions → ask (never assumed)
    if (o.confirm.length) {
      const ok = await askConditions(o.confirm, actionRef(pack, o.id), pack);
      if (!ok) return;
    }
    // 2. AP cost choice for reducible actions (e.g. Breach with a breach marker)
    let ap;
    if (!counteract && o.reducedAp != null) {
      ap = await askAp(o, actionRef(pack, o.id), pack);
      if (ap == null) return;
    }
    let reduced = false;
    if (counteract && o.needsReduction) {
      reduced = await askReduction(o, actionRef(pack, o.id), pack);
      if (!reduced) return;
    }
    const type = counteract ? 'counteract/action' : 'activation/action';
    const base = { type, actionId: o.id, situation: { ...ui.situation }, extraActions: extraActionsOf(g, op), ...(ap != null ? { ap } : {}), ...(reduced ? { reduced } : {}) };
    const name = actionName(g, op, o.id);
    // 3. shooting / fighting → combat assistant, then apply its outcome in the same undo step
    if (SHOOT_LIKE.has(o.id) || FIGHT_LIKE.has(o.id)) {
      const outcome = await runCombat(g, op, FIGHT_LIKE.has(o.id) ? 'fight' : 'shoot');
      if (outcome === undefined) return; // cancelled
      const follow = await settle(g, outcome, [...outcomeActions(g.engine, outcome), ...(await askSplash(g.engine, outcome, outcomeActions(g.engine, outcome)))]);
      act([base, ...follow], t('game.undo.action', { name }));
      return;
    }
    act(base, t('game.undo.action', { name }));
  }

  /**
   * Ask the player about table facts the engine cannot know. Each code is a condition, or 'not:<condition>' when the
   * condition must be false. The plain question is always asked; answers go into ui.situation (valid until the next
   * action) and the promise resolves true only if every answer allows the action.
   */
  function askConditions(codes, aRef = null, pack = 'core') {
    const items = codes.map((c) => (c.startsWith('not:') ? { cond: c.slice(4), need: false } : { cond: c, need: true }));
    return new Promise((resolve) => {
      const answers = {};
      for (const it of items) if (ui.situation[it.cond] !== undefined) answers[it.cond] = ui.situation[it.cond];
      let settled = false;
      const s = openSheet({
        title: t('game.prompt.confirmTitle'),
        onClose: () => !settled && resolve(false),
        content: (body) => {
          const draw2 = () =>
            fill(body,
              h('p', { class: 'muted small' }, t('game.prompt.confirmHint'), aRef ? [' ', ruleButton(aRef, { contextPack: pack })] : null),
              items.map(({ cond }) => h('div', { class: 'situation' }, h('span', {}, condLabel(cond), conditionRef(cond) ? [' ', infoButton(conditionRef(cond))] : null), h('span', { class: 'btn-row' }, button(t('common.yes'), () => { answers[cond] = true; draw2(); }, { small: true, primary: answers[cond] === true }), button(t('common.no'), () => { answers[cond] = false; draw2(); }, { small: true, primary: answers[cond] === false })))),
              h(
                'div',
                { class: 'btn-row btn-row--end' },
                button(t('common.confirm'), () => {
                  if (items.some((it) => answers[it.cond] === undefined)) return toast(t('game.prompt.answerAll'), { tone: 'warn' });
                  settled = true;
                  s.close?.();
                  Object.assign(ui.situation, answers);
                  if (items.every((it) => answers[it.cond] === it.need)) resolve(true);
                  else {
                    toast(t('game.prompt.notAllowed'), { tone: 'warn' });
                    resolve(false);
                    draw(); // the action list now reflects the answers (blocked with its reason)
                  }
                }, { primary: true }),
              ),
            );
          draw2();
        },
      });
    });
  }

  /** Counteract with an action that only fits when its cost is reduced: the player confirms a reducer applies. */
  function askReduction(o, aRef = null, pack = 'core') {
    return new Promise((resolve) => {
      let settled = false;
      const done = (v) => { settled = true; s.close?.(); resolve(v); };
      const s = openSheet({
        title: t('game.prompt.counteractReduce'),
        onClose: () => !settled && resolve(false),
        content: (body) =>
          add(body,
            h('p', {}, t('game.prompt.counteractReduceHint'), aRef ? [' ', ruleButton(aRef, { contextPack: pack })] : null),
            h('ul', { class: 'muted small' }, (o.needsReduction || []).map((r) => h('li', {}, t(`game.reduce.${r.replace(/[:]/g, '-')}`)))),
            h('div', { class: 'btn-row' }, button(t('common.yes'), () => done(true), { primary: true }), button(t('common.no'), () => done(false))),
          ),
      });
    });
  }

  function askAp(o, aRef = null, pack = 'core') {
    return new Promise((resolve) => {
      let settled = false;
      const s = openSheet({
        title: t('game.prompt.apChoice'),
        onClose: () => !settled && resolve(null),
        content: (body) =>
          add(body, 
            h('p', {}, t('game.prompt.apChoiceHint'), aRef ? [' ', ruleButton(aRef, { contextPack: pack })] : null),
            h('ul', { class: 'muted small' }, (o.reducedBy || []).map((r) => h('li', {}, t(`game.reduce.${r.replace(/[:]/g, '-')}`)))),
            h('div', { class: 'btn-row' }, button(t('badge.ap', { n: o.reducedAp }), () => { settled = true; s.close?.(); resolve(o.reducedAp); }, { primary: true }), button(t('badge.ap', { n: o.ap }), () => { settled = true; s.close?.(); resolve(o.ap); })),
          ),
      });
    });
  }

  /** Returns the outcome (null = resolved manually without combat), or undefined when cancelled. */
  async function runCombat(g, op, kind) {
    const e = g.engine;
    const enemies = opsOf(e, other(op.player));
    const target = await pickTarget(e, enemies, kind);
    if (!target) return undefined;
    const api = await combatApi();
    if (!api) {
      toast(t('game.prompt.combatMissing'), { tone: 'warn' });
      return null; // the player applies damage on the operative cards
    }
    const args = { ctx, cp: { A: e.players.A.cp, B: e.players.B.cp }, players: { A: playerName(e, 'A'), B: playerName(e, 'B') }, initiative: e.initiative, lite: !!e.rules.lite };
    const outcome =
      kind === 'fight'
        ? await api.openFightAssistant({ ...args, attacker: op, defender: target, injured: { attacker: isInjured(op), defender: isInjured(target) } })
        : await api.openShootAssistant({ ...args, attacker: op, target, injured: { attacker: isInjured(op), target: isInjured(target) }, others: Object.values(e.operatives).filter((o) => !o.incapacitated) }); // Blast/Torrent secondary targets: the players tick who is in range
    return outcome === null ? undefined : outcome;
  }

  function pickTarget(e, enemies, kind) {
    return new Promise((resolve) => {
      let settled = false;
      const s = openSheet({
        title: t(kind === 'fight' ? 'game.prompt.pickFightTarget' : 'game.prompt.pickShootTarget'),
        onClose: () => !settled && resolve(null),
        content: (body) => add(body,
          helpTips(combatStepHelp(kind === 'fight' ? 'select-enemy-operative' : 'select-valid-target')),
          h('p', { class: 'muted small' }, ruleButton(kind === 'fight' ? 'core/concepts:control-range' : 'core/concepts:valid-target')),
          h('div', { class: 'ops-grid' }, enemies.map((o) => opCard(e, o, { onClick: () => { settled = true; s.close?.(); resolve(o); } })))),
      });
    });
  }

  /** Map a combat outcome to engine actions (damage, stun, Command Re-roll CP). */
  /** Map a combat outcome to engine actions. Damage already includes Hot; the engine clamps wounds at 0. */
  function outcomeActions(e, outcome) {
    if (!outcome) return [];
    const out = [];
    for (const [player, n] of Object.entries(outcome.commandRerolls || {})) for (let i = 0; i < n; i++) out.push({ type: 'ploy/firefight', player, ployId: 'command-re-roll', cp: 1 });
    const down = new Set();
    for (const [opId, n] of Object.entries(outcome.damage || {})) {
      if (!(n > 0) || !e.operatives[opId] || e.operatives[opId].incapacitated) continue;
      out.push({ type: 'operative/damage', opId, amount: n, source: outcome.kind });
      if (e.operatives[opId].wounds - n <= 0) down.add(opId);
    }
    // core/weaponRules:stun — an incapacitated operative gets no APL change
    for (const opId of outcome.stunned || []) if (!down.has(opId)) out.push({ type: 'operative/apl-mod', opId, value: -1, expires: 'end-of-next-activation', source: 'stun' });
    return out;
  }

  /**
   * Operatives the damage would bring to 0 wounds: the players decide what happens before removal (incap.js).
   * An operative that a rule keeps in play is stunned after all (core/weaponRules:stun).
   */
  async function settle(g, outcome, actions) {
    const r = await resolveIncapacitated(g, actions);
    for (const opId of outcome?.stunned || []) {
      if (r.survived.has(opId) && !r.actions.some((a) => a.type === 'operative/apl-mod' && a.opId === opId)) r.actions.push({ type: 'operative/apl-mod', opId, value: -1, expires: 'end-of-next-activation', source: 'stun' });
    }
    return r.actions;
  }

  /**
   * core/weaponRules:devastating with a distance: the players decide which other operatives are visible to and within
   * the distance of the operative the damage came from. Returns extra damage actions (possibly none).
   */
  async function askSplash(e, outcome, follow) {
    // several sequences (Blast/Torrent) can each produce splash damage
    const entries = (outcome?.devastatingSplashes ?? [outcome?.devastatingSplash].flat()).filter(Boolean);
    const out = [];
    const taken = {};
    for (const a of follow) if (a.type === 'operative/damage') taken[a.opId] = (taken[a.opId] || 0) + a.amount;
    for (const sp of entries) {
      const from = e.operatives[sp.from];
      const candidates = Object.values(e.operatives).filter((o) => o.id !== sp.from && !o.incapacitated && o.wounds - (taken[o.id] || 0) > 0);
      if (!candidates.length) continue;
      const picked = await new Promise((resolve) => {
        const sel = new Set();
        let settled = false;
        const s = openSheet({
          title: t('game.prompt.splashTitle'),
          onClose: () => !settled && resolve([]),
          content: (body) => {
            const draw2 = () =>
              fill(body,
                h('p', {}, t('game.prompt.splashHint', { n: sp.damage, distance: i18n.distance(sp.distance), name: from?.name || '' })),
                ruleButton('core/weaponRules:devastating'),
                checkList({ items: candidates.map((o) => ({ value: o.id, label: o.name, hint: playerName(e, o.player) })), selected: sel, onToggle: (v) => { sel.has(v) ? sel.delete(v) : sel.add(v); draw2(); } }),
                h('div', { class: 'btn-row btn-row--end' }, button(sel.size ? t('game.prompt.splashApply', { n: sel.size }) : t('game.prompt.splashNone'), () => { settled = true; s.close?.(); resolve([...sel]); }, { primary: true })),
              );
            draw2();
          },
        });
      });
      for (const opId of picked) {
        out.push({ type: 'operative/damage', opId, amount: sp.damage, source: 'devastating' });
        taken[opId] = (taken[opId] || 0) + sp.damage;
      }
    }
    return out;
  }


  // --- tools ------------------------------------------------------------------------------------
  function toolsRow(g) {
    const e = g.engine;
    return h(
      'div',
      { class: 'btn-row game-tools' },
      e.phase === 'firefight' ? button(t('game.tools.ploys'), () => ploySheet(g), { small: true, iconName: 'book' }) : null,
      button(t('game.tools.score'), () => liveSheet(t('game.tools.score'), (e2) => [scoreboard(e2), h('h3', { class: 'section-title' }, t('game.tools.adjustVp')), scoringPanel(e2)]), { small: true, iconName: 'skull' }),
      button(t('game.tools.cp'), () => cpSheet(g), { small: true }),
      g.rosters ? button(t('game.tools.teams'), () => teamSheet(g), { small: true, iconName: 'book' }) : null,
      e.phase !== 'ended' ? button(t(g.view === 'compact' ? 'game.view.toGuided' : 'game.view.toCompact'), () => switchView(g), { small: true }) : null,
      button(t('game.tools.log'), () => liveSheet(t('game.tools.log'), (e2) => logView(e2)), { small: true, iconName: 'data' }),
      button(t('game.help.glossary'), () => openGlossarySheet(), { small: true, iconName: 'search' }),
      newcomerToggle(),
    );
  }

  /** Sheet whose content follows the store (VP steppers, log), so every tap shows its effect at once. */
  function liveSheet(title, render) {
    let unsub = null;
    return openSheet({
      title,
      onClose: () => unsub?.(),
      content: (body) => {
        const draw2 = () => { const gg = gameState(); if (gg) fill(body, render(gg.engine)); };
        draw2();
        unsub = ctx.store.subscribe(draw2);
      },
    });
  }

  /** Switch between the guided and the compact view. Only between activations, so no half-tracked activation remains. */
  function switchView(g) {
    const ff = g.engine.firefight;
    if (ff?.active || ff?.counteract) return toast(t('game.view.finishFirst'), { tone: 'warn' });
    const view = g.view === 'compact' ? 'guided' : 'compact';
    setMeta({ view }, t('game.undo.view'));
    toast(t(`game.view.now.${view}`));
  }

  /** Kill team reference: faction rules, chosen equipment and all ploys of both teams (from the on-device roster). */
  function teamSheet(g) {
    const e = g.engine;
    const entry = (x, extra) => h('details', { class: 'ability' }, h('summary', {}, x.name, extra || ''), h('div', { class: 'prose', html: renderMarkdown(x.text || '') }));
    const group = (title, list, extra) => (list?.length ? [h('h4', { class: 'team-ref__head' }, title), list.map((x) => entry(x, extra?.(x)))] : null);
    openSheet({
      title: t('game.tools.teams'),
      content: (body) =>
        add(body, ['A', 'B'].map((p) => {
          const r = g.rosters?.[p];
          if (!r) return null;
          const chosen = e.players[p].equipment || [];
          const teamEq = (r.equipment || []).filter((x) => !chosen.length || chosen.includes(`team:${x.id}`));
          const coreEq = chosen.filter((id) => !id.startsWith('team:'));
          const cp = (x) => ` · ${t('badge.cp', { n: x.cp ?? 1 })}`;
          return h(
            'div',
            { class: ['team-ref', p === 'A' ? 'player-a' : 'player-b'] },
            h('h3', { class: 'section-title' }, playerTag(e, p), ' · ', r.name),
            group(t('game.tools.factionRules'), r.factionRules),
            optionsOf(g, p).length ? [group(t('game.teamOpt.chosen'), chosenOptions(g, p)), h('div', { class: 'btn-row' }, button(t('game.teamOpt.choose'), () => openOptions(g, p), { small: true }))] : null,
            e.rules.options?.ploys === false ? null : group(t('game.tools.strategyPloys'), r.ploys?.strategy, cp),
            e.rules.options?.ploys === false ? null : group(t('game.tools.firefightPloys'), r.ploys?.firefight, cp),
            group(t('game.tools.equipment'), teamEq),
            coreEq.length ? h('p', { class: 'team-ref__core-eq' }, coreEq.map((id) => h('span', { class: 'badges badges--compact' }, i18n.text('core', 'equipment', id, 'name'), ' ', ruleButton(`core/equipment:${id}`)))) : null,
            group(t('game.tools.teamRules'), r.teamRules),
            !(r.factionRules?.length || r.ploys?.strategy?.length || r.ploys?.firefight?.length || teamEq.length || coreEq.length || r.teamRules?.length) ? h('p', { class: 'muted' }, t('game.tools.teamEmpty')) : null,
          );
        })),
    });
  }

  function ploySheet(g) {
    const s = openSheet({
      title: t('game.tools.ploys'),
      content: (body) => {
        const draw2 = () => {
          const gg = gameState();
          const e = gg.engine;
          fill(body, 
            whyLine('core/ploys:ploy-rules', { text: t('game.help.rulesFor') }),
            ...['A', 'B'].map((p) => {
              const used = e.players[p].firefightPloysUsed;
              const ploys = e.rules.options?.ploys === false ? [] : gg.rosters?.[p]?.ploys?.firefight || [];
              return h(
                'div',
                { class: ['ploy-group', p === 'A' ? 'player-a' : 'player-b'] },
                h('h3', { class: 'section-title' }, playerTag(e, p), ` · ${t('game.play.cp', { n: e.players[p].cp })}`),
                h('div', { class: 'ploy' }, h('span', {}, h('strong', {}, i18n.text('core', 'ploys', 'command-re-roll', 'name')), ` · ${t('badge.cp', { n: 1 })}`), ruleButton('core/ploys:command-re-roll'), button(t('game.prompt.use'), () => { act({ type: 'ploy/firefight', player: p, ployId: 'command-re-roll', cp: 1 }, t('game.undo.ploy')); draw2(); }, { small: true, disabled: e.players[p].cp < 1 }), ployBlocked(false, e.players[p].cp, 1)),
                ploys.map((pl) =>
                  h(
                    'div',
                    { class: ['ploy', { 'is-used': used.includes(pl.id) }] },
                    h('details', {}, h('summary', {}, h('strong', {}, pl.name), ` · ${t('badge.cp', { n: pl.cp ?? 1 })}`), h('div', { class: 'prose', html: renderMarkdown(pl.text || '') })),
                    button(used.includes(pl.id) ? t('game.prompt.used') : t('game.prompt.use'), () => { act({ type: 'ploy/firefight', player: p, ployId: pl.id, cp: pl.cp ?? 1 }, t('game.undo.ploy')); draw2(); }, { small: true, disabled: used.includes(pl.id) || e.players[p].cp < (pl.cp ?? 1) }),
                    ployBlocked(used.includes(pl.id), e.players[p].cp, pl.cp ?? 1),
                  ),
                ),
              );
            }),
          );
        };
        draw2();
      },
    });
    return s;
  }

  function cpSheet() {
    openSheet({
      title: t('game.tools.cp'),
      content: (body) => {
        const draw2 = () => {
          const e = gameState().engine;
          fill(body, 
            h('p', { class: 'muted small' }, t('game.tools.cpHint'), ' ', infoButton('core/glossary:command-points')),
            ...['A', 'B'].map((p) => h('div', { class: 'score-row' }, playerTag(e, p), h('span', { class: 'stepper' }, button('−', () => { act({ type: 'cp/adjust', player: p, amount: -1, reason: 'manual' }, t('game.undo.cp')); draw2(); }, { small: true }), h('span', { class: 'stepper__value' }, String(e.players[p].cp)), button('+', () => { act({ type: 'cp/adjust', player: p, amount: 1, reason: 'manual' }, t('game.undo.cp')); draw2(); }, { small: true })))),
          );
        };
        draw2();
      },
    });
  }

  // The required TP1 primary op is logged as a gambit; show it as the secret choice it is.
  const logKey = (x) => (x.type === 'gambit' && x.gambitId === 'primary-op' ? 'primary-op' : x.type === 'gambit' && x.gambitId === 'tac-op' ? 'tac-op-gambit' : x.type);

  function logView(e) {
    const items = [...e.log].reverse().slice(0, 200);
    return h('ol', { class: 'game-log', reversed: true }, items.map((x) => h('li', {}, h('span', { class: 'muted small' }, x.tp ? t('game.score.tpShort', { n: x.tp }) : t('game.phase.setup'), ' '), i18n.has(`game.log.${logKey(x)}`) ? t(`game.log.${logKey(x)}`, { ...x, name: x.opId ? e.operatives[x.opId]?.name : '', who: x.player ? playerName(e, x.player) : '' }) : x.type)));
  }

  draw();
  ctx.onCleanup(ctx.store.subscribe(draw));
}
