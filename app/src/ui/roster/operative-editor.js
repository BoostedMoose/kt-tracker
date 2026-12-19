// Operative editor: stats (APG, B, RW, LP), keywords, base, max, Kill Op flag, weapons with profiles and weapon rules,
// abilities and unique actions. Every change saves immediately through the team session.
import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';
import { newWeapon, newProfile, duplicateOperative } from '../../core/roster.js';
import { navigate } from '../router.js';
import { toast } from '../components/toast.js';
import { confirmDialog } from '../components/dialog.js';
import { openTeamSession } from './session.js';
import { textField, numberField, toggleField } from './fields.js';
import { rIconButton } from './icons.js';
import { itemsEditor } from './items.js';
import { issuesPanel, issuesUnder } from './issues.js';
import { validateOpts } from './list-view.js';
import { notFound, undoBar } from './team-editor.js';
import { wrChip, openWrPicker, knownRules } from './wr.js';

const teamHref = (teamId) => `/teams/${encodeURIComponent(teamId)}`;

export const operativeEditorScreen = {
  id: 'operative-editor',
  path: '/teams/:id/op/:opId',
  nav: 'teams',
  async render({ el, params, ctx }) {
    const back = teamHref(params.id);
    const session = await openTeamSession(params.id, { validateOpts: validateOpts(ctx.data) });
    let opId = params.opId;
    const findOp = (tm) => tm.operatives.find((o) => o.id === opId);
    if (!session || !findOp(session.team)) return notFound(el, ctx, session ? back : '/teams');
    const known = knownRules(ctx.data);
    const issuesBox = h('div', { class: 'roster-issues-box' });
    const undo = undoBar(session, () => (findOp(session.team) ? draw() : navigate(back, { replace: true })));

    const opIndex = () => session.team.operatives.findIndex((o) => o.id === opId);
    const refreshMeta = () => {
      const op = findOp(session.team);
      ctx.shell.setHeader({ title: op?.name || t('roster.op.untitled'), subtitle: session.team.name, back });
      const mine = issuesUnder(session.issues, `operatives[${opIndex()}]`);
      const panel = issuesPanel(mine, { title: mine.errors.length ? t('roster.issues.opIncomplete') : null });
      issuesBox.replaceChildren(...(panel ? [panel] : []));
      undo.sync();
    };
    /** Mutate this operative in a team draft. */
    const commitOp = async (fn, { redraw = false } = {}) => {
      await session.commit((tm) => {
        const op = findOp(tm);
        if (op) fn(op, tm);
      });
      if (redraw) draw();
      else refreshMeta();
    };

    const profileEditor = (w, wi, p, pi) => {
      const setP = (fn, o) => commitOp((op) => fn(op.weapons[wi].profiles[pi]), o);
      return h(
        'div',
        { class: 'profile' },
        w.profiles.length > 1 || p.name
          ? h(
              'div',
              { class: 'profile__head' },
              textField({ label: t('roster.weapon.profileName'), value: p.name, cls: 'profile__name', placeholder: t('roster.weapon.profileNamePlaceholder'), onCommit: (v) => setP((x) => (x.name = v)) }),
              w.profiles.length > 1
                ? rIconButton('trash', t('roster.weapon.removeProfile'), async () => {
                    if (!(await confirmDialog({ message: t('roster.weapon.removeProfileConfirm'), confirmLabel: t('common.remove'), danger: true }))) return;
                    commitOp((op) => op.weapons[wi].profiles.splice(pi, 1), { redraw: true });
                  }, { danger: true })
                : null,
            )
          : null,
        h(
          'div',
          { class: 'rf-grid rf-grid--4' },
          numberField({ abbr: t('roster.stat.atk'), label: t('roster.stat.atkLong'), value: p.atk, min: 1, onCommit: (v) => setP((x) => (x.atk = v)) }),
          numberField({ abbr: t('roster.stat.hit'), label: t('roster.stat.hitLong'), value: p.hit, min: 2, max: 6, onCommit: (v) => setP((x) => (x.hit = v)) }),
          numberField({ abbr: t('roster.stat.dmg'), label: t('roster.stat.dmgNormal'), value: p.dmg?.[0], min: 0, onCommit: (v) => setP((x) => (x.dmg = [v, x.dmg?.[1] ?? null])) }),
          numberField({ abbr: t('roster.stat.dmgCritAbbr'), label: t('roster.stat.dmgCrit'), value: p.dmg?.[1], min: 0, onCommit: (v) => setP((x) => (x.dmg = [x.dmg?.[0] ?? null, v])) }),
        ),
        h(
          'div',
          { class: 'rf wr-field' },
          h('span', { class: 'rf__label' }, h('span', { class: 'rf__abbr' }, t('roster.stat.wr')), h('span', { class: 'rf__long' }, t('roster.stat.wrLong'))),
          h(
            'div',
            { class: 'wr-chips' },
            p.wr.map((tok, ti) => wrChip(tok, { team: session.team, known, onRemove: () => setP((x) => x.wr.splice(ti, 1), { redraw: true }) })),
            h(
              'button',
              {
                class: 'btn btn--small wr-add',
                type: 'button',
                onClick: () => openWrPicker({ team: session.team, known, onAdd: (tok) => setP((x) => x.wr.push(tok), { redraw: true }) }),
              },
              icon('plus'),
              t('roster.wr.addButton'),
            ),
          ),
        ),
      );
    };

    const weaponCard = (w, wi, list) =>
      h(
        'li',
        { class: ['weapon', `weapon--${w.type === 'M' ? 'melee' : 'ranged'}`] },
        h(
          'div',
          { class: 'weapon__head' },
          textField({ label: t('roster.weapon.name'), value: w.name, required: true, cls: 'weapon__name', onCommit: (v) => commitOp((op) => (op.weapons[wi].name = v)) }),
        ),
        h(
          'fieldset',
          { class: 'rf rf-fieldset weapon__type' },
          h('legend', { class: 'visually-hidden' }, t('roster.weapon.type')),
          h(
            'div',
            { class: 'rf-seg' },
            ['R', 'M'].map((ty) =>
              h(
                'button',
                {
                  class: ['rf-seg__btn', { 'is-on': w.type === ty }],
                  type: 'button',
                  'aria-pressed': String(w.type === ty),
                  onClick: () => w.type !== ty && commitOp((op) => (op.weapons[wi].type = ty), { redraw: true }),
                },
                t(ty === 'R' ? 'roster.weapon.ranged' : 'roster.weapon.melee'),
              ),
            ),
            !['R', 'M'].includes(w.type) ? h('span', { class: 'badge badge--warn' }, w.type || '?') : null,
          ),
        ),
        w.profiles.map((p, pi) => profileEditor(w, wi, p, pi)),
        h(
          'div',
          { class: 'weapon__foot' },
          h('button', { class: 'btn btn--small btn--ghost', type: 'button', onClick: () => commitOp((op) => op.weapons[wi].profiles.push(newProfile()), { redraw: true }) }, icon('plus'), t('roster.weapon.addProfile')),
          h(
            'div',
            { class: 'rf-item__actions' },
            rIconButton('up', t('roster.action.moveUp'), () => commitOp((op) => op.weapons.splice(wi - 1, 0, ...op.weapons.splice(wi, 1)), { redraw: true }), { disabled: wi === 0 }),
            rIconButton('down', t('roster.action.moveDown'), () => commitOp((op) => op.weapons.splice(wi + 1, 0, ...op.weapons.splice(wi, 1)), { redraw: true }), { disabled: wi === list.length - 1 }),
            rIconButton('trash', t('roster.weapon.remove', { name: w.name }), async () => {
              if (!(await confirmDialog({ message: t('roster.weapon.removeConfirm', { name: w.name || t('roster.weapon.untitled') }), confirmLabel: t('common.remove'), danger: true }))) return;
              commitOp((op) => op.weapons.splice(wi, 1), { redraw: true });
            }, { danger: true }),
          ),
        ),
      );

    function draw() {
      const op = findOp(session.team);
      if (!op) return navigate(back, { replace: true });
      refreshMeta();
      el.replaceChildren(
        h(
          'div',
          { class: 'roster roster-editor' },
          issuesBox,
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, icon('skull'), t('roster.op.section')),
            textField({ label: t('roster.op.name'), value: op.name, required: true, onCommit: (v) => commitOp((o) => (o.name = v)) }),
            h(
              'div',
              { class: 'rf-grid rf-grid--4 op-stats' },
              numberField({ abbr: t('roster.stat.apl'), label: t('roster.stat.aplLong'), value: op.apl, min: 1, onCommit: (v) => commitOp((o) => (o.apl = v)) }),
              numberField({ abbr: t('roster.stat.move'), label: t('roster.stat.moveLong'), value: op.move, min: 1, step: 'any', onCommit: (v) => commitOp((o) => (o.move = v)) }),
              numberField({ abbr: t('roster.stat.save'), label: t('roster.stat.saveLong'), value: op.save, min: 2, max: 6, onCommit: (v) => commitOp((o) => (o.save = v)) }),
              numberField({ abbr: t('roster.stat.wounds'), label: t('roster.stat.woundsLong'), value: op.wounds, min: 1, onCommit: (v) => commitOp((o) => (o.wounds = v)) }),
            ),
            textField({
              label: t('roster.op.keywords'),
              value: op.keywords.join(', '),
              hint: t('roster.op.keywordsHint'),
              onCommit: (v) => commitOp((o) => (o.keywords = v.split(/\s*,\s*/).filter(Boolean))),
            }),
            h(
              'div',
              { class: 'rf-grid rf-grid--2' },
              numberField({ label: t('roster.stat.baseLong'), value: op.base, min: 1, required: false, onCommit: (v) => commitOp((o) => (v == null ? delete o.base : (o.base = v))) }),
              numberField({ label: t('roster.stat.maxLong'), value: op.max, min: 1, required: false, hint: t('roster.op.maxHint'), onCommit: (v) => commitOp((o) => (v == null ? delete o.max : (o.max = v))) }),
            ),
            toggleField({ label: t('roster.op.killOpIgnore'), hint: t('roster.op.killOpIgnoreHint'), checked: op.killOpIgnore, onChange: (v) => commitOp((o) => (o.killOpIgnore = v)) }),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, icon('dice'), t('roster.op.weapons'), h('span', { class: 'muted small roster-count' }, String(op.weapons.length))),
            op.weapons.length ? h('ol', { class: 'weapon-list' }, op.weapons.map(weaponCard)) : h('p', { class: 'muted' }, t('roster.op.noWeapons')),
            h(
              'div',
              { class: 'btn-row' },
              h('button', { class: 'btn', type: 'button', onClick: () => commitOp((o) => o.weapons.push(newWeapon(o, { type: 'R' })), { redraw: true }) }, icon('plus'), t('roster.weapon.addRanged')),
              h('button', { class: 'btn', type: 'button', onClick: () => commitOp((o) => o.weapons.push(newWeapon(o, { type: 'M' })), { redraw: true }) }, icon('plus'), t('roster.weapon.addMelee')),
            ),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, icon('book'), t('roster.op.abilities')),
            itemsEditor({ items: op.abilities, idBase: 'ability', addLabel: t('roster.op.addAbility'), commit: (fn) => commitOp((o) => fn((o.abilities ||= []))), redraw: () => draw() }),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, icon('play'), t('roster.op.actions')),
            itemsEditor({ items: op.actions, cost: 'ap', costLabel: t('roster.item.ap'), idBase: 'action', addLabel: t('roster.op.addAction'), commit: (fn) => commitOp((o) => fn((o.actions ||= []))), redraw: () => draw() }),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, icon('data'), t('roster.op.manage')),
            h(
              'div',
              { class: 'btn-row' },
              h(
                'button',
                {
                  class: 'btn',
                  type: 'button',
                  onClick: async () => {
                    let copyId;
                    await session.commit((tm) => {
                      const r = duplicateOperative(tm, opId, { nameSuffix: t('roster.op.copySuffix') });
                      tm.operatives = r.team.operatives;
                      copyId = r.op?.id;
                    });
                    toast(t('roster.op.duplicated', { name: op.name }), { tone: 'success' });
                    if (copyId) navigate(`${back}/op/${encodeURIComponent(copyId)}`);
                  },
                },
                t('roster.op.duplicateButton'),
              ),
              h(
                'button',
                {
                  class: 'btn btn--danger',
                  type: 'button',
                  onClick: async () => {
                    if (!(await confirmDialog({ message: t('roster.op.removeConfirm', { name: op.name || t('roster.op.untitled') }), confirmLabel: t('common.remove'), danger: true }))) return;
                    await session.commit((tm) => (tm.operatives = tm.operatives.filter((o) => o.id !== opId)));
                    navigate(back, { replace: true });
                    toast(t('roster.op.removed', { name: op.name }), { tone: 'success' });
                  },
                },
                icon('trash'),
                t('roster.op.removeButton'),
              ),
            ),
          ),
          undo.el,
        ),
      );
    }
    draw();
  },
};
