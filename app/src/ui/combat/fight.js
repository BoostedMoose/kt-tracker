// Fight assistant: one Fight action (core/procedures:fight), step by step.
// Both pick melee weapons (+ assists) → both roll (side by side) → re-rolls → retain → alternate strike/block
// (state.turn) → Hot → result. All rules decisions come from the engine (createFight/applyFight/fightOptions).

import { h, icon } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { ruleButton } from '../rule-view.js';
import { createFight, applyFight, fightOptions, legalBlockTargets, SIDES } from '../../engine/combat.js';
import { classifyDie } from '../../engine/dice.js';
import {
  weaponsOfType, onlyChoice, engineWeapon, weaponRuleChips, profileName, createDiceEntry, entryComplete, entryInput, entryBackspace, entrySelect, fightOutcome,
} from './logic.js';
import {
  cIcon, dieFace, dieProps, diceRow, ruleChips, statLine, toggleRow, stepper, section, callout, woundsLine, interpretationBadge,
  playerClass, playerLabel, showError, entrySlots, keypad, bindKeypadKeys,
} from './widgets.js';
import { openAssistant, procedureSteps, renderHead, renderTools } from './frame.js';
import { rerollStep, retainBlock } from './steps.js';
import { infoButton, whyLine } from '../game/parts.js';
import { combatStepHelp } from '../game/help.js';

const FIGHT_STEPS = ['select-enemy-operative', 'select-weapons', 'roll-attack-dice', 'resolve-attack-dice'];
const EXTRA_REROLLS = ['balanced', 'ceaseless', 'relentless'];
const clone = (x) => JSON.parse(JSON.stringify(x));
const other = (s) => (s === 'attacker' ? 'defender' : 'attacker');

/**
 * @param {{ attacker, defender, injured?: {attacker?: boolean, defender?: boolean}, ctx?, cp?: {A,B}, players?, initiative?: 'A'|'B', diceMode? }} args
 * @returns {Promise<object|null>} FightOutcome or null (cancelled)
 */
