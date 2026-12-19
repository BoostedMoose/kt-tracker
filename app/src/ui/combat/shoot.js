// Shoot assistant: one Shoot action (core/procedures:shoot), step by step.
// Weapon → target context → attack dice (Accurate, re-rolls, retain) → defence dice (cover save, re-rolls) →
// blocking → Hot → result. All rules decisions come from the engine (createShoot/applyShoot/shootOptions).
// Blast / Torrent (core/weaponRules:blast, core/weaponRules:torrent) with `others` given: after the primary target's
// context the attacker ticks the secondary targets; then one full sequence per target (primary first, the attacker
// picks the next secondary after each sequence). The createShoot inputs come from the engine's planShootSequences
// (Blast inherits cover/Obscured from the primary, Hot only after the last sequence).

import { h, icon } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { ruleButton } from '../rule-view.js';
import {
  createShoot, applyShoot, shootOptions, defenceDiceCount, validateAllocation, allocationDamage, planShootSequences,
} from '../../engine/combat.js';
import { classifyDie } from '../../engine/dice.js';
import {
  weaponsOfType, onlyChoice, engineWeapon, weaponRuleChips, profileName, createDiceEntry, entryComplete, coverAutoCount,
  assignBlock, removeBlock, blockIndex, shootSummary, localizeSummary, shootActionOutcome, secondaryCandidates, secondaryOrder,
  remainingSecondaries, nextSequenceContext,
} from './logic.js';
import {
  cIcon, dieFace, dieProps, diceRow, ruleChips, statLine, toggleRow, segmented, stepper, section, callout, woundsLine,
  interpretationBadge, playerClass, showError,
} from './widgets.js';
import { openAssistant, procedureSteps, renderHead, renderTools } from './frame.js';
import { entryBlock, rerollStep, retainBlock, accurateBlock } from './steps.js';
import { infoButton, whyLine } from '../game/parts.js';
import { combatStepHelp } from '../game/help.js';

const SHOOT_STEPS = ['select-weapon', 'select-valid-target', 'roll-attack-dice', 'roll-defence-dice', 'resolve-defence-dice', 'resolve-attack-dice'];
const EXTRA_REROLLS = ['balanced', 'ceaseless', 'relentless'];
const clone = (x) => JSON.parse(JSON.stringify(x));

/**
 * @param {{ attacker, target, others?: object[], injured?: {attacker?: boolean, target?: boolean}, ctx?, cp?: {A,B}, players?, diceMode?, lite? }} args
 * @returns {Promise<object|null>} ShootOutcome or null (cancelled)
 */
