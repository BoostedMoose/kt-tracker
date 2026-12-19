// Combat assistant area: a dev/demo screen (/dev/combat) that opens the Shoot and Fight assistants with invented,
// clearly fictional operatives, so the assistant can be tried without a game. Never real faction data (decision D5).
// Wounds and CP of the demo operatives are kept locally on this screen only (no store writes).
import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';
import { openShootAssistant, openFightAssistant } from '../combat/index.js';
import { toast } from '../components/toast.js';
import { isInjured } from '../../engine/game.js';

/** Invented demo operatives (fictional names, numbers chosen to exercise many weapon rules). */
export function demoOperatives() {
  return {
    rost: {
      id: 'demo-rost', player: 'A', name: 'Rostgardist (fiktiv)', order: 'engage',
      stats: { apl: 2, move: 6, save: 4, wounds: 8 }, wounds: 8,
      weapons: [
        { id: 'nagel', name: 'Nagelwerfer (fiktiv)', type: 'R', profiles: [{ name: '', atk: 4, hit: 4, dmg: [3, 4], wr: ['range:8', 'balanced'] }] },
        { id: 'schlacke', name: 'Schlackekanone (fiktiv)', type: 'R', profiles: [
          { name: 'Streuung', atk: 4, hit: 4, dmg: [2, 3], wr: ['blast:2'] },
          { name: 'Bündel', atk: 4, hit: 3, dmg: [4, 5], wr: ['piercing:1', 'lethal:5', 'hot'] },
        ] },
        { id: 'flinte', name: 'Präzisionsflinte (fiktiv)', type: 'R', profiles: [{ name: '', atk: 4, hit: 3, dmg: [3, 4], wr: ['accurate:1', 'rending', 'devastating:2@1', 'ceaseless'] }] },
        { id: 'klinge', name: 'Rostklinge (fiktiv)', type: 'M', profiles: [{ name: '', atk: 4, hit: 3, dmg: [4, 5], wr: ['shock', 'balanced'] }] },
      ],
    },
    asche: {
      id: 'demo-asche', player: 'B', name: 'Aschenwächter (fiktiv)', order: 'conceal',
      stats: { apl: 2, move: 6, save: 3, wounds: 10 }, wounds: 10,
      weapons: [
        { id: 'funken', name: 'Funkenpistole (fiktiv)', type: 'R', profiles: [{ name: '', atk: 4, hit: 3, dmg: [2, 4], wr: ['range:6', 'severe', 'stun', 'relentless'] }] },
        { id: 'beil', name: 'Kettenbeil (fiktiv)', type: 'M', profiles: [{ name: '', atk: 4, hit: 4, dmg: [4, 6], wr: ['brutal', 'punishing', 'lethal:5'] }] },
      ],
    },
    russ: {
      id: 'demo-russ', player: 'B', name: 'Rußläufer (fiktiv)', order: 'engage',
      stats: { apl: 2, move: 7, save: 5, wounds: 7 }, wounds: 3,
      weapons: [{ id: 'schleuder', name: 'Rußschleuder (fiktiv)', type: 'R', profiles: [{ name: '', atk: 5, hit: 4, dmg: [2, 3], wr: ['torrent:1', 'saturate'] }] }],
    },
    // Bystanders for Blast / Torrent secondary targets (one per player, so a friendly secondary can be tried).
    glut: {
      id: 'demo-glut', player: 'A', name: 'Glutträger (fiktiv)', order: 'conceal',
      stats: { apl: 2, move: 6, save: 4, wounds: 8 }, wounds: 8,
      weapons: [],
    },
    zunder: {
      id: 'demo-zunder', player: 'B', name: 'Zunderknecht (fiktiv)', order: 'engage',
      stats: { apl: 2, move: 6, save: 5, wounds: 7 }, wounds: 7,
      weapons: [],
    },
  };
}

const injuredOf = (op) => op.wounds > 0 && isInjured(op); // the caller derives the flag from the game engine