export function fightAssistant(args) {
  const { players } = args;
  const ops = { attacker: args.attacker, defender: args.defender };
  const cp = args.cp ?? args.ctx?.cp ?? null;
  const initiative = args.initiative ?? args.ctx?.initiative ?? null;
  const melee = { attacker: weaponsOfType(ops.attacker, 'M'), defender: weaponsOfType(ops.defender, 'M') };
  const injured = { attacker: !!args.injured?.attacker, defender: !!args.injured?.defender };
  const S = {
    phase: 'weapons',
    picks: { attacker: onlyChoice(melee.attacker), defender: onlyChoice(melee.defender) },
    ctx: {
      attacker: { assists: 0, hitImprove: 0, hitWorsen: 0, rerolls: [] },
      defender: { assists: 0, hitImprove: 0, hitWorsen: 0, rerolls: [] },
      canRetaliate: melee.defender.length > 0,
      defenderResolvesFirst: false,
    },
    engine: null,
  };
  let diceMode = args.diceMode || 'physical';
  let U = {};
  let rrPref = null; // which side re-rolls next (UI guidance only, C12)
  const history = [];

  const weaponOf = (side, id) => melee[side].find((w) => w.id === id);
  const retaliates = () => S.ctx.canRetaliate && melee.defender.length > 0;
  const engineInput = () => {
    const side = (s) => {
      const op = ops[s];
      const pick = S.picks[s];
      const weapon = pick && (s === 'attacker' || retaliates()) ? engineWeapon(weaponOf(s, pick.weaponId), pick.profileIndex) : null;
      const c = S.ctx[s];
      return { weapon, wounds: { current: op.wounds, max: op.stats.wounds }, injured: injured[s], assists: c.assists, hitImprove: c.hitImprove, hitWorsen: c.hitWorsen, rerolls: c.rerolls, ...(s === 'defender' ? { canRetaliate: retaliates() } : {}) };
    };
    return { attacker: side('attacker'), defender: side('defender'), context: { defenderResolvesFirst: S.ctx.defenderResolvesFirst } };
  };
  const ready = () => !!S.picks.attacker && (!retaliates() || !!S.picks.defender);

  const snapshot = () => history.push(clone({ phase: S.phase, picks: S.picks, ctx: S.ctx, engine: S.engine }));
  const go = (api, patch) => {
    snapshot();
    Object.assign(S, patch);
    U = {};
    api.rerender();
  };
  const actMany = (api, actions) => {
    try {
      const next = actions.reduce((s, a) => applyFight(s, a, { rng: Math.random }), S.engine);
      go(api, { engine: next });
    } catch (e) {
      showError(e);
    }
  };
  const undo = (api) => {
    const prev = history.pop();
    if (!prev) return;
    Object.assign(S, prev);
    U = {};
    api.rerender();
  };

  const stepList = () => {
    const ids = procedureSteps('fight', FIGHT_STEPS);
    const steps = ids.map((id) => ({ id, label: i18n.text('core', 'procedures', 'fight', `steps.${id}`), text: i18n.text('core', 'procedures', 'fight', `steps.${id}.text`) }));
    const e = S.engine;
    if (e && SIDES.some((s) => e.sides[s].profile.hot)) steps.push({ id: 'hot', label: i18n.text('core', 'weaponRules', 'hot', 'name'), text: i18n.text('core', 'weaponRules', 'hot', 'text') });
    steps.push({ id: 'done', label: t('combat.step.result') });
    return steps;
  };
  const who = (side, text) => ({ player: ops[side].player, players, opName: ops[side].name, text });
  const both = (text) =>
    h(
      'div',
      { class: 'cbt-who cbt-who--both', role: 'status' },
      h('span', { class: ['cbt-who__chip', playerClass(ops.attacker.player)] }, playerLabel(ops.attacker.player, players)),
      h('span', { class: ['cbt-who__chip', playerClass(ops.defender.player)] }, playerLabel(ops.defender.player, players)),
      h('span', { class: 'cbt-who__text' }, text),
    );

  function render(api) {
    const e = S.engine;
    const view = S.phase === 'weapons' ? renderWeapons(api) : renderEngine(api, e);
    const hd = renderHead({
      procRef: 'core/procedures:fight',
      steps: stepList(),
      current: view.stepId,
      sub: view.sub || null,
      who: view.who,
      help: combatStepHelp(view.stepId, { sub: view.subKind, fight: true }),
      tools: renderTools({ canUndo: history.length > 0, onUndo: () => undo(api), diceMode, onDiceMode: (m) => { diceMode = m; U = {}; api.rerender(); } }),
    });
    return { head: hd.head, body: [...hd.top, view.noOps ? null : opsLine(), ...view.body], pad: view.pad, foot: view.foot, key: `${S.phase}|${e?.step}|${e?.sub}` };
  }

  function opsLine() {
    const e = S.engine;
    const card = (s) => {
      const op = ops[s];
      const w = e ? e.sides[s].wounds : { current: op.wounds, max: op.stats.wounds };
      return h(
        'div',
        { class: ['cbt-op', playerClass(op.player), { 'is-turn': e?.turn === s }] },
        h('span', { class: 'cbt-op__role' }, t(s === 'attacker' ? 'combat.role.attacker' : 'combat.role.retaliates')),
        h('strong', { class: 'cbt-op__name' }, op.name),
        woundsLine(w.current, w.max),
        injured[s] ? h('span', { class: 'cbt-op__flag' }, i18n.text('core', 'concepts', 'injured', 'name')) : null,
      );
    };
    return h('div', { class: 'cbt-ops' }, card('attacker'), h('span', { class: 'cbt-ops__arrow', 'aria-hidden': 'true' }, cIcon('fight')), card('defender'));
  }

  // ---- weapons + context -----------------------------------------------------------------------------------------
  function weaponPicker(api, s) {
    const list = melee[s];
    const op = ops[s];
    if (!list.length) return callout('warn', t('combat.weapon.noneMelee', { name: op.name }), h('p', {}, s === 'defender' ? t('combat.weapon.noneMeleeDefender') : t('combat.weapon.noneMeleeAttacker')));
    return h(
      'div',
      { class: 'cbt-weapons', role: 'radiogroup', 'aria-label': t('combat.weapon.pickMeleeFor', { name: op.name }) },
      list.map((w) =>
        w.profiles.map((p, i) => {
          const on = S.picks[s] && S.picks[s].weaponId === w.id && S.picks[s].profileIndex === i;
          return h(
            'div',
            { class: ['cbt-weapon', { 'is-on': on }] },
            h(
              'button',
              { class: 'cbt-weapon__btn', type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', onClick: () => { S.picks[s] = { weaponId: w.id, profileIndex: i }; api.rerender(); } },
              h('span', { class: 'cbt-weapon__name' }, profileName(w, i)),
              statLine(p),
            ),
            ruleChips(weaponRuleChips(p.wr)),
          );
        }),
      ),
    );
  }

  function renderWeapons(api) {
    const set = (s, k, v) => {
      if (s) S.ctx[s][k] = v;
      else S.ctx[k] = v;
      api.rerender();
    };
    let preview = null;
    let err = null;
    if (ready()) {
      try {
        preview = createFight(engineInput());
      } catch (e) {
        err = e;
      }
    }
    const sidePanel = (s) =>
      h(
        'section',
        { class: ['cbt-side', playerClass(ops[s].player)] },
        h('h3', { class: 'cbt-side__title' }, playerLabel(ops[s].player, players), h('span', { class: 'cbt-side__op' }, ops[s].name)),
        s === 'defender' && melee.defender.length
          ? toggleRow({ label: t('combat.fight.retaliates'), hint: t('combat.fight.retaliatesHint'), checked: S.ctx.canRetaliate, onChange: (v) => set(null, 'canRetaliate', v), ref: 'core/procedures:fight' })
          : null,
        s === 'attacker' || retaliates() ? weaponPicker(api, s) : null,
        injured[s] ? h('p', { class: 'cbt-hint' }, t('combat.injuredHit'), ' ', infoButton('core/concepts:injured')) : null,
        stepper({ label: t('combat.fight.assists'), value: S.ctx[s].assists, max: 6, onChange: (v) => set(s, 'assists', v), ref: 'core/procedures:fight' }),
        preview && preview.sides[s].weapon ? h('p', { class: 'cbt-lead' }, t('combat.fact.hit', { n: preview.sides[s].hit })) : null,
        h(
          'details',
          { class: 'cbt-more' },
          h('summary', {}, t('combat.ctx.more')),
          stepper({ label: t('combat.mod.hitImprove'), hint: t('combat.mod.otherRules'), value: S.ctx[s].hitImprove, max: 3, onChange: (v) => set(s, 'hitImprove', v) }),
          stepper({ label: t('combat.mod.hitWorsen'), hint: t('combat.mod.otherRules'), value: S.ctx[s].hitWorsen, max: 3, onChange: (v) => set(s, 'hitWorsen', v) }),
          h(
            'fieldset',
            { class: 'cbt-checks' },
            h('legend', {}, t('combat.mod.attackRerolls')),
            EXTRA_REROLLS.map((r) => {
              const list = S.ctx[s].rerolls;
              return h('label', { class: ['cbt-check', { 'is-on': list.includes(r) }] }, h('input', { type: 'checkbox', checked: list.includes(r), onChange: (ev) => set(s, 'rerolls', ev.target.checked ? [...list, r] : list.filter((x) => x !== r)) }), i18n.text('core', 'weaponRules', r, 'name'), infoButton(`core/weaponRules:${r}`));
            }),
          ),
        ),
      );
    const body = [
      h('div', { class: 'cbt-sides' }, sidePanel('attacker'), sidePanel('defender')),
      h('p', { class: 'cbt-hint' }, t('combat.fight.assistsHint')),
      h('div', { class: 'badges badges--compact' }, interpretationBadge('C3'), ruleButton('core/procedures:fight', { label: t('combat.fight.assistRule') })),
      h(
        'details',
        { class: 'cbt-more' },
        h('summary', {}, t('combat.fight.special')),
        toggleRow({ label: t('combat.fight.defenderFirst'), hint: t('combat.fight.defenderFirstHint'), checked: S.ctx.defenderResolvesFirst, onChange: (v) => set(null, 'defenderResolvesFirst', v) }),
      ),
      err ? callout('danger', t('combat.weapon.invalid'), h('p', {}, i18n.has(`combat.err.${err.code}`) ? i18n.t(`combat.err.${err.code}`) : err.message)) : null,
    ];
    return {
      stepId: 'select-weapons',
      who: both(t('combat.who.pickWeapons')),
      body,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: !preview, onClick: () => go(api, { phase: 'engine', engine: preview }) }, cIcon('step'), t('combat.toAttackDice')))],
    };
  }

  // ---- engine steps ----------------------------------------------------------------------------------------------
  const classifyFor = (e, s) => (v) => classifyDie(v, e.sides[s].hit, e.sides[s].profile.lethal);

  function staticPool(e, s, { retained, title } = {}) {
    const x = e.sides[s];
    if (!x.dice.length) return h('div', { class: ['cbt-pool', playerClass(ops[s].player)] }, h('h4', { class: 'cbt-pool__title' }, ops[s].name), h('p', { class: 'muted' }, x.canRetaliate ? t('combat.fight.noDice') : t('combat.fight.noRetaliation')));
    return h(
      'div',
      { class: ['cbt-pool', playerClass(ops[s].player)] },
      h('h4', { class: 'cbt-pool__title' }, title || ops[s].name, h('span', { class: 'cbt-pool__tag' }, t('combat.fact.hitShort', { n: x.hit }))),
      diceRow(x.dice.map((d, i) => dieFace({ ...dieProps(d, retained), label: t('combat.die.n', { n: i + 1 }) }))),
    );
  }

  function renderEngine(api, e) {
    const o = fightOptions(e);
    if (e.step === 'roll-attack-dice' && e.sub === 'roll') return renderRoll(api, e, o);
    if (e.step === 'roll-attack-dice' && e.sub === 'reroll') return renderReroll(api, e, o);
    if (e.step === 'roll-attack-dice' && e.sub === 'retain') return renderRetain(api, e, o);
    if (e.step === 'resolve-attack-dice') return renderResolve(api, e, o);
    if (e.step === 'hot') return renderHot(api, e);
    return renderDone(api, e);
  }

  function renderRoll(api, e, o) {
    const pending = SIDES.filter((s) => o.sides[s]);
    U.acc ||= Object.fromEntries(pending.map((s) => [s, o.sides[s].suggestion.accurate]));
    U.entries ||= {};
    for (const s of pending) {
      const n = e.sides[s].weapon.atk - U.acc[s];
      if (!U.entries[s] || U.entries[s].values.length !== n) U.entries[s] = createDiceEntry(n);
    }
    if (!U.side || !pending.includes(U.side)) U.side = pending.find((s) => U.entries[s].values.length) || pending[0];
    const physical = diceMode === 'physical';
    const advance = () => {
      if (U.entries[U.side].active < 0) {
        const next = pending.find((s) => s !== U.side && !entryComplete(U.entries[s]));
        if (next) U.side = next;
      }
    };
    const input = (v) => {
      U.entries[U.side] = entryInput(U.entries[U.side], v);
      advance();
      api.rerender();
    };
    const backspace = () => {
      U.entries[U.side] = entryBackspace(U.entries[U.side]);
      api.rerender();
    };
    if (physical) api.onRerender(bindKeypadKeys({ input, backspace }));
    const panel = (s) => {
      const x = e.sides[s];
      if (!o.sides[s]) return h('section', { class: ['cbt-side', playerClass(ops[s].player)] }, h('h3', { class: 'cbt-side__title' }, playerLabel(ops[s].player, players), h('span', { class: 'cbt-side__op' }, ops[s].name)), h('p', { class: 'muted' }, t('combat.fight.noRetaliation')));
      const max = o.sides[s].accurateMax;
      const autoDice = Array.from({ length: U.acc[s] }, () => dieFace({ kind: 'normal', value: null, via: 'accurate', small: true }));
      return h(
        'section',
        { class: ['cbt-side', playerClass(ops[s].player), { 'is-active': physical && U.side === s }] },
        h('h3', { class: 'cbt-side__title' }, playerLabel(ops[s].player, players), h('span', { class: 'cbt-side__op' }, ops[s].name)),
        h('p', { class: 'cbt-side__weapon' }, x.weapon.name, ' · ', t('combat.fact.hitShort', { n: x.hit }), x.profile.lethal ? ` · ${t('combat.attack.lethal', { n: x.profile.lethal })}` : ''),
        max ? stepper({ label: t('combat.accurate.short', { max }), value: U.acc[s], max, onChange: (v) => { U.acc[s] = v; api.rerender(); }, ref: 'core/weaponRules:accurate' }) : null,
        physical
          ? entrySlots(U.entries[s], { classify: classifyFor(e, s), autoDice, active: U.side === s, onSelect: (i) => { U.side = s; U.entries[s] = entrySelect(U.entries[s], i); api.rerender(); } })
          : diceRow([...autoDice, h('span', { class: 'cbt-hint' }, t('combat.fight.willRoll', { n: U.entries[s].values.length }))]),
      );
    };
    const body = [
      h('p', { class: 'cbt-lead' }, t('combat.fight.rollLead')),
      h('div', { class: 'cbt-sides' }, panel('attacker'), panel('defender')),
    ];
    const complete = !physical || pending.every((s) => entryComplete(U.entries[s]));
    const actions = () => pending.map((s) => ({ type: 'attackDice', side: s, accurate: U.acc[s], ...(physical ? { values: [...U.entries[s].values] } : {}) }));
    return {
      stepId: 'roll-attack-dice',
      who: both(t('combat.who.rollBoth')),
      noOps: true,
      body,
      pad: physical && pending.some((s) => U.entries[s].values.length) ? [h('p', { class: ['cbt-padfor', playerClass(ops[U.side].player)] }, t('combat.fight.entryFor', { name: ops[U.side].name })), keypad({ onInput: input, onBackspace: backspace })] : null,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: !complete, onClick: () => actMany(api, actions()) }, icon('dice'), physical ? t('combat.confirmDice') : t('combat.fight.rollBoth')))],
    };
  }

  function renderReroll(api, e, o) {
    const pending = SIDES.filter((s) => o.sides[s]);
    const initSide = initiative ? SIDES.find((s) => ops[s].player === initiative) : null;
    if (!rrPref || !pending.includes(rrPref)) rrPref = initSide && pending.includes(initSide) ? initSide : pending[0];
    const s = rrPref;
    U.rr ||= { source: null, dice: [], value: null };
    const x = e.sides[s];
    const r = rerollStep({
      dice: x.dice, options: o.sides[s], sel: U.rr, api, diceMode, player: ops[s].player, cp, spent: x.rerolls.command, side: s,
      title: ops[s].name, classify: classifyFor(e, s),
      onApply: (a) => {
        rrPref = pending.find((p) => p !== s) || s; // alternate (core/concepts:re-roll; C12)
        actMany(api, [a]);
      },
      onEnd: () => {
        rrPref = pending.find((p) => p !== s) || null;
        actMany(api, [{ type: 'endRerolls', side: s }]);
      },
      endLabel: t('combat.reroll.endFor', { name: ops[s].name }),
    });
    const tabs = h(
      'div',
      { class: 'cbt-tabs', role: 'tablist' },
      SIDES.map((side) =>
        h(
          'button',
          { class: ['cbt-tab', playerClass(ops[side].player), { 'is-on': side === s }], type: 'button', role: 'tab', 'aria-selected': side === s ? 'true' : 'false', disabled: !pending.includes(side), onClick: () => { rrPref = side; U.rr = null; api.rerender(); } },
          playerLabel(ops[side].player, players),
          !pending.includes(side) ? cIcon('normal') : null,
        ),
      ),
    );
    return {
      stepId: 'roll-attack-dice',
      sub: t('combat.sub.reroll'),
      subKind: 'reroll',
      who: who(s, t('combat.who.reroll')),
      body: [
        h('p', { class: 'cbt-hint' }, t('combat.fight.rerollOrder'), ' ', interpretationBadge('C12'), ' ', ruleButton('core/concepts:re-roll')),
        tabs,
        staticPool(e, other(s), { retained: false }),
        ...r.body,
      ],
      pad: r.pad,
      foot: r.foot,
    };
  }

  function renderRetain(api, e, o) {
    const pending = SIDES.filter((s) => o.sides[s]);
    U.rt ||= {};
    const blocks = pending.map((s) => {
      U.rt[s] ||= {};
      return { s, r: retainBlock({ dice: e.sides[s].dice, profile: e.sides[s].profile, options: o.sides[s], sel: U.rt[s], api, player: ops[s].player, title: ops[s].name }) };
    });
    const valid = blocks.every((b) => b.r.valid);
    return {
      stepId: 'roll-attack-dice',
      sub: t('combat.sub.retain'),
      subKind: 'retain',
      who: both(t('combat.who.retain')),
      body: [
        ...blocks.flatMap((b) => [h('h3', { class: ['cbt-side__title', playerClass(ops[b.s].player)] }, playerLabel(ops[b.s].player, players), h('span', { class: 'cbt-side__op' }, ops[b.s].name)), ...b.r.body]),
        SIDES.some((s) => e.sides[s].profile.devastating) ? h('p', { class: 'cbt-hint' }, t('combat.fight.devastatingNext')) : null,
        h('div', { class: 'badges badges--compact' }, ruleButton('core/concepts:retain')),
      ],
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: !valid, onClick: () => actMany(api, blocks.map((b) => ({ type: 'retain', side: b.s, ...b.r.choices() }))) }, cIcon('normal'), t('combat.retain.confirm')))],
    };
  }

  function renderResolve(api, e, o) {
    const me = e.turn;
    const them = other(me);
    const sug = o.suggestion;
    const myDice = new Set(o.dice.map((d) => d.id));
    if (U.sel && !myDice.has(U.sel)) U.sel = null;
    const legal = U.sel ? legalBlockTargets(e, me, U.sel) : [];
    const selDie = U.sel ? e.sides[me].dice.find((d) => d.id === U.sel) : null;
    const brutalBlocked = selDie && e.sides[them].profile.brutal && selDie.kind !== 'crit';
    const strike = (id) => actMany(api, [{ type: 'strike', side: me, die: id }]);
    const block = (id, target) => actMany(api, [{ type: 'block', side: me, die: id, target }]);
    const dmgOf = (s, d) => e.sides[s].weapon.dmg[d.kind === 'crit' ? 1 : 0];
    const column = (s) => {
      const x = e.sides[s];
      const succ = x.dice.filter((d) => d.kind || d.resolved);
      const isMe = s === me;
      return h(
        'section',
        { class: ['cbt-side', playerClass(ops[s].player), { 'is-active': isMe }] },
        h('h3', { class: 'cbt-side__title' }, playerLabel(ops[s].player, players), h('span', { class: 'cbt-side__op' }, ops[s].name), isMe ? h('span', { class: 'cbt-turn' }, t('combat.fight.yourTurn')) : null),
        woundsLine(x.wounds.current, x.wounds.max),
        x.weapon ? h('p', { class: 'cbt-side__weapon' }, x.weapon.name, ' · ', t('combat.fact.dmgShort', { n: x.weapon.dmg[0], c: x.weapon.dmg[1] })) : null,
        succ.length
          ? diceRow(
              succ.map((d) => {
                const i = x.dice.indexOf(d);
                const open = d.kind && !d.resolved;
                const isTarget = !isMe && U.sel && legal.includes(d.id);
                const suggested = (sug && isMe && sug.die === d.id) || (sug && !isMe && sug.type === 'block' && sug.target === d.id);
                return dieFace({
                  ...dieProps(d, true),
                  label: t('combat.die.n', { n: i + 1 }),
                  marks: [...dieProps(d, true).marks, open ? t('combat.alloc.hits', { n: dmgOf(s, d) }) : null].filter(Boolean),
                  resolved: d.resolved || null,
                  selected: isMe && U.sel === d.id,
                  suggested,
                  target: isTarget,
                  onClick: isMe && open ? () => { U.sel = U.sel === d.id ? null : d.id; api.rerender(); } : isTarget ? () => block(U.sel, d.id) : null,
                });
              }),
            )
          : h('p', { class: 'muted' }, t('combat.fight.noSuccesses')),
      );
    };
    const sugText = sug
      ? t(`combat.fight.suggest.${sug.type}`, {
          die: t('combat.die.n', { n: e.sides[me].dice.findIndex((d) => d.id === sug.die) + 1 }),
          target: sug.target ? t('combat.die.n', { n: e.sides[them].dice.findIndex((d) => d.id === sug.target) + 1 }) : '',
        }) + (sug.reason ? ` (${t(`combat.fight.reason.${sug.reason}`)})` : '')
      : null;
    const body = [
      h('div', { class: 'cbt-sides' }, column('attacker'), column('defender')),
      sugText ? h('p', { class: 'cbt-suggest' }, cIcon('step'), sugText, !U.sel ? h('button', { class: 'btn btn--small', type: 'button', onClick: () => { U.sel = sug.die; api.rerender(); } }, t('combat.fight.pickSuggested')) : null) : null,
      h('p', { class: 'cbt-hint' }, U.sel ? (legal.length ? t('combat.fight.tapTarget') : t('combat.fight.noBlockTarget')) : t('combat.fight.tapOwn')),
      brutalBlocked ? h('p', { class: 'cbt-hint cbt-hint--danger' }, t('combat.fight.brutal'), ' ', ruleButton('core/weaponRules:brutal')) : null,
      h('ul', { class: 'cbt-facts' }, h('li', {}, t('combat.fight.ruleStrike')), h('li', {}, t('combat.fight.ruleBlock')), h('li', {}, t('combat.fight.ruleEnd'))),
      e.sides[me].profile.shock ? h('p', { class: 'cbt-hint' }, t('combat.fight.shock'), ' ', ruleButton('core/weaponRules:shock')) : null,
    ];
    const foot = [
      h(
        'div',
        { class: 'cbt-foot__row' },
        U.sel && !legal.length && !brutalBlocked ? h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => block(U.sel, null) }, cIcon('block'), t('combat.fight.blockNothing')) : null,
        h('button', { class: 'btn btn--primary', type: 'button', disabled: !U.sel, onClick: () => strike(U.sel) }, cIcon('strike'), selDie ? t('combat.fight.strikeN', { n: dmgOf(me, selDie) }) : t('combat.fight.strike')),
      ),
    ];
    return { stepId: 'resolve-attack-dice', who: who(me, t('combat.who.resolve')), body, foot, noOps: true };
  }

  function renderHot(api, e) {
    const s = e.pendingHot[0];
    U.entry ||= createDiceEntry(1);
    const physical = diceMode === 'physical';
    const hit = e.sides[s].hit;
    const input = (v) => { U.entry = entryInput(U.entry, v); api.rerender(); };
    const backspace = () => { U.entry = entryBackspace(U.entry); api.rerender(); };
    if (physical) api.onRerender(bindKeypadKeys({ input, backspace }));
    const body = [
      h('p', { class: 'cbt-lead' }, t('combat.hot.lead', { hit })),
      h('div', { class: 'badges badges--compact' }, interpretationBadge('C13'), ruleButton('core/weaponRules:hot')),
      physical ? entrySlots(U.entry, { classify: (v) => (v < hit ? 'fail' : 'normal'), labels: [i18n.text('core', 'weaponRules', 'hot', 'name')], onSelect: () => {} }) : null,
    ];
    return {
      stepId: 'hot',
      who: who(s, t('combat.who.hot')),
      body,
      pad: physical ? keypad({ onInput: input, onBackspace: backspace }) : null,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: physical && !entryComplete(U.entry), onClick: () => actMany(api, [physical ? { type: 'hotRoll', side: s, value: U.entry.values[0] } : { type: 'hotRoll', side: s }]) }, cIcon('hot'), physical ? t('combat.confirmDice') : t('combat.rollNow', { n: 1 })))],
    };
  }

  function renderDone(api, e) {
    const outcome = fightOutcome({ state: e, attacker: ops.attacker, defender: ops.defender, weapons: { attacker: S.picks.attacker, defender: retaliates() ? S.picks.defender : null }, tr: t });
    const r = e.result;
    const card = (s) =>
      h(
        'div',
        { class: ['cbt-result', playerClass(ops[s].player), { 'is-kill': r[s].incapacitated }] },
        h('span', { class: 'cbt-result__label' }, t('combat.result.damageTo', { name: ops[s].name })),
        h('strong', { class: 'cbt-result__value' }, String(r[s].damageTaken)),
        woundsLine(r[s].woundsAfter, e.sides[s].wounds.max),
      );
    const body = [
      h('div', { class: 'cbt-sides' }, card('attacker'), card('defender')),
      h('ul', { class: 'cbt-summary' }, outcome.summary.map((l) => h('li', {}, l))),
      SIDES.some((s) => r[s].stunned) ? h('div', { class: 'badges badges--compact' }, ruleButton('core/weaponRules:stun')) : null,
      outcome.devastatingSplash.length ? callout('warn', t('combat.result.splashTitle'), h('p', {}, t('combat.result.splashText')), h('div', { class: 'badges badges--compact' }, ruleButton('core/weaponRules:devastating'))) : null,
      SIDES.some((s) => r[s].incapacitated) ? h('p', { class: 'cbt-hint' }, t('combat.result.removeAfter')) : null,
      whyLine([SIDES.some((s) => r[s].becameInjured) ? 'core/concepts:injured' : null, SIDES.some((s) => r[s].incapacitated) ? 'core/concepts:incapacitated' : null]),
      r.endedBy === 'incapacitated' ? h('div', { class: 'badges badges--compact' }, interpretationBadge('C11')) : null,
    ];
    return {
      stepId: 'done',
      who: null,
      body,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', onClick: () => api.finish(outcome) }, icon('check'), t('combat.result.apply')))],
    };
  }

  return openAssistant({
    title: i18n.text('core', 'actions', 'fight', 'name'),
    iconName: 'fight',
    hasProgress: () => history.length > 0,
    render,
  });
}
