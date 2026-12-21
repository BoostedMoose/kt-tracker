// New-game wizard: click-through of the mission pack's setup sequence (engine rules.sequence).
// Each step's text comes from the pack (i18n); the engine validates every step (setup/next).
import { h, icon, fill, add, clear } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { renderMarkdown } from '../../core/markdown.js';
import { getData } from '../../core/data-service.js';
import { navigate, href } from '../router.js';
import { ruleButton, linkTerms } from '../rule-view.js';
import { confirmDialog } from '../components/dialog.js';
import { toast } from '../components/toast.js';
import { setupStep, deploymentPlan, other } from '../../engine/game.js';
import { killzoneTags, GAME_OPTIONS } from '../../engine/game-rules.js';
import { ensureGameSlice, gameState, newGame, act, playerName, MISSIONS, VIEWS } from './store.js';
import { deriveLimits, checkSelection } from '../../core/composition.js';
import { OPTIONS_BY_SOURCE } from '../../engine/game-rules.js';
import { stepPanel, button, diceInput, secretGate, checkList, radioList, playerTag, infoButton } from './parts.js';
import { setupHelp, missionRef, optionRef } from './help.js';
import { teamOptions } from '../../core/roster.js';
import { optionList } from './remind.js';
import { setMeta } from './store.js';

const PLAYERS = ['A', 'B'];
const seqOf = (mission) => (mission === 'core' ? { pack: 'core', id: 'game-sequence' } : { pack: mission, id: 'ao-game-sequence' });
const coll = (pack, c) => getData()?.catalog.list(pack, c) || [];
const name = (pack, c, id) => i18n.text(pack, c, id, 'name');

async function rosterApi() {
  try {
    return await import('../../core/roster.js');
  } catch {
    return null;
  }
}

/** Operatives for the engine from a ktpack team + counts { opId: n }. */
function buildOperatives(player, team, counts) {
  const out = [];
  for (const o of team.operatives || []) {
    const n = counts[o.id] || 0;
    for (let k = 1; k <= n; k++) {
      out.push({
        id: `${player}-${o.id}-${k}`,
        teamOpId: o.id,
        name: n > 1 ? `${o.name} ${k}` : o.name,
        stats: { apl: o.apl, move: o.move, save: o.save, wounds: o.wounds },
        weapons: o.weapons || [],
        keywords: o.keywords || [],
        killOpIgnore: !!o.killOpIgnore,
      });
    }
  }
  return out;
}

