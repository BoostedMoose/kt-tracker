// Where a rule comes from: maps game situations to the pack rules behind them (pure, no DOM, no i18n).
// The game screens and the combat assistant use these refs for "Regel" / "Warum?" links and for the newcomer tips
// ("Was passiert jetzt?" / "Worauf achten?"), whose text is the pack's own `short` text of the ref.
// Every ref returned here must exist in the shipped packs (tests/ui/help.test.mjs). Mission-pack refs are only
// returned for a mission game (mission !== 'core'); the UI drops refs that do not resolve (e.g. an imported pack).

/** Newcomer help layer: on unless switched off (a fresh install has no setting yet). */
export const newcomerOn = (settings) => settings?.newcomerHelp !== false;

const isMission = (mission) => !!mission && mission !== 'core';

// ---- blocked actions ------------------------------------------------------------------------------------------

/** Conditions the player answers (engine situation codes) → the rule defining them. */
const COND_REF = {
  'in-enemy-control-range': 'core/concepts:control-range',
};

/**
 * Rule behind an engine availability reason (availableActions().reasons). `actionRef` is the action's own rule:
 * its text names the action's conditions, limits and what it excludes.
 */
export function reasonRef(code, actionRef = null) {
  const [k, ...rest] = String(code).split(':');
  const arg = rest.join(':');
  switch (k) {
    case 'already-performed': return 'core/concepts:action-restriction';
    case 'order-conceal': return 'core/orders:conceal';
    case 'not-enough-ap': return 'core/stats:apl';
    case 'counteract-ap':
    case 'counteract-excluded': return 'core/procedures:counteract';
    case 'requires': return COND_REF[arg] || actionRef;
    case 'exclusive-with':
    case 'not-before-tp':
    case 'limit-per-tp':
    case 'limit-per-battle':
    case 'carrying-marker': return actionRef;
    default: return COND_REF[k] || actionRef; // a forbiddenIf condition answered "yes"
  }
}

/** Rule behind a condition question (askConditions). */
export const conditionRef = (cond) => COND_REF[String(cond).replace(/^not:/, '')] || null;

// ---- newcomer tips per step ------------------------------------------------------------------------------------
// { now: what happens in this step, watch: what to keep in mind, term: a term the step is about (its definition) }.
// The UI shows each ref's pack `short` text: "Was passiert jetzt?", "Worauf achten?", "<term name>".

/** Tips for a play prompt (engine nextPrompt().kind). */
export function promptHelp(kind, { mission = 'core' } = {}) {
  const m = isMission(mission);
  switch (kind) {
    case 'initiative-roll-off': return { now: 'core/glossary:initiative-step', watch: 'core/glossary:roll-off', term: 'core/glossary:initiative' };
    case 'initiative-roll':
    case 'initiative-cards':
    case 'initiative-decide': return m ? { now: `${mission}/procedures:ao-initiative`, term: 'core/glossary:initiative' } : { now: 'core/glossary:initiative-step', term: 'core/glossary:initiative' };
    case 'ready': return { now: 'core/glossary:ready-step', term: 'core/glossary:command-points' };
    case 'gambit': return { now: 'core/glossary:gambit-step', watch: 'core/glossary:ploy' };
    case 'choose-operative': return { now: 'core/glossary:activation', term: 'core/glossary:order' };
    case 'activation': return { now: 'core/glossary:perform-actions', watch: 'core/concepts:action-restriction' };
    case 'counteract-offer': return { now: 'core/glossary:counteract' };
    case 'counteract-action': return { now: 'core/glossary:counteract', watch: 'core/glossary:free-action' };
    case 'end-turning-point': return m ? { watch: `${mission}/rules:vp-cap`, term: 'core/glossary:victory-points' } : { term: 'core/glossary:victory-points' };
    case 'game-over': return m ? { now: `${mission}/rules:battle-result` } : null;
    default: return null;
  }
}

/** Glossary entry of the term a setup step (game sequence step id) is about. */
const SETUP_REF = {
  'select-kill-teams': 'core/glossary:kill-team',
  'determine-killzone': 'core/glossary:killzone',
  'determine-mission': 'core/glossary:mission-map',
  'set-up-terrain': 'core/glossary:terrain',
  'determine-crit-op': 'core/glossary:crit-op',
  'set-up-objectives': 'core/glossary:objective-marker',
  initiative: 'core/glossary:initiative',
  'select-drop-zone': 'core/glossary:drop-zone',
  'select-drop-zones': 'core/glossary:drop-zone',
  'select-operatives': 'core/glossary:operative',
  'select-equipment': 'core/glossary:equipment',
  'gain-starting-cp': 'core/glossary:command-points',
  'select-tac-op': 'core/glossary:tac-op',
  'set-up-equipment': 'core/glossary:universal-equipment',
  'set-up-operatives': 'core/glossary:set-up',
  'play-battle': 'core/glossary:turning-point',
  'end-battle-scoring': 'core/glossary:victory-points',
  'end-battle': 'core/glossary:victory-points',
  'reveal-primary-op': 'core/glossary:primary-op',
};
export function setupHelp(stepId, { mission = 'core' } = {}) {
  if (stepId === 'determine-winner') return isMission(mission) ? { now: `${mission}/rules:battle-result` } : null;
  return SETUP_REF[stepId] ? { term: SETUP_REF[stepId] } : null; // the step text says what happens; the tip names the term
}