export const combatDevScreen = {
  id: 'dev-combat',
  path: '/dev/combat',
  nav: 'game',
  render({ el, ctx }) {
    ctx.shell.setHeader({ title: t('combat.dev.title'), back: '/' });
    let ops = demoOperatives();
    let cp = { A: 2, B: 1 };
    let last = null;
    let mode = null; // null = setting

    const run = async (kind, a, b) => {
      const attacker = ops[a];
      const other = ops[b];
      if (attacker.wounds <= 0 || other.wounds <= 0) {
        toast(t('combat.dev.outOfAction'), { tone: 'danger' });
        return;
      }
      const common = { ctx, cp: { ...cp }, ...(mode ? { diceMode: mode } : {}) };
      const outcome = kind === 'shoot'
        ? await openShootAssistant({ ...common, attacker, target: other, others: Object.values(ops).filter((o) => o !== attacker && o !== other && o.wounds > 0), injured: { attacker: injuredOf(attacker), target: injuredOf(other) } })
        : await openFightAssistant({ ...common, attacker, defender: other, injured: { attacker: injuredOf(attacker), defender: injuredOf(other) }, initiative: 'A' });
      if (!outcome) {
        toast(t('combat.dev.cancelled'));
        return;
      }
      for (const op of Object.values(ops)) {
        const dmg = outcome.damage[op.id] || 0;
        if (dmg) op.wounds = Math.max(0, op.wounds - dmg);
      }
      cp = { A: cp.A - outcome.commandRerolls.A, B: cp.B - outcome.commandRerolls.B };
      last = outcome;
      draw();
    };

    const opCard = (op) =>
      h(
        'li',
        { class: ['cbt-dev__op', op.player === 'B' ? 'player-b' : 'player-a'] },
        h('strong', {}, op.name),
        h('span', { class: 'muted small' }, t('combat.dev.opLine', { player: op.player, w: op.wounds, max: op.stats.wounds, sv: op.stats.save })),
      );

    const btn = (label, fn, cls = 'btn') => h('button', { class: cls, type: 'button', onClick: fn }, label);

    const draw = () => {
      el.replaceChildren(
        h(
          'div',
          { class: 'stack cbt-dev' },
          h('section', { class: 'panel' }, h('h2', { class: 'panel__title' }, icon('dice'), t('combat.dev.title')), h('p', { class: 'muted' }, t('combat.dev.intro')), h('ul', { class: 'cbt-dev__ops' }, Object.values(ops).map(opCard)), h('p', { class: 'small' }, t('combat.dev.cp', { a: cp.A, b: cp.B }))),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, t('combat.dev.diceMode')),
            h(
              'div',
              { class: 'cbt-mode', role: 'group', 'aria-label': t('combat.diceMode') },
              [[null, t('combat.dev.modeSetting')], ['physical', t('settings.diceMode.physical')], ['virtual', t('settings.diceMode.virtual')]].map(([m, label]) =>
                h('button', { class: ['cbt-mode__btn', { 'is-on': mode === m }], type: 'button', 'aria-pressed': mode === m ? 'true' : 'false', onClick: () => { mode = m; draw(); } }, label),
              ),
            ),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, t('combat.dev.shoot')),
            h(
              'div',
              { class: 'btn-row' },
              btn(t('combat.dev.run', { a: ops.rost.name, b: ops.asche.name }), () => run('shoot', 'rost', 'asche'), 'btn btn--primary'),
              btn(t('combat.dev.run', { a: ops.asche.name, b: ops.rost.name }), () => run('shoot', 'asche', 'rost')),
              btn(t('combat.dev.run', { a: ops.rost.name, b: ops.russ.name }), () => run('shoot', 'rost', 'russ')),
              btn(t('combat.dev.run', { a: ops.russ.name, b: ops.rost.name }), () => run('shoot', 'russ', 'rost')),
            ),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, t('combat.dev.fight')),
            h(
              'div',
              { class: 'btn-row' },
              btn(t('combat.dev.run', { a: ops.rost.name, b: ops.asche.name }), () => run('fight', 'rost', 'asche'), 'btn btn--primary'),
              btn(t('combat.dev.run', { a: ops.asche.name, b: ops.rost.name }), () => run('fight', 'asche', 'rost')),
              btn(t('combat.dev.run', { a: ops.rost.name, b: ops.russ.name }), () => run('fight', 'rost', 'russ')),
            ),
          ),
          h('div', { class: 'btn-row' }, btn(t('combat.dev.reset'), () => { ops = demoOperatives(); cp = { A: 2, B: 1 }; last = null; draw(); }, 'btn btn--ghost')),
          last
            ? h(
                'section',
                { class: 'panel' },
                h('h2', { class: 'panel__title' }, t('combat.dev.lastOutcome')),
                h('ul', { class: 'cbt-summary' }, last.summary.map((l) => h('li', {}, l))),
                h('pre', { class: 'cbt-dev__json' }, JSON.stringify({ ...last, log: `[${last.log.length}]`, summary: undefined }, null, 2)),
              )
            : null,
        ),
      );
    };
    draw();
  },
};

export const combatScreens = [combatDevScreen];