export function shootAssistant(args) {
  const { attacker, players } = args;
  const primary = args.target;
  const candidates = secondaryCandidates(args.others, attacker.id, primary.id); // possible secondary targets
  const lite = !!args.lite; // core/procedures:lite-rules: no Obscured, no vantage points
  const cp = args.cp ?? args.ctx?.cp ?? null;
  const ranged = weaponsOfType(attacker, 'R');
  const S = {
    phase: 'weapon',
    pick: onlyChoice(ranged),
    ctx: {
      inCover: false, obscured: false, vantageAccurate: 0, improvedCoverSave: false, protective: false,
      targetInSmoke: false, ammoResupply: false, hitImprove: 0, hitWorsen: 0, saveImprove: 0, saveWorsen: 0,
      attackRerolls: [], defenceRerolls: [],
    },
    engine: null,
    targetId: primary.id, // target of the current sequence
    secondaries: [], // ticked secondary target ids
    done: [], // finished sequences [{ targetId, engine }]
    primaryCtx: null, // context of the primary target once its sequence is finished
  };
  let diceMode = args.diceMode || 'physical';
  let U = {}; // transient per-step UI state
  const history = [];

  const weaponOf = (id) => ranged.find((w) => w.id === id);
  const injuredA = !!args.injured?.attacker;
  const opOf = (id) => (id === primary.id ? primary : candidates.find((o) => o.id === id));
  const tgt = () => opOf(S.targetId);
  const doneIds = () => S.done.map((d) => d.targetId);
  const isSecondary = () => S.targetId !== primary.id;
  const targetInput = (op, c) => ({
    target: { save: op.stats.save, wounds: { current: op.wounds, max: op.stats.wounds }, order: op.order ?? null, saveImprove: c.saveImprove, saveWorsen: c.saveWorsen, rerolls: c.defenceRerolls },
    context: {
      inCover: c.inCover, obscured: c.obscured, vantageAccurate: c.vantageAccurate, improvedCoverSave: c.inCover && c.improvedCoverSave,
      protective: c.protective, targetInSmoke: c.targetInSmoke, ammoResupply: c.ammoResupply,
    },
  });
  // createShoot input of the current sequence, planned by the engine (core/weaponRules:blast, :torrent, :hot).
  const engineInput = () => {
    const w = weaponOf(S.pick.weaponId);
    const order = secondaryOrder(S.secondaries, doneIds(), S.targetId);
    const plan = planShootSequences({
      weapon: engineWeapon(w, S.pick.profileIndex),
      attacker: { injured: injuredA, wounds: { current: attacker.wounds, max: attacker.stats.wounds }, hitImprove: S.ctx.hitImprove, hitWorsen: S.ctx.hitWorsen, rerolls: S.ctx.attackRerolls },
      primary: targetInput(primary, S.primaryCtx ?? S.ctx),
      secondaries: order.map((id) => targetInput(opOf(id), S.ctx)),
    });
    return plan[isSecondary() ? 1 + order.indexOf(S.targetId) : 0];
  };
  /** 'blast' | 'torrent' when the profile has secondary targets and the caller passed candidates, else null. */
  const multiKind = (profile) => (candidates.length && profile ? (profile.blast ? 'blast' : profile.torrent ? 'torrent' : null) : null);

  const snapshot = () => history.push(clone(S));
  const go = (api, patch) => {
    snapshot();
    Object.assign(S, patch);
    U = {};
    api.rerender();
  };
  const act = (api, action) => {
    try {
      const next = applyShoot(S.engine, action, { rng: Math.random });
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

  const stepList = (profile) => {
    const ids = procedureSteps('shoot', SHOOT_STEPS);
    const steps = ids.map((id) => ({ id, label: i18n.text('core', 'procedures', 'shoot', `steps.${id}`), text: i18n.text('core', 'procedures', 'shoot', `steps.${id}.text`) }));
    if (profile?.hot) steps.push({ id: 'hot', label: i18n.text('core', 'weaponRules', 'hot', 'name'), text: i18n.text('core', 'weaponRules', 'hot', 'text') });
    steps.push({ id: 'done', label: t('combat.step.result') });
    return steps;
  };

  const who = (side, text) => {
    const op = side === 'attacker' ? attacker : tgt();
    return { player: op.player, players, opName: op.name, text };
  };

  function render(api) {
    const e = S.engine;
    let view;
    if (S.phase === 'weapon') view = renderWeapon(api);
    else if (S.phase === 'context') view = renderContext(api);
    else if (S.phase === 'targets') view = renderTargets(api);
    else view = renderEngine(api, e);
    const profile = e?.profile ?? previewProfile();
    const hd = renderHead({
      procRef: 'core/procedures:shoot',
      steps: stepList(profile),
      current: view.stepId,
      sub: view.sub || null,
      who: view.who,
      help: combatStepHelp(view.stepId, { sub: view.subKind }),
      tools: renderTools({ canUndo: history.length > 0, onUndo: () => undo(api), diceMode, onDiceMode: (m) => { diceMode = m; U = {}; api.rerender(); } }),
    });
    return { head: hd.head, body: [...hd.top, opsLine(), ...view.body], pad: view.pad, foot: view.foot, key: `${S.phase}|${e?.step}|${e?.sub}${S.done.length ? `|${S.targetId}` : ''}` };
  }

  function previewProfile() {
    if (!S.pick) return null;
    try {
      return createShoot(engineInput()).profile;
    } catch {
      return null;
    }
  }

  function opsLine() {
    const e = S.engine;
    const target = tgt();
    const tw = e ? e.target.wounds : { current: target.wounds, max: target.stats.wounds };
    const multi = S.secondaries.length > 0;
    const role = !multi ? t('combat.role.defender') : isSecondary() ? t('combat.role.secondary') : t('combat.role.primary');
    return h(
      'div',
      { class: 'cbt-ops' },
      h('div', { class: ['cbt-op', playerClass(attacker.player)] }, h('span', { class: 'cbt-op__role' }, t('combat.role.attacker')), h('strong', { class: 'cbt-op__name' }, attacker.name), woundsLine(attacker.wounds, attacker.stats.wounds), injuredA ? h('span', { class: 'cbt-op__flag' }, i18n.text('core', 'concepts', 'injured', 'name')) : null),
      h('span', { class: 'cbt-ops__arrow', 'aria-hidden': 'true' }, cIcon('shoot')),
      h('div', { class: ['cbt-op', playerClass(target.player)] }, h('span', { class: 'cbt-op__role' }, role), h('strong', { class: 'cbt-op__name' }, target.name), woundsLine(tw.current, tw.max), target.order ? h('span', { class: 'cbt-op__flag' }, i18n.text('core', 'orders', target.order, 'name')) : null, multi ? h('span', { class: 'cbt-op__flag' }, t('combat.multi.seq', { n: S.done.length + 1, total: S.secondaries.length + 1 })) : null),
    );
  }

  // ---- 1. weapon -------------------------------------------------------------------------------------------------
  function renderWeapon(api) {
    const body = [];
    if (!ranged.length) {
      body.push(callout('warn', t('combat.weapon.noneRanged'), h('p', {}, t('combat.weapon.noneRangedText'))));
    }
    body.push(
      section(
        t('combat.weapon.pickRanged'),
        { ref: 'core/stats:wr' },
        h(
          'div',
          { class: 'cbt-weapons', role: 'radiogroup', 'aria-label': t('combat.weapon.pickRanged') },
          ranged.map((w) =>
            w.profiles.map((p, i) => {
              const on = S.pick && S.pick.weaponId === w.id && S.pick.profileIndex === i;
              return h(
                'div',
                { class: ['cbt-weapon', { 'is-on': on }] },
                h(
                  'button',
                  { class: 'cbt-weapon__btn', type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', onClick: () => { S.pick = { weaponId: w.id, profileIndex: i }; S.secondaries = []; api.rerender(); } },
                  h('span', { class: 'cbt-weapon__name' }, profileName(w, i)),
                  statLine(p),
                ),
                ruleChips(weaponRuleChips(p.wr)),
              );
            }),
          ),
        ),
      ),
    );
    body.push(whyLine(['core/stats:atk', 'core/stats:hit', 'core/stats:dmg'], { text: t('game.help.rulesFor') }));
    if (injuredA) body.push(callout('info', t('combat.injuredHit'), h('div', { class: 'badges badges--compact' }, ruleButton('core/concepts:injured'))));
    return {
      stepId: 'select-weapon',
      who: who('attacker', t('combat.who.pickWeapon')),
      body,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: !S.pick, onClick: () => go(api, { phase: 'context' }) }, t('common.next'), icon('chevron')))],
    };
  }

  // ---- 2. target context -----------------------------------------------------------------------------------------
  function renderContext(api) {
    const set = (k, v) => {
      S.ctx[k] = v;
      api.rerender();
    };
    let preview = null;
    let err = null;
    try {
      preview = createShoot(engineInput());
    } catch (e) {
      err = e;
    }
    const prof = preview?.profile;
    const c = S.ctx;
    const target = tgt();
    const secondary = isSecondary();
    const inherits = secondary && !!prof?.blast; // Blast: cover / Obscured as for the primary target (engine-planned)
    const multi = secondary ? null : multiKind(prof);
    const body = [];
    const w = weaponOf(S.pick.weaponId);
    const p = w.profiles[S.pick.profileIndex];
    body.push(
      h('div', { class: 'cbt-weapon is-on is-static' }, h('div', { class: 'cbt-weapon__btn' }, h('span', { class: 'cbt-weapon__name' }, profileName(w, S.pick.profileIndex)), statLine(p, { hit: preview?.hit })), ruleChips(weaponRuleChips(p.wr))),
    );
    if (err) body.push(callout('danger', t('combat.weapon.invalid'), h('p', {}, i18n.has(`combat.err.${err.code}`) ? i18n.t(`combat.err.${err.code}`) : err.message)));
    if (preview?.warnings?.length) body.push(callout('warn', t('combat.weapon.unknownRules'), h('p', {}, preview.warnings.map((x) => x.token).join(', '))));

    body.push(
      section(
        t('combat.ctx.title'),
        { ref: 'core/concepts:valid-target' },
        h('p', { class: 'cbt-hint' }, t(secondary ? 'combat.multi.ctxHint' : 'combat.ctx.hint', { name: target.name })),
        inherits ? callout('info', t('combat.multi.inheritTitle'), h('p', {}, t('combat.multi.inheritText')), h('div', { class: 'badges badges--compact' }, ruleButton('core/weaponRules:blast'))) : null,
        inherits ? null : toggleRow({ label: t('combat.ctx.inCover'), hint: t('combat.ctx.inCoverHint'), checked: c.inCover, onChange: (v) => set('inCover', v), ref: 'core/concepts:cover' }),
        c.inCover && target.order === 'conceal' ? callout('warn', null, h('p', {}, t('combat.ctx.concealInCover')), h('div', { class: 'badges badges--compact' }, ruleButton('core/concepts:valid-target'))) : null,
        c.inCover && prof?.saturate ? h('p', { class: 'cbt-hint' }, t('combat.ctx.saturate')) : null,
        lite || inherits ? null : toggleRow({ label: t('combat.ctx.obscured'), hint: t('combat.ctx.obscuredHint'), checked: c.obscured, onChange: (v) => set('obscured', v), ref: 'core/concepts:obscured' }),
        c.inCover && c.obscured ? h('p', { class: 'cbt-hint' }, t('combat.ctx.coverAndObscured')) : null,
        lite ? null : segmented({
          name: 'vantage',
          legend: t('combat.ctx.vantage'),
          ref: 'core/terrain:vantage',
          value: c.vantageAccurate,
          onChange: (v) => set('vantageAccurate', v),
          options: [
            { value: 0, label: t('combat.ctx.vantage0') },
            { value: 1, label: t('combat.ctx.vantage1'), hint: t('combat.ctx.vantage1Hint') },
            { value: 2, label: t('combat.ctx.vantage2'), hint: t('combat.ctx.vantage2Hint') },
          ],
        }),
        c.inCover && !lite && !inherits ? toggleRow({ label: t('combat.ctx.improvedCover'), hint: t('combat.ctx.improvedCoverHint'), checked: c.improvedCoverSave, onChange: (v) => set('improvedCoverSave', v), ref: 'core/terrain:vantage' }) : null,
        toggleRow({ label: t('combat.ctx.protective'), hint: t('combat.ctx.protectiveHint'), checked: c.protective, onChange: (v) => set('protective', v), ref: 'core/terrain:protective', extra: c.protective && prof?.saturate ? interpretationBadge('C10') : null }),
      ),
    );
    const more = h(
      'details',
      { class: 'cbt-more', open: hasMore() || null },
      h('summary', {}, t('combat.ctx.more')),
      prof && (prof.piercing || prof.piercingCrits)
        ? toggleRow({ label: t('combat.ctx.smoke'), hint: t('combat.ctx.smokeHint'), checked: c.targetInSmoke, onChange: (v) => set('targetInSmoke', v), ref: 'core/equipment:utility-grenades' })
        : null,
      toggleRow({ label: t('combat.ctx.ammo'), hint: t('combat.ctx.ammoHint'), checked: c.ammoResupply, onChange: (v) => set('ammoResupply', v), ref: 'core/actions:ammo-resupply' }),
      stepper({ label: t('combat.mod.hitImprove'), hint: t('combat.mod.otherRules'), value: c.hitImprove, max: 3, onChange: (v) => set('hitImprove', v) }),
      stepper({ label: t('combat.mod.hitWorsen'), hint: t('combat.mod.hitWorsenHint'), value: c.hitWorsen, max: 3, onChange: (v) => set('hitWorsen', v) }),
      stepper({ label: t('combat.mod.saveImprove'), hint: t('combat.mod.otherRules'), value: c.saveImprove, max: 3, onChange: (v) => set('saveImprove', v) }),
      stepper({ label: t('combat.mod.saveWorsen'), hint: t('combat.mod.otherRules'), value: c.saveWorsen, max: 3, onChange: (v) => set('saveWorsen', v) }),
      extraRerolls(t('combat.mod.attackRerolls'), c.attackRerolls, (v) => set('attackRerolls', v)),
      extraRerolls(t('combat.mod.defenceRerolls'), c.defenceRerolls, (v) => set('defenceRerolls', v)),
    );
    body.push(more);

    if (preview) {
      const dd = defenceDiceCount(prof, false, c.targetInSmoke);
      const ddCrit = defenceDiceCount(prof, true, c.targetInSmoke);
      body.push(
        section(
          t('combat.ctx.summary'),
          {},
          h(
            'ul',
            { class: 'cbt-facts' },
            // each fact with the rule it comes from (the app applies these automatically)
            h('li', {}, t('combat.fact.hit', { n: preview.hit }), infoButton(injuredA ? 'core/concepts:injured' : 'core/stats:hit')),
            h('li', {}, t('combat.fact.save', { n: preview.save }), infoButton('core/stats:save')),
            h('li', {}, dd === ddCrit ? t('combat.fact.defenceDice', { n: dd }) : t('combat.fact.defenceDiceCrit', { n: dd, c: ddCrit }), infoButton(prof.piercing ? 'core/weaponRules:piercing' : prof.piercingCrits ? 'core/weaponRules:piercing-crits' : 'core/glossary:defence-dice')),
            h('li', {}, preview.context.coverSaveAllowed ? t(preview.context.improvedCoverSave ? 'combat.fact.coverImproved' : 'combat.fact.cover') : t('combat.fact.noCover'), infoButton(c.inCover && prof.saturate ? 'core/weaponRules:saturate' : preview.context.improvedCoverSave ? 'core/terrain:vantage' : 'core/concepts:cover')),
            prof.accurate ? h('li', {}, t('combat.fact.accurate', { n: Math.min(prof.accurate, preview.weapon.atk) }), infoButton('core/weaponRules:accurate')) : null,
            preview.context.obscured ? h('li', {}, t('combat.fact.obscured'), infoButton('core/concepts:obscured')) : null,
          ),
        ),
      );
      if ((prof.blast || prof.torrent) && !candidates.length) body.push(callout('warn', t('combat.blast.title'), h('p', {}, t('combat.blast.text')), h('div', { class: 'badges badges--compact' }, ruleButton(prof.blast ? 'core/weaponRules:blast' : 'core/weaponRules:torrent'))));
    }
    return {
      stepId: 'select-valid-target',
      who: who('attacker', t('combat.who.context')),
      body,
      foot: [
        h(
          'div',
          { class: 'cbt-foot__row' },
          multi
            ? h('button', { class: 'btn btn--primary', type: 'button', disabled: !preview, onClick: () => go(api, { phase: 'targets' }) }, t('combat.multi.toTargets'), icon('chevron'))
            : h('button', { class: 'btn btn--primary', type: 'button', disabled: !preview, onClick: () => go(api, { phase: 'engine', engine: preview }) }, cIcon('step'), t('combat.toAttackDice')),
        ),
      ],
    };
  }

  // ---- 2b. secondary targets (Blast / Torrent) -------------------------------------------------------------------
  // The app knows neither distances nor visibility: the rule's condition is the question, the players tick.
  function renderTargets(api) {
    const prof = previewProfile();
    const kind = prof?.blast ? 'blast' : 'torrent';
    const x = i18n.distance(prof?.[kind] ?? 0);
    const toggle = (id, on) => {
      S.secondaries = on ? [...S.secondaries, id] : S.secondaries.filter((k) => k !== id);
      api.rerender();
    };
    const start = () => {
      try {
        go(api, { phase: 'engine', engine: createShoot(engineInput()) });
      } catch (e) {
        showError(e);
      }
    };
    const body = [
      section(
        t(`combat.multi.${kind}Title`, { distance: x }),
        { ref: `core/weaponRules:${kind}` },
        h('p', { class: 'cbt-lead' }, t(`combat.multi.${kind}Ask`, { distance: x, name: primary.name })),
        h(
          'div',
          { class: 'cbt-targets', role: 'group', 'aria-label': t('combat.multi.listLabel') },
          candidates.map((op) => {
            const on = S.secondaries.includes(op.id);
            return h(
              'label',
              { class: ['cbt-check', 'cbt-target', playerClass(op.player), { 'is-on': on }] },
              h('input', { type: 'checkbox', checked: on, onChange: (ev) => toggle(op.id, ev.target.checked) }),
              h(
                'span',
                { class: 'cbt-target__text' },
                h('strong', { class: 'cbt-target__name' }, op.name),
                h(
                  'span',
                  { class: 'cbt-target__meta' },
                  woundsLine(op.wounds, op.stats.wounds),
                  op.order ? h('span', { class: 'cbt-op__flag' }, i18n.text('core', 'orders', op.order, 'name')) : null,
                  op.player === attacker.player ? h('span', { class: 'cbt-op__flag' }, t('combat.multi.friendly')) : null,
                ),
              ),
            );
          }),
        ),
        h('p', { class: 'cbt-hint' }, t(`combat.multi.${kind}Note`)),
        h('p', { class: 'cbt-hint' }, t('combat.multi.orderNote')),
        prof?.hot ? h('p', { class: 'cbt-hint' }, t('combat.multi.hotOnce')) : null,
        prof?.limited ? h('p', { class: 'cbt-hint' }, t('combat.multi.limitedOnce')) : null,
      ),
    ];
    return {
      stepId: 'select-valid-target',
      sub: t('combat.multi.sub'),
      who: who('attacker', t('combat.multi.whoTargets')),
      body,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', onClick: start }, cIcon('step'), S.secondaries.length ? t('combat.multi.confirm', { n: S.secondaries.length }) : t('combat.multi.confirmNone')))],
    };
  }

  function hasMore() {
    const c = S.ctx;
    return c.targetInSmoke || c.ammoResupply || c.hitImprove || c.hitWorsen || c.saveImprove || c.saveWorsen || c.attackRerolls.length || c.defenceRerolls.length;
  }

  function extraRerolls(label, list, onChange) {
    return h(
      'fieldset',
      { class: 'cbt-checks' },
      h('legend', {}, label),
      EXTRA_REROLLS.map((s) =>
        h(
          'label',
          { class: ['cbt-check', { 'is-on': list.includes(s) }] },
          h('input', { type: 'checkbox', checked: list.includes(s), onChange: (e) => onChange(e.target.checked ? [...list, s] : list.filter((x) => x !== s)) }),
          i18n.text('core', 'weaponRules', s, 'name'),
          infoButton(`core/weaponRules:${s}`),
        ),
      ),
    );
  }

  // ---- 3+. engine steps ------------------------------------------------------------------------------------------
  function attackPool(e, { retained }) {
    if (!e.attack.dice.length) return null;
    return h(
      'div',
      { class: ['cbt-pool', playerClass(attacker.player)] },
      h('h4', { class: 'cbt-pool__title' }, t('combat.pool.attack'), h('span', { class: 'cbt-pool__tag' }, t('combat.fact.hitShort', { n: e.hit }))),
      diceRow(e.attack.dice.map((d, i) => dieFace({ ...dieProps(d, retained), label: t('combat.die.n', { n: i + 1 }) }))),
    );
  }
  function defencePool(e) {
    if (!e.defence || !e.defence.dice.length) return null;
    const retained = e.defence.rerolls.done;
    return h(
      'div',
      { class: ['cbt-pool', playerClass(tgt().player)] },
      h('h4', { class: 'cbt-pool__title' }, t('combat.pool.defence'), h('span', { class: 'cbt-pool__tag' }, t('combat.fact.saveShort', { n: e.save }))),
      diceRow(e.defence.dice.map((d, i) => dieFace({ ...dieProps(d, retained), label: t('combat.die.n', { n: i + 1 }) }))),
    );
  }

  function renderEngine(api, e) {
    const o = shootOptions(e);
    const spent = (side) => (side === 'attacker' ? e.attack.rerolls.command : e.defence?.rerolls.command || 0);
    if (e.step === 'roll-attack-dice' && e.sub === 'roll') {
      const max = o.accurateMax;
      if (U.accurate == null) U.accurate = o.suggestion.accurate;
      const n = e.weapon.atk - U.accurate;
      if (!U.entry || U.entry.values.length !== n) U.entry = createDiceEntry(n);
      const classify = (v) => classifyDie(v, e.hit, e.profile.lethal);
      const autoDice = Array.from({ length: U.accurate }, () => dieFace({ kind: 'normal', value: null, via: 'accurate', small: false }));
      const body = [
        h('p', { class: 'cbt-lead' }, t('combat.attack.lead', { n: e.weapon.atk, hit: e.hit }), e.profile.lethal ? [` ${t('combat.attack.lethal', { n: e.profile.lethal })}`, infoButton('core/weaponRules:lethal')] : ''),
        accurateBlock({ max, value: U.accurate, onChange: (v) => { U.accurate = v; api.rerender(); }, stepperFn: stepper }),
      ];
      let pad = null;
      if (diceMode === 'physical') {
        const eb = entryBlock({ api, holder: U, key: 'entry', classify, autoDice });
        body.push(h('h4', { class: 'cbt-subtitle' }, t('combat.entry.title', { n })), eb.nodes);
        pad = eb.pad;
      } else if (autoDice.length) body.push(diceRow(autoDice));
      const ready = diceMode === 'virtual' || entryComplete(U.entry);
      const action = () => ({ type: 'attackDice', accurate: U.accurate, ...(diceMode === 'physical' ? { values: [...U.entry.values] } : {}) });
      return {
        stepId: 'roll-attack-dice',
        who: who('attacker', t('combat.who.rollAttack')),
        body,
        pad,
        foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: !ready, onClick: () => act(api, action()) }, icon('dice'), diceMode === 'virtual' ? t('combat.rollNow', { n }) : t('combat.confirmDice')))],
      };
    }
    if (e.sub === 'reroll') {
      const side = e.step === 'roll-attack-dice' ? 'attacker' : 'defender';
      const op = side === 'attacker' ? attacker : tgt();
      U.rr ||= { source: null, dice: [], value: null };
      const dice = side === 'attacker' ? e.attack.dice : e.defence.dice;
      const r = rerollStep({
        dice, options: o, sel: U.rr, api, diceMode, player: op.player, cp, spent: spent(side),
        side: side === 'attacker' ? 'attack' : 'defence',
        title: t(side === 'attacker' ? 'combat.pool.attack' : 'combat.pool.defence'),
        classify: (v) => (side === 'attacker' ? classifyDie(v, e.hit, e.profile.lethal) : classifyDie(v, e.save, null)),
        onApply: (a) => act(api, a),
        onEnd: () => act(api, { type: 'endRerolls', side: side === 'attacker' ? 'attack' : 'defence' }),
      });
      return {
        stepId: e.step,
        sub: t('combat.sub.reroll'),
        subKind: 'reroll',
        who: who(side, t('combat.who.reroll')),
        body: [side === 'defender' ? attackPool(e, { retained: true }) : null, ...r.body, h('div', { class: 'badges badges--compact' }, ruleButton('core/concepts:re-roll'))],
        pad: r.pad,
        foot: r.foot,
      };
    }
    if (e.step === 'roll-attack-dice' && e.sub === 'retain') {
      U.rt ||= {};
      const r = retainBlock({ dice: e.attack.dice, profile: e.profile, options: o, sel: U.rt, api, obscured: e.context.obscured, player: attacker.player, title: t('combat.pool.attack') });
      const extra = [];
      if (e.profile.devastating) extra.push(h('p', { class: 'cbt-hint' }, t('combat.retain.devastatingNext', { n: e.profile.devastating.x })));
      return {
        stepId: 'roll-attack-dice',
        sub: t('combat.sub.retain'),
        subKind: 'retain',
        who: who('attacker', t('combat.who.retain')),
        body: [...r.body, ...extra, h('div', { class: 'badges badges--compact' }, ruleButton('core/concepts:retain'))],
        foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: !r.valid, onClick: () => act(api, { type: 'retain', ...r.choices() }) }, cIcon('normal'), t('combat.retain.confirm')))],
      };
    }
    if (e.step === 'roll-defence-dice' && e.sub === 'roll') {
      if (U.cover == null) U.cover = o.suggestion.cover;
      const n = o.count - coverAutoCount(U.cover);
      if (!U.entry || U.entry.values.length !== n) U.entry = createDiceEntry(n);
      const classify = (v) => classifyDie(v, e.save, null);
      const autoDice = Array.from({ length: coverAutoCount(U.cover) }, (_, i) => dieFace({ kind: U.cover === 'crit' && i === 0 ? 'crit' : 'normal', value: null, via: 'cover' }));
      const body = [attackPool(e, { retained: true })];
      if (e.devastating?.damage) body.push(callout('danger', t('combat.devastatingDone', { n: e.devastating.damage }), h('div', { class: 'badges badges--compact' }, ruleButton('core/weaponRules:devastating'))));
      body.push(h('p', { class: 'cbt-lead' }, t('combat.defence.lead', { n: o.count, save: e.save })));
      if (o.cover.length > 1) {
        const exp = o.expectedDamage || {};
        body.push(
          segmented({
            name: 'cover',
            legend: t('combat.defence.cover'),
            ref: 'core/concepts:cover',
            value: U.cover,
            suggested: o.suggestion.cover,
            onChange: (v) => { U.cover = v; api.rerender(); },
            options: o.cover.map((c) => ({ value: c, label: t(`combat.cover.${c}`), hint: t('combat.defence.expected', { n: i18n.number(Math.round((exp[c] ?? 0) * 10) / 10) }) })),
          }),
          h('div', { class: 'badges badges--compact' }, interpretationBadge('C14')),
        );
      } else if (e.context.inCover && !e.context.coverSaveAllowed) body.push(h('p', { class: 'cbt-hint' }, t('combat.ctx.saturate')));
      let pad = null;
      if (diceMode === 'physical') {
        const eb = entryBlock({ api, holder: U, key: 'entry', classify, autoDice });
        body.push(h('h4', { class: 'cbt-subtitle' }, t('combat.entry.title', { n })), eb.nodes);
        pad = eb.pad;
      } else if (autoDice.length) body.push(diceRow(autoDice));
      const ready = diceMode === 'virtual' || entryComplete(U.entry);
      return {
        stepId: 'roll-defence-dice',
        who: who('defender', t('combat.who.rollDefence')),
        body,
        pad,
        foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: !ready, onClick: () => act(api, { type: 'defenceDice', cover: U.cover, ...(diceMode === 'physical' ? { values: [...U.entry.values] } : {}) }) }, icon('dice'), diceMode === 'virtual' ? t('combat.rollNow', { n }) : t('combat.confirmDice')))],
      };
    }
    if (e.step === 'resolve-defence-dice') return renderAllocation(api, e, o);
    if (e.step === 'hot') {
      U.entry ||= createDiceEntry(1);
      const classify = (v) => (v < e.hit ? 'fail' : 'normal');
      const body = [
        h('p', { class: 'cbt-lead' }, t('combat.hot.lead', { hit: e.hit })),
        h('div', { class: 'badges badges--compact' }, ruleButton('core/weaponRules:hot')),
      ];
      let pad = null;
      if (diceMode === 'physical') {
        const eb = entryBlock({ api, holder: U, key: 'entry', classify, labels: [i18n.text('core', 'weaponRules', 'hot', 'name')] });
        body.push(eb.nodes);
        pad = eb.pad;
      }
      return {
        stepId: 'hot',
        who: who('attacker', t('combat.who.hot')),
        body,
        pad,
        foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: diceMode === 'physical' && !entryComplete(U.entry), onClick: () => act(api, diceMode === 'physical' ? { type: 'hotRoll', value: U.entry.values[0] } : { type: 'hotRoll' }) }, cIcon('hot'), diceMode === 'virtual' ? t('combat.rollNow', { n: 1 }) : t('combat.confirmDice')))],
      };
    }
    const rest = remainingSecondaries(S.secondaries, doneIds(), S.targetId);
    return rest.length ? renderSequenceDone(api, e, rest) : renderDone(api, e);
  }

  function renderAllocation(api, e, o) {
    const target = tgt();
    if (!U.blocks) {
      U.blocks = o.suggestion.blocks.map((b) => ({ by: [...b.by], blocks: b.blocks }));
      U.sel = [];
    }
    const atk = e.attack.dice.filter((d) => d.kind);
    const def = e.defence.dice.filter((d) => d.kind);
    const errors = validateAllocation(e.attack.dice, e.defence.dice, U.blocks, { brutal: e.profile.brutal, twoNormalsBlockCrit: true });
    const dmg = allocationDamage(e.attack.dice, U.blocks, e.weapon.dmg).damage;
    const idx = blockIndex(U.blocks);
    const atkNo = (id) => e.attack.dice.findIndex((d) => d.id === id) + 1;
    const defNo = (id) => e.defence.dice.findIndex((d) => d.id === id) + 1;
    const toggleDef = (id) => {
      if (U.sel.includes(id)) U.sel = U.sel.filter((x) => x !== id);
      else U.sel = U.sel.length >= 2 ? [id] : [...U.sel, id];
      api.rerender();
    };
    const tapAtk = (id) => {
      if (U.sel.length) {
        U.blocks = assignBlock(U.blocks, U.sel, id);
        U.sel = [];
      } else if (idx.byAtk.has(id)) U.blocks = removeBlock(U.blocks, id);
      api.rerender();
    };
    const defRow = def.map((d) => {
      const blocks = idx.byDef.get(d.id);
      return dieFace({
        ...dieProps(d, true),
        label: t('combat.die.n', { n: defNo(d.id) }),
        marks: [...dieProps(d, true).marks, blocks ? t('combat.alloc.blocks', { n: atkNo(blocks) }) : t('combat.alloc.free')],
        selected: U.sel.includes(d.id),
        onClick: () => toggleDef(d.id),
      });
    });
    const atkRow = atk.map((d) => {
      const by = idx.byAtk.get(d.id);
      const dmgN = e.weapon.dmg[d.kind === 'crit' ? 1 : 0];
      return dieFace({
        ...dieProps(d, true),
        label: t('combat.die.n', { n: atkNo(d.id) }),
        marks: [...dieProps(d, true).marks, by ? t('combat.alloc.blockedBy', { dice: by.map((x) => t('combat.die.n', { n: defNo(x) })).join(' + ') }) : t('combat.alloc.hits', { n: dmgN })],
        resolved: by ? 'blocked' : null,
        target: U.sel.length > 0,
        onClick: () => tapAtk(d.id),
      });
    });
    const body = [
      h('p', { class: 'cbt-lead' }, t('combat.alloc.lead')),
      h('ul', { class: 'cbt-facts' }, h('li', {}, t('combat.alloc.ruleNormal')), h('li', {}, t('combat.alloc.rulePair')), h('li', {}, t('combat.alloc.ruleCrit'))),
      e.profile.brutal ? callout('warn', t('combat.alloc.brutal'), h('div', { class: 'badges badges--compact' }, interpretationBadge('C5'), ruleButton('core/weaponRules:brutal'))) : null,
      h('div', { class: ['cbt-pool', playerClass(target.player)] }, h('h4', { class: 'cbt-pool__title' }, t('combat.alloc.defence')), diceRow(defRow)),
      h('p', { class: 'cbt-hint' }, U.sel.length ? t('combat.alloc.tapAttack') : t('combat.alloc.tapDefence')),
      h('div', { class: ['cbt-pool', playerClass(attacker.player)] }, h('h4', { class: 'cbt-pool__title' }, t('combat.alloc.attack')), diceRow(atkRow)),
      h(
        'div',
        { class: 'cbt-dmg' },
        h('span', { class: 'cbt-dmg__label' }, t('combat.alloc.damage')),
        h('strong', { class: 'cbt-dmg__value' }, String(dmg)),
        h('span', { class: 'cbt-hint' }, t('combat.alloc.optimal', { n: o.expectedDamage })),
      ),
      errors.length ? h('p', { class: 'cbt-hint cbt-hint--danger' }, icon('alert'), errors.map((c) => (i18n.has(`combat.err.${c}`) ? i18n.t(`combat.err.${c}`) : c)).join(' · ')) : null,
      h(
        'div',
        { class: 'btn-row' },
        h('button', { class: 'btn btn--small', type: 'button', onClick: () => { U.blocks = null; api.rerender(); } }, t('combat.alloc.useSuggestion')),
        h('button', { class: 'btn btn--small btn--ghost', type: 'button', onClick: () => { U.blocks = []; U.sel = []; api.rerender(); } }, t('combat.alloc.clear')),
      ),
      h('div', { class: 'badges badges--compact' }, ruleButton('core/procedures:shoot', { label: t('combat.alloc.ruleBtn') })),
    ];
    return {
      stepId: 'resolve-defence-dice',
      who: who('defender', t('combat.who.allocate')),
      body,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: errors.length > 0, onClick: () => act(api, { type: 'allocate', blocks: U.blocks }) }, cIcon('block'), t('combat.alloc.confirm', { n: dmg })))],
    };
  }

  const resultBlock = (state, op) =>
    h(
      'div',
      { class: ['cbt-result', { 'is-kill': state.result.target.incapacitated }] },
      h('span', { class: 'cbt-result__label' }, t('combat.result.damageTo', { name: op.name })),
      h('strong', { class: 'cbt-result__value' }, String(state.result.damage)),
      woundsLine(state.result.target.woundsAfter, state.target.wounds.max),
    );

  // Result of one sequence while secondary targets are still open: the attacker picks the next one
  // (core/weaponRules:blast, core/weaponRules:torrent: order of the attacker's choice).
  function renderSequenceDone(api, e, rest) {
    const target = tgt();
    const r = e.result;
    if (U.next == null && rest.length === 1) U.next = rest[0];
    const kind = e.profile.blast ? 'blast' : 'torrent';
    const next = () => go(api, {
      phase: 'context',
      done: [...S.done, { targetId: S.targetId, engine: e }],
      primaryCtx: S.primaryCtx ?? S.ctx,
      targetId: U.next,
      ctx: nextSequenceContext(S.ctx),
      engine: null,
    });
    const body = [
      attackPool(e, { retained: true }),
      defencePool(e),
      resultBlock(e, target),
      h('ul', { class: 'cbt-summary' }, localizeSummary(shootSummary(e, { attacker, target }), t).map((l) => h('li', {}, l))),
      r.devastatingSplash ? callout('warn', t('combat.result.splashTitle'), h('p', {}, t('combat.result.splashText')), h('div', { class: 'badges badges--compact' }, ruleButton('core/weaponRules:devastating'))) : null,
      r.target.incapacitated ? h('p', { class: 'cbt-hint' }, t('combat.result.removeAfter')) : null,
      segmented({
        name: 'next-target',
        legend: t('combat.multi.nextTitle', { n: rest.length }),
        ref: `core/weaponRules:${kind}`,
        value: U.next ?? null,
        onChange: (v) => { U.next = v; api.rerender(); },
        options: rest.map((id) => ({ value: id, label: opOf(id).name, hint: t('combat.multi.nextHint', { w: opOf(id).wounds, max: opOf(id).stats.wounds }) })),
      }),
      e.profile.hot ? h('p', { class: 'cbt-hint' }, t('combat.multi.hotOnce')) : null,
    ];
    return {
      stepId: 'resolve-attack-dice',
      sub: t('combat.multi.seq', { n: S.done.length + 1, total: S.secondaries.length + 1 }),
      who: who('attacker', t('combat.multi.whoNext')),
      body,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', disabled: U.next == null, onClick: next }, U.next == null ? t('combat.multi.nextPick') : t('combat.multi.nextBtn', { name: opOf(U.next).name }), icon('chevron')))],
    };
  }

  function renderDone(api, e) {
    const sequences = [...S.done.map((d) => ({ state: d.engine, target: opOf(d.targetId) })), { state: e, target: tgt() }];
    const outcome = shootActionOutcome({ sequences, attacker, weaponId: S.pick.weaponId, profileIndex: S.pick.profileIndex, tr: t });
    const body = [
      attackPool(e, { retained: true }),
      defencePool(e),
      sequences.map((q) => resultBlock(q.state, q.target)),
      h('ul', { class: 'cbt-summary' }, outcome.summary.map((l) => h('li', {}, l))),
      sequences.some((q) => q.state.result.stun) ? h('div', { class: 'badges badges--compact' }, ruleButton('core/weaponRules:stun')) : null,
      outcome.devastatingSplashes.length ? callout('warn', t('combat.result.splashTitle'), h('p', {}, t('combat.result.splashText')), h('div', { class: 'badges badges--compact' }, ruleButton('core/weaponRules:devastating'))) : null,
      sequences.some((q) => q.state.result.target.incapacitated) ? h('p', { class: 'cbt-hint' }, t('combat.result.removeAfter')) : null,
      // automatic consequences of the damage
      whyLine([sequences.some((q) => q.state.result.target.becameInjured) ? 'core/concepts:injured' : null, sequences.some((q) => q.state.result.target.incapacitated) || e.result.attacker?.incapacitated ? 'core/concepts:incapacitated' : null]),
    ];
    return {
      stepId: 'done',
      who: null,
      body,
      foot: [h('div', { class: 'cbt-foot__row' }, h('button', { class: 'btn btn--primary', type: 'button', onClick: () => api.finish(outcome) }, icon('check'), t('combat.result.apply')))],
    };
  }

  return openAssistant({
    title: i18n.text('core', 'actions', 'shoot', 'name'),
    iconName: 'shoot',
    hasProgress: () => history.length > 0,
    render,
  });
}