/** Combat assistant: glossary entry of the current step (core/procedures:shoot / fight step ids) or sub-step. */
const COMBAT_STEP_REF = {
  'select-weapon': 'core/glossary:select-weapon',
  'select-valid-target': 'core/glossary:select-valid-target',
  'roll-attack-dice': 'core/glossary:roll-attack-dice',
  'roll-defence-dice': 'core/glossary:roll-defence-dice',
  'resolve-defence-dice': 'core/glossary:resolve-defence-dice',
  'resolve-attack-dice': 'core/glossary:resolve-attack-dice',
  'select-enemy-operative': 'core/glossary:select-enemy-operative',
  'select-weapons': 'core/glossary:select-weapons',
};
const COMBAT_TERM_REF = { hot: 'core/glossary:wr-hot', done: 'core/glossary:damage' };
const COMBAT_SUB_REF = { reroll: 'core/glossary:re-roll', retain: 'core/glossary:retain' };
export function combatStepHelp(stepId, { sub = null, fight = false } = {}) {
  // resolving a fight: the two choices (strike or block) are what the player decides
  if (fight && stepId === 'resolve-attack-dice' && !sub) return { now: 'core/glossary:strike', watch: 'core/glossary:block' };
  if (COMBAT_TERM_REF[stepId]) return { term: COMBAT_TERM_REF[stepId] };
  const now = (sub && COMBAT_SUB_REF[sub]) || COMBAT_STEP_REF[stepId];
  return now ? { now } : null;
}

// ---- "Warum?": rules behind automatic effects -------------------------------------------------------------------

/** Engine reminder code (engine/reminders.js) → rule. */
export function factRef(code, { mission = 'core' } = {}) {
  const m = isMission(mission);
  switch (code) {
    case 'command-re-roll': return 'core/ploys:command-re-roll';
    case 'counteract':
    case 'counteract-soon':
    case 'last-ready': return 'core/procedures:counteract';
    case 'on-guard': return 'core/actions:guard';
    case 'injured': return 'core/concepts:injured';
    case 'gambit-once':
    case 'ready-cp': return 'core/procedures:strategy-phase';
    case 'initiative-tie':
    case 'initiative-cards': return m ? `${mission}/procedures:ao-initiative` : 'core/procedures:strategy-phase';
    case 'required-gambit':
    case 'primary-reveal': return m ? `${mission}/opTypes:primary-op` : null;
    case 'cp-available':
    case 'no-cp': return 'core/glossary:command-points';
    case 'apl-changed': return 'core/concepts:apl-limit';
    case 'carrying': return 'core/actions:pick-up-marker';
    case 'score-now': return m ? `${mission}/procedures:ao-turning-point` : 'core/procedures:turning-point';
    case 'kill-grade': return m ? `${mission}/killGrade:kill-grade-table` : null;
    default: return null;
  }
}

/**
 * Rules behind an operative's changed values: injured (−Move, worse Hit), the Move minimum, the APL limit and the
 * source of an APL change (Stun). Input: { injured, aplMods: [{ value, source }], baseMove, move }.
 */
export function statusRefs({ injured = false, aplMods = [], baseMove = null, move = null } = {}) {
  const out = [];
  if (injured) out.push('core/concepts:injured');
  if (injured && baseMove != null && move != null && move > baseMove - 2) out.push('core/concepts:move-minimum');
  if (aplMods.length) {
    out.push('core/concepts:apl-limit');
    if (aplMods.some((x) => x.source === 'stun')) out.push('core/weaponRules:stun');
  }
  return out;
}

/** Scoring: rule behind each op row, the cap, the bonus and the result. */
export function scoreRef(what, { mission = 'core' } = {}) {
  const m = isMission(mission);
  switch (what) {
    case 'crit': return m ? `${mission}/opTypes:crit-op` : null;
    case 'tac': return m ? `${mission}/opTypes:tac-op` : null;
    case 'kill': return m ? `${mission}/opTypes:kill-op` : null;
    case 'plain': return 'core/glossary:victory-points';
    case 'cap': return m ? `${mission}/rules:vp-cap` : null;
    case 'killGrade': return m ? `${mission}/killGrade:kill-grade-table` : null;
    case 'bonus':
    case 'primary': return m ? `${mission}/opTypes:primary-op` : null;
    case 'result': return m ? `${mission}/rules:battle-result` : null;
    default: return null;
  }
}

/** New-game wizard: rule behind each kind of game and each optional component. */
export function missionRef(choice) {
  if (choice === 'core') return 'core/procedures:game-sequence';
  if (choice === 'lite') return 'core/procedures:lite-rules';
  return choice ? `${choice}/procedures:ao-game-sequence` : null;
}
export function optionRef(option, { mission = 'core' } = {}) {
  const m = isMission(mission) && mission !== 'lite';
  switch (option) {
    case 'equipment': return 'core/equipment:equipment-rules';
    case 'ploys': return 'core/ploys:ploy-rules';
    case 'initiativeCards': return m ? `${mission}/procedures:ao-initiative` : null;
    case 'tacOps': return m ? `${mission}/opTypes:tac-op` : null;
    case 'primaryOp': return m ? `${mission}/opTypes:primary-op` : null;
    default: return null;
  }
}

/** Glossary sheet: the turning point procedure of the game (phase track). */
export const turningPointRef = (mission) => (isMission(mission) ? `${mission}/procedures:ao-turning-point` : 'core/procedures:turning-point');

/** Scoreline legend: what the header shows. */
export const SCORELINE_REFS = ['core/glossary:initiative', 'core/glossary:command-points', 'core/glossary:victory-points', 'core/glossary:turning-point'];