export function renderWizard({ el, ctx }) {
  ensureGameSlice();
  const local = { key: null, teams: null, picks: {}, done: {}, rolls: null, kz: null, map: 1, crit: null, counts: { A: {}, B: {} }, opts: { A: {}, B: {} }, eq: { A: new Set(), B: new Set() }, tac: {} };
  const resetForStep = (key) => {
    if (local.key === key) return;
    Object.assign(local, { key, done: {}, rolls: null, counts: { A: {}, B: {} }, opts: { A: {}, B: {} }, eq: { A: new Set(), B: new Set() }, tac: {} });
  };

  const draw = () => {
    const g = gameState();
    ctx.shell.setHeader({ title: t('game.wizard.title'), back: '/' });
    if (!g) return fill(el, startForm());
    if (g.status !== 'setup') return fill(el, runningNotice(g));
    const e = g.engine;
    const st = setupStep(e);
    if (!st) return fill(el, readyView(g));
    resetForStep(`${g.id}:${e.setup.index}`);
    fill(el, stepView(g, st));
  };

  // --- before the engine exists ---------------------------------------------------------------
  function startForm() {
    let mission = MISSIONS[0];
    let view = VIEWS[0];
    const names = { A: '', B: '' };
    // Components of the mission pack that can be left out for a simpler game (all on = the full pack).
    const on = new Set(GAME_OPTIONS);
    const optBox = h('div', { class: 'stack game-options' });
    const drawOpts = () => {
      // the parts this kind of game can switch: full list for the mission pack, fewer for core and Lite
      const offered = OPTIONS_BY_SOURCE[mission === 'core' || mission === 'lite' ? mission : 'mission'];
      fill(optBox,
        h('h3', { class: 'section-title' }, t('game.options.title')),
        h('p', { class: 'muted small' }, t(mission === 'lite' ? 'game.options.hintLite' : 'game.options.hint')),
        checkList({ items: offered.map((k) => ({ value: k, label: t(`game.options.${k}`), hint: t(`game.options.${k}Hint`), extra: infoButton(optionRef(k, { mission })) })), selected: on, onToggle: (k) => { on.has(k) ? on.delete(k) : on.add(k); drawOpts(); } }),
        h('div', { class: 'btn-row' }, button(t('game.options.all'), () => { GAME_OPTIONS.forEach((k) => on.add(k)); drawOpts(); }, { small: true, primary: offered.every((k) => on.has(k)) }), button(t('game.options.minimal'), () => { on.clear(); drawOpts(); }, { small: true, primary: !offered.some((k) => on.has(k)) })),
      );
    };
    drawOpts();
    return h(
      'div',
      { class: 'stack' },
      stepPanel({
        title: t('game.wizard.mission'),
        body: [
          radioList({
            name: 'mission',
            value: mission,
            // Lite starts without the teams' own ploys (they can be ticked); every other game starts with them
            onChange: (v) => { mission = v; if (v === 'lite') on.delete('ploys'); else on.add('ploys'); drawOpts(); },
            items: MISSIONS.map((m) => ({ value: m, label: t(`game.mission.${m}`), hint: t(`game.mission.${m}Hint`), extra: infoButton(missionRef(m)) })),
          }),
          optBox,
          h('h3', { class: 'section-title' }, t('game.view.title')),
          radioList({ name: 'view', value: view, onChange: (v) => (view = v), items: VIEWS.map((v) => ({ value: v, label: t(`game.view.${v}`), hint: t(`game.view.${v}Hint`) })) }),
        ],
      }),
      stepPanel({
        title: t('game.wizard.players'),
        body: PLAYERS.map((p) =>
          h('label', { class: ['field', p === 'A' ? 'player-a' : 'player-b'] }, h('span', { class: 'field__label' }, t('game.player', { p })), h('input', { class: 'input', type: 'text', maxlength: 40, placeholder: t('game.player', { p }), onInput: (ev) => (names[p] = ev.target.value.trim()) })),
        ),
        actions: [button(t('game.wizard.start'), () => ctx.store.dispatch(newGame({ mission, view, players: { A: { name: names.A }, B: { name: names.B } }, options: Object.fromEntries(GAME_OPTIONS.map((k) => [k, on.has(k)])) })), { primary: true, iconName: 'play' })],
      }),
    );
  }

  function runningNotice(g) {
    return h(
      'div',
      { class: 'stack' },
      h('div', { class: 'callout callout--info' }, h('p', { class: 'callout__title' }, t(g.status === 'finished' ? 'game.wizard.finishedGame' : 'game.wizard.runningGame'))),
      h(
        'div',
        { class: 'btn-row' },
        h('a', { class: 'btn btn--primary', href: href('/game') }, icon('resume'), t('game.wizard.toGame')),
        button(t('game.wizard.discardAndNew'), async () => {
          if (await confirmDialog({ message: t('game.wizard.discardConfirm'), danger: true })) ctx.store.dispatch({ type: 'game/abandon', meta: { label: t('game.undo.abandon') } });
        }, { danger: true }),
      ),
    );
  }

  function readyView(g) {
    return stepPanel({
      title: t('game.wizard.readyTitle'),
      body: [h('p', {}, t('game.wizard.readyText'))],
      actions: [button(t('game.wizard.begin'), () => act({ type: 'game/begin' }, t('game.undo.begin')) && navigate('/game'), { primary: true, iconName: 'play' })],
    });
  }

  // --- one setup step ---------------------------------------------------------------------------
  function stepView(g, st) {
    const e = g.engine;
    const seq = seqOf(g.mission);
    const total = e.rules.sequence.length;
    const stepName = i18n.text(seq.pack, 'procedures', seq.id, `steps.${st.id}.name`);
    const stepText = i18n.text(seq.pack, 'procedures', seq.id, `steps.${st.id}.text`);
    const { body, next, nextLabel } = stepBody(g, st);
    return h(
      'div',
      { class: 'stack' },
      h('div', { class: 'wizard-progress', role: 'progressbar', 'aria-valuemin': 1, 'aria-valuemax': total, 'aria-valuenow': e.setup.index + 1 }, h('span', { style: { width: `${((e.setup.index + 1) / total) * 100}%` } })),
      stepPanel({
        kicker: t('game.wizard.stepOf', { n: e.setup.index + 1, total }),
        title: stepName,
        ruleRef: e.rules.lite ? 'core/procedures:lite-rules' : `${seq.pack}/procedures:${seq.id}`,
        rulePack: seq.pack,
        help: setupHelp(st.id, { mission: g.mission }),
        body: [stepText && stepText !== `steps.${st.id}.text` && !(e.rules.lite && st.rollOff) ? linkTerms(h('div', { class: 'prose', html: renderMarkdown(stepText) })) : null, ...[body].flat()],
        actions: next === false ? [] : [button(nextLabel || t('common.next'), next || (() => act({ type: 'setup/next' }, stepName)), { primary: true })],
      }),
    );
  }

  /** Returns { body, next?: fn | false, nextLabel? } for the step. */
  function stepBody(g, st) {
    const e = g.engine;
    const label = (key) => t(key);
    if (st.id === 'select-kill-teams') return teamsStep(g);
    if (st.id === 'determine-killzone') return killzoneStep(g, st);
    if (st.id === 'determine-crit-op') return critOpStep(g);
    if (st.rollOff) return initiativeStep(g);
    if (st.choose === 'drop-zone') {
      const init = e.setupInitiative;
      return {
        body: [h('p', {}, playerTag(e, init), ' ', t('game.wizard.dropZoneChooses'))],
        next: () => act([{ type: 'setup/drop-zone', player: init, zone: 'first', otherZone: 'second' }, { type: 'setup/next' }], label('game.undo.dropZone')),
      };
    }
    if (st.id === 'select-operatives') return secretStep(g, 'operatives');
    if (st.maxOptions) return secretStep(g, 'equipment');
    if (st.id === 'select-tac-op') return secretStep(g, 'tacop');
    if (st.id === 'set-up-operatives') {
      const plan = deploymentPlan(e);
      return { body: [h('h3', { class: 'section-title' }, t('game.wizard.deployOrder')), h('ol', { class: 'deploy-plan' }, plan.map((x) => h('li', {}, playerTag(e, x.player), ' ', t('game.wizard.deployCount', { n: x.count }))))] };
    }
    // the game is persisted by the store, so the map screen can be opened and left without losing the setup step
    if (st.id === 'set-up-terrain') return { body: [h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: href('/map') }, t('game.wizard.mapGenerator')))] };
    return { body: [] };
  }

  function teamsStep(g) {
    const e = g.engine;
    if (local.teams === null) {
      local.teams = 'loading';
      rosterApi().then(async (api) => {
        const all = api ? await api.listTeams().catch(() => []) : [];
        // Only complete teams can be played; incomplete ones are fixed in the roster editor first.
        local.teams = all.filter((tm) => !tm.errorCount);
        local.incomplete = all.length - local.teams.length;
        local.api = api;
        draw();
      });
    }
    if (local.teams === 'loading') return { body: [h('p', { class: 'muted' }, t('common.loading'))], next: false };
    if (!local.teams.length) {
      return {
        body: [h('div', { class: 'callout callout--warn' }, h('p', {}, t('game.wizard.noTeams')), local.incomplete ? h('p', { class: 'small' }, t('game.wizard.incompleteTeams', { n: local.incomplete })) : null, h('a', { class: 'btn', href: href('/teams') }, icon('teams'), t('game.wizard.toTeams')))],
        next: false,
      };
    }
    const body = PLAYERS.map((p) =>
      h(
        'div',
        { class: ['team-pick', p === 'A' ? 'player-a' : 'player-b'] },
        h('h3', { class: 'section-title' }, playerTag(e, p)),
        radioList({
          name: `team-${p}`,
          value: local.picks[p],
          onChange: (v) => (local.picks[p] = v),
          items: local.teams.map((tm) => ({ value: tm.id, label: tm.name, hint: [tm.faction, t('game.wizard.opCount', { n: tm.operativeCount })].filter(Boolean).join(' · ') })),
        }),
      ),
    );
    const next = async () => {
      if (!local.picks.A || !local.picks.B) return toast(t('game.err.pickTeams'), { tone: 'warn' });
      const [ta, tb] = await Promise.all([local.api.getTeam(local.picks.A), local.api.getTeam(local.picks.B)]);
      act(
        [{ type: 'setup/team', player: 'A', team: ta }, { type: 'setup/team', player: 'B', team: tb }, { type: 'setup/next' }],
        t('game.undo.teams'),
        { rosters: { A: ta, B: tb } },
      );
    };
    if (local.incomplete) body.unshift(h('p', { class: 'muted small' }, t('game.wizard.incompleteTeams', { n: local.incomplete })));
    return { body, next };
  }

  function killzoneStep(g, st) {
    const pack = g.mission;
    const zones = coll(pack, 'killzones');
    local.kz ||= zones[0]?.id;
    const maps = st.mapsPerKillzone || 6;
    const body = [
      radioList({
        name: 'killzone',
        value: local.kz,
        onChange: (v) => { local.kz = v; draw(); },
        items: zones.map((z) => ({ value: z.id, label: name(pack, 'killzones', z.id), hint: z.legacy || z.status === 'legacy' ? t('game.wizard.legacy') : null, extra: ruleButton(`${pack}/killzones:${z.id}`, { contextPack: pack }) })),
      }),
      h(
        'label',
        { class: 'field' },
        h('span', { class: 'field__label' }, t('game.wizard.map')),
        h('select', { class: 'input', onChange: (ev) => (local.map = Number(ev.target.value)) }, Array.from({ length: maps }, (_, i) => h('option', { value: i + 1, selected: local.map === i + 1 }, String(i + 1)))),
      ),
      button(t('game.wizard.random'), () => {
        local.kz = zones[Math.floor(Math.random() * zones.length)]?.id;
        local.map = 1 + Math.floor(Math.random() * maps);
        draw();
      }, { small: true, iconName: 'dice' }),
    ];
    const next = () => act([{ type: 'setup/killzone', killzoneId: local.kz, map: local.map, tags: killzoneTags({ killzones: zones }, local.kz).slice(1) }, { type: 'setup/next' }], t('game.undo.killzone'));
    return { body, next };
  }

  function critOpStep(g) {
    const pack = g.mission;
    const ops = coll(pack, 'critOps');
    const body = [
      radioList({
        name: 'critop',
        value: local.crit,
        onChange: (v) => (local.crit = v),
        items: ops.map((o, i) => ({ value: o.id, label: `${o.number ?? i + 1}. ${name(pack, 'critOps', o.id)}`, extra: ruleButton(`${pack}/critOps:${o.id}`, { contextPack: pack }) })),
      }),
      button(t('game.wizard.random'), () => {
        local.crit = ops[Math.floor(Math.random() * ops.length)]?.id;
        draw();
        toast(t('game.wizard.randomPicked', { name: name(pack, 'critOps', local.crit) }));
      }, { small: true, iconName: 'dice' }),
    ];
    const next = () => (local.crit ? act([{ type: 'setup/crit-op', critOpId: local.crit }, { type: 'setup/next' }], t('game.undo.critOp')) : toast(t('game.err.pickCritOp'), { tone: 'warn' }));
    return { body, next };
  }

  function initiativeStep(g) {
    const e = g.engine;
    if (g.view === 'compact') {
      // compact view: the roll-off is rolled at the table (ties are re-rolled); only its winner is recorded
      const w = local.rollWinner;
      const set = (to) => { local.rollWinner = null; act([{ type: 'setup/initiative', player: to }, { type: 'setup/next' }], t('game.undo.initiative')); };
      return {
        next: false,
        body: [
          h('p', {}, t(e.rules.lite ? 'game.wizard.liteInitiative' : 'game.compact.setupRollOff')),
          h('h3', { class: 'section-title' }, t('game.compact.whoWon')),
          h('div', { class: 'btn-row pick-row' }, PLAYERS.map((x) => h('button', { type: 'button', class: ['btn', 'pick-btn', x === 'A' ? 'player-a' : 'player-b', { 'is-on': w === x }], 'aria-pressed': String(w === x), onClick: () => { local.rollWinner = x; draw(); } }, playerName(e, x)))),
          !w ? null : e.rules.lite
            ? button(t('game.wizard.hasInitiative', { name: playerName(e, w) }), () => set(w), { primary: true })
            : [h('p', { class: 'initiative-winner' }, playerTag(e, w), ' ', t('game.wizard.winnerDecides')), h('div', { class: 'btn-row' }, button(t('game.wizard.takeInitiative', { name: playerName(e, w) }), () => set(w), { primary: true }), button(t('game.wizard.giveInitiative', { name: playerName(e, other(w)) }), () => set(other(w))))],
        ],
      };
    }
    const r = local.rolls;
    const body = [
      e.rules.lite ? h('p', {}, t('game.wizard.liteInitiative')) : null,
      diceInput({ labels: PLAYERS.map((p) => playerName(e, p)), values: r || [], onChange: (v) => { local.rolls = v; draw(); } }),
    ];
    if (r && r[0] === r[1]) {
      body.push(h('div', { class: 'callout callout--warn' }, h('p', {}, t('game.wizard.tieReroll'), ' ', infoButton('core/concepts:roll-off'))), button(t('game.wizard.reroll'), () => { local.rolls = null; draw(); }, { small: true }));
    } else if (r && e.rules.lite) {
      // core/procedures:lite-rules — initiative is determined randomly: the higher roll has it, no choice
      const w = r[0] > r[1] ? 'A' : 'B';
      body.push(button(t('game.wizard.hasInitiative', { name: playerName(e, w) }), () => act([{ type: 'setup/initiative', player: w }, { type: 'setup/next' }], t('game.undo.initiative')), { primary: true }));
    } else if (r) {
      const w = r[0] > r[1] ? 'A' : 'B';
      body.push(
        h('p', { class: 'initiative-winner' }, playerTag(e, w), ' ', t('game.wizard.winnerDecides')),
        h(
          'div',
          { class: 'btn-row' },
          button(t('game.wizard.takeInitiative', { name: playerName(e, w) }), () => act([{ type: 'setup/initiative', player: w }, { type: 'setup/next' }], t('game.undo.initiative')), { primary: true }),
          button(t('game.wizard.giveInitiative', { name: playerName(e, other(w)) }), () => act([{ type: 'setup/initiative', player: other(w) }, { type: 'setup/next' }], t('game.undo.initiative'))),
        ),
      );
    }
    return { body, next: false };
  }

  // --- secret selections (pass the phone) ------------------------------------------------------
  function secretStep(g, kind) {
    const e = g.engine;
    const first = e.setupInitiative || 'A';
    const order = [first, other(first)];
    const pending = order.find((p) => !local.done[p]);
    const reveal = kind !== 'tacop'; // tac ops stay secret until their reveal condition
    if (pending) {
      return {
        body: [
          secretGate({
            engine: e,
            player: pending,
            content: (done) => secretContent(g, kind, pending, () => {
              if (commitSecret(g, kind, pending)) {
                local.done[pending] = true;
                done();
                draw();
              }
            }),
          }),
        ],
        next: false,
      };
    }
    if (!reveal) return { body: [h('p', { class: 'muted' }, icon('lock'), ' ', t('game.wizard.tacOpsHidden'))] };
    return { body: [h('h3', { class: 'section-title' }, t('game.wizard.revealed')), ...order.map((p) => revealSummary(g, kind, p))] };
  }

  function secretContent(g, kind, p, finish) {
    const roster = g.rosters?.[p] || { operatives: [], equipment: [] };
    const box = h('div', { class: 'stack' });
    // kill team selection rules (operative max, list sizes), read from the composition text; an editor max wins
    const derived = kind === 'operatives' ? deriveLimits(roster.composition, roster.operatives || []) : null;
    let limits = derived; // the player can switch the limits off if the text was read wrongly
    const redraw = () => {
      const bad = limits ? checkSelection(limits, local.counts[p]).length > 0 : false;
      fill(box, ...inner(), bad ? h('p', { class: 'callout callout--warn' }, t('game.wizard.limitsBad')) : null, h('div', { class: 'btn-row btn-row--end' }, button(t(bad ? 'game.wizard.limitsOverride' : 'game.secret.done'), finish, { primary: true, iconName: 'lock' })));
    };
    const inner = () => {
      if (kind === 'operatives') {
        const counts = local.counts[p];
        const maxOf = (o) => (limits ? limits.max[o.id] ?? null : null);
        const sum = (ids) => ids.reduce((a, id) => a + (counts[id] || 0), 0);
        // no more than the team rules allow: the operative's own max and every list it belongs to
        const full = (o) => (maxOf(o) != null && (counts[o.id] || 0) >= maxOf(o)) || (limits?.groups || []).some((g) => g.ops.includes(o.id) && sum(g.ops) >= g.n);
        const opName = (id) => roster.operatives.find((o) => o.id === id)?.name || id;
        const groupLine = (g) => {
          const have = g.ops.reduce((a, id) => a + (counts[id] || 0), 0);
          const names = g.ops.length > 3 ? t('game.wizard.limitList', { k: g.ops.length }) : g.ops.map(opName).join(', ');
          const ok = g.kind === 'exact' ? have === g.n : have <= g.n;
          return h('li', { class: ['limit', ok ? 'is-ok' : 'is-bad'] }, t(g.kind === 'exact' ? 'game.wizard.limitGroupExact' : 'game.wizard.limitGroupUpTo', { names, have, n: g.n }));
        };
        return [
          roster.composition ? h('details', { class: 'composition' }, h('summary', {}, t('game.wizard.composition')), h('div', { class: 'prose', html: renderMarkdown(roster.composition) })) : null,
          h(
            'ul',
            { class: 'op-picker' },
            (roster.operatives || []).map((o) =>
              h(
                'li',
                { class: 'op-picker__row' },
                h('span', { class: 'op-picker__name' }, o.name, h('span', { class: 'muted small' }, ` ${t('game.stats.line', { apl: o.apl, move: o.move, save: o.save, wounds: o.wounds })}`), maxOf(o) != null ? h('span', { class: ['badge', (counts[o.id] || 0) >= maxOf(o) ? 'badge--brass' : 'badge--neutral'] }, t('game.wizard.limitMax', { n: maxOf(o) })) : null),
                h(
                  'span',
                  { class: 'stepper' },
                  button('−', () => { counts[o.id] = Math.max(0, (counts[o.id] || 0) - 1); redraw(); }, { small: true }),
                  h('span', { class: 'stepper__value', 'aria-live': 'polite' }, String(counts[o.id] || 0)),
                  button('+', () => { counts[o.id] = (counts[o.id] || 0) + 1; redraw(); }, { small: true, disabled: full(o) }),
                ),
              ),
            ),
          ),
          h('p', { class: 'muted small' }, t('game.wizard.selected', { n: Object.values(counts).reduce((a, b) => a + b, 0) })),
          limits?.groups.length ? h('ul', { class: 'limits' }, limits.groups.map(groupLine)) : null,
          limits && roster.composition ? h('p', { class: 'muted small' }, t('game.wizard.limitsDerived')) : null,
          derived ? button(t(limits ? 'game.wizard.limitsOff' : 'game.wizard.limitsOn'), () => { limits = limits ? null : derived; redraw(); }, { small: true }) : null,
          // options the team selects with its operatives (e.g. tactics): chosen here, shown in the hand during the battle
          teamOptions(roster).length
            ? [h('h3', { class: 'section-title' }, t('game.teamOpt.sheetTitle')), h('p', { class: 'muted small' }, t('game.teamOpt.hintPick')), optionList(teamOptions(roster), local.opts[p], (id, v) => { local.opts[p][id] = v; redraw(); }, (ids) => ids.map(opName).join(', '))]
            : null,
        ];
      }
      if (kind === 'equipment') {
        const sel = local.eq[p];
        const step = setupStep(g.engine);
        const universal = coll('core', 'equipment').filter((x) => x.id !== 'equipment-rules');
        const items = [
          ...universal.map((x) => ({ value: x.id, label: name('core', 'equipment', x.id), extra: ruleButton(`core/equipment:${x.id}`) })),
          ...(roster.equipment || []).map((x) => ({ value: `team:${x.id}`, label: x.name, hint: t('game.wizard.teamEquipment') })),
        ];
        return [
          h('p', { class: 'muted small' }, t('game.wizard.equipmentMax', { n: step.maxOptions }), ' ', infoButton('core/equipment:equipment-rules')),
          checkList({ items, selected: sel, max: step.maxOptions, onToggle: (v) => { sel.has(v) ? sel.delete(v) : sel.add(v); redraw(); } }),
        ];
      }
      // tac op: from the team's archetypes (approved-ops tacOps.archetype)
      const pack = g.mission;
      const arch = g.engine.teams[p]?.archetypes || [];
      const ops = coll(pack, 'tacOps').filter((o) => !arch.length || arch.includes(o.archetype));
      return [
        !arch.length ? h('p', { class: 'muted small' }, t('game.wizard.noArchetypes')) : null,
        radioList({ name: `tac-${p}`, value: local.tac[p], onChange: (v) => (local.tac[p] = v), items: ops.map((o) => ({ value: o.id, label: name(pack, 'tacOps', o.id), hint: name(pack, 'archetypes', o.archetype), extra: ruleButton(`${pack}/tacOps:${o.id}`, { contextPack: pack }) })) }),
      ];
    };
    redraw();
    return box;
  }

  function commitSecret(g, kind, p) {
    if (kind === 'operatives') {
      const ops = buildOperatives(p, g.rosters?.[p] || {}, local.counts[p]);
      if (!ops.length) return toast(t('game.err.pickOperatives'), { tone: 'warn' }) && false;
      if (Object.values(local.opts[p]).some(Boolean)) setMeta({ memo: { [p]: { options: { ...local.opts[p] } } } }, t('game.undo.memo'));
      return act({ type: 'setup/operatives', player: p, operatives: ops }, t('game.undo.operatives'));
    }
    if (kind === 'equipment') return act({ type: 'setup/equipment', player: p, equipment: [...local.eq[p]] }, t('game.undo.equipment'));
    if (!local.tac[p]) return toast(t('game.err.pickTacOp'), { tone: 'warn' }) && false;
    return act({ type: 'setup/tac-op', player: p, tacOpId: local.tac[p] }, t('game.undo.tacOp'));
  }

  function revealSummary(g, kind, p) {
    const e = g.engine;
    let items = [];
    if (kind === 'operatives') items = Object.values(e.operatives).filter((o) => o.player === p).map((o) => o.name);
    if (kind === 'equipment') {
      const roster = g.rosters?.[p] || {};
      items = e.players[p].equipment.map((id) => (id.startsWith('team:') ? (roster.equipment || []).find((x) => `team:${x.id}` === id)?.name || id : name('core', 'equipment', id)));
    }
    return h('div', { class: ['reveal', p === 'A' ? 'player-a' : 'player-b'] }, h('h4', {}, playerTag(e, p)), items.length ? h('ul', {}, items.map((x) => h('li', {}, x))) : h('p', { class: 'muted' }, t('game.wizard.none')));
  }

  draw();
  ctx.onCleanup(ctx.store.subscribe(draw));
}
