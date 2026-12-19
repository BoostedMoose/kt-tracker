// Team editor: name, faction, archetypes, composition, operative list (add, duplicate, remove, reorder),
// plus the team's rules, ploys and equipment as simple text items. Every change saves immediately.
import { h, icon } from '../dom.js';
import { t, tn, i18n } from '../../core/i18n.js';
import { deleteTeam, restoreTeam, newOperative, duplicateOperative, LOCAL_PACK_ID } from '../../core/roster.js';
import { navigate, href } from '../router.js';
import { toast } from '../components/toast.js';
import { confirmDialog } from '../components/dialog.js';
import { badge } from '../components/badges.js';
import { openTeamSession, forgetHistory } from './session.js';
import { textField, textArea, chipToggle } from './fields.js';
import { rIconButton } from './icons.js';
import { itemsEditor } from './items.js';
import { openTeamTextImport } from './team-text.js';
import { issuesPanel, issuesUnder } from './issues.js';
import { archetypeOptions, validateOpts, downloadTeams } from './list-view.js';

const opHref = (teamId, opId) => `/teams/${encodeURIComponent(teamId)}/op/${encodeURIComponent(opId)}`;

/** "APG 2 · B 6" · RW 3+ · LP 8" (missing values as –). */
export function statLine(op) {
  const v = (x, f) => (x === null || x === undefined ? '–' : f(x));
  return [
    `${t('roster.stat.apl')} ${v(op.apl, String)}`,
    `${t('roster.stat.move')} ${v(op.move, (x) => i18n.distance(x))}`,
    `${t('roster.stat.save')} ${v(op.save, (x) => `${x}+`)}`,
    `${t('roster.stat.wounds')} ${v(op.wounds, String)}`,
  ].join(' · ');
}

/** Sticky in-page undo bar shared by the editors. */
export function undoBar(session, onUndone) {
  const btn = h('button', { class: 'btn btn--small btn--ghost', type: 'button' }, icon('undo'), t('roster.undo'));
  const bar = h('div', { class: 'roster-undo' }, h('span', { class: 'muted small roster-undo__saved', 'aria-live': 'polite' }, t('roster.saved')), btn);
  const sync = () => {
    btn.disabled = !session.canUndo();
  };
  btn.addEventListener('click', async () => {
    if (await session.undo()) {
      toast(t('roster.undone'));
      onUndone();
    }
  });
  sync();
  return { el: bar, sync };
}

export async function deleteTeamFlow(team) {
  if (!(await confirmDialog({ title: t('roster.list.deleteTitle'), message: t('roster.list.deleteConfirm', { name: team.name }), confirmLabel: t('roster.list.deleteYes'), danger: true }))) return false;
  const rec = await deleteTeam(team.id);
  forgetHistory(team.id);
  navigate('/teams');
  toast(t('roster.list.deleted', { name: team.name }), {
    tone: 'success',
    action: rec && {
      label: t('roster.undo'),
      onClick: async () => {
        await restoreTeam(rec);
        navigate(`/teams/${encodeURIComponent(rec.id)}`);
      },
    },
  });
  return true;
}

export function notFound(el, ctx, back) {
  ctx.shell.setHeader({ title: t('roster.notFound'), back });
  el.replaceChildren(
    h('section', { class: 'panel' }, h('h2', { class: 'panel__title' }, icon('alert'), t('roster.notFound')), h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: href(back) }, icon('back'), t('roster.backToList')))),
  );
}

export const teamEditorScreen = {
  id: 'team-editor',
  path: '/teams/:id',
  nav: 'teams',
  async render({ el, params, ctx }) {
    const opts = validateOpts(ctx.data);
    const session = await openTeamSession(params.id, { validateOpts: opts });
    if (!session) return notFound(el, ctx, '/teams');
    const imported = session.record.packId !== LOCAL_PACK_ID;
    const source = session.record.pack?.source;
    const issuesBox = h('div', { class: 'roster-issues-box' });
    const undo = undoBar(session, () => draw());

    const setHeader = () => ctx.shell.setHeader({ title: session.team.name || t('roster.team.untitled'), subtitle: t('roster.team.subtitle'), back: '/teams' });
    const refreshMeta = () => {
      setHeader();
      const panel = issuesPanel(session.issues, { title: session.issues.errors.length ? t('roster.issues.teamIncomplete') : null });
      issuesBox.replaceChildren(...(panel ? [panel] : []));
      undo.sync();
    };
    const commit = async (fn, { redraw = false } = {}) => {
      await session.commit(fn);
      if (redraw) draw();
      else refreshMeta();
    };

    const opRow = (op, i, ops) => {
      const opIssues = issuesUnder(session.issues, `operatives[${i}]`);
      return h(
        'li',
        { class: 'op-row' },
        h(
          'a',
          { class: 'op-row__main', href: href(opHref(session.team.id, op.id)) },
          h('span', { class: 'op-row__name' }, op.name || t('roster.op.untitled'), op.killOpIgnore ? badge(t('roster.op.killOpIgnoreShort'), 'neutral') : null),
          h('span', { class: 'op-row__stats' }, statLine(op)),
          h(
            'span',
            { class: 'op-row__meta' },
            tn('roster.op.weaponCount', op.weapons.length),
            op.max ? ` · ${t('roster.op.maxShort', { n: op.max })}` : '',
            opIssues.errors.length ? h('span', { class: 'op-row__warn' }, icon('alert'), tn('roster.issues.errors', opIssues.errors.length)) : null,
          ),
          icon('chevron', 'op-row__chev'),
        ),
        h(
          'div',
          { class: 'op-row__actions' },
          rIconButton('up', t('roster.action.moveUp'), () => commit((tm) => tm.operatives.splice(i - 1, 0, ...tm.operatives.splice(i, 1)), { redraw: true }), { disabled: i === 0 }),
          rIconButton('down', t('roster.action.moveDown'), () => commit((tm) => tm.operatives.splice(i + 1, 0, ...tm.operatives.splice(i, 1)), { redraw: true }), { disabled: i === ops.length - 1 }),
          rIconButton('copy', t('roster.op.duplicate', { name: op.name }), async () => {
            await commit((tm) => {
              const { team } = duplicateOperative(tm, op.id, { nameSuffix: t('roster.op.copySuffix') });
              tm.operatives = team.operatives;
            }, { redraw: true });
            toast(t('roster.op.duplicated', { name: op.name }), { tone: 'success' });
          }),
          rIconButton('trash', t('roster.op.remove', { name: op.name }), async () => {
            if (!(await confirmDialog({ message: t('roster.op.removeConfirm', { name: op.name || t('roster.op.untitled') }), confirmLabel: t('common.remove'), danger: true }))) return;
            await commit((tm) => (tm.operatives = tm.operatives.filter((o) => o.id !== op.id)), { redraw: true });
            toast(t('roster.op.removed', { name: op.name }), { tone: 'success', action: { label: t('roster.undo'), onClick: async () => (await session.undo()) && draw() } });
          }, { danger: true }),
        ),
      );
    };

    const textSection = (key, getList, { cost, costLabel, idBase, showId, hint } = {}) => {
      const list = getList(session.team) || [];
      return h(
        'details',
        { class: 'panel roster-fold', open: list.length > 0 && key === 'teamRules' },
        h('summary', { class: 'roster-fold__summary' }, h('h2', { class: 'panel__title' }, t(`roster.team.${key}`)), h('span', { class: 'muted small' }, String(list.length))),
        hint ? h('p', { class: 'muted small' }, hint) : null,
        itemsEditor({
          items: list,
          cost,
          costLabel,
          idBase,
          showId,
          addLabel: t(`roster.team.${key}Add`),
          commit: (fn) =>
            commit((tm) => {
              const l = getList(tm, true);
              fn(l);
            }),
          redraw: () => draw(),
        }),
      );
    };
    // getList(team, create): live array inside a draft (created on demand)
    const listAt = (k) => (tm, create) => (create ? (tm[k] ||= []) : tm[k]);
    const ployAt = (k) => (tm, create) => {
      if (create) {
        tm.ploys ||= {};
        return (tm.ploys[k] ||= []);
      }
      return tm.ploys?.[k];
    };

    function draw() {
      const team = session.team;
      const arch = archetypeOptions(ctx.data);
      refreshMeta();
      el.replaceChildren(
        h(
          'div',
          { class: 'roster roster-editor' },
          imported &&
            h(
              'aside',
              { class: 'callout callout--info' },
              h('h3', { class: 'callout__title' }, icon('info'), t('roster.team.importedTitle', { source: source?.name || session.record.pack?.name || session.record.packId })),
              h('p', {}, t('roster.team.importedHint')),
              source?.credit ? h('p', { class: 'small muted' }, t('roster.list.credit', { credit: source.credit })) : null,
            ),
          issuesBox,
          h('section', { class: 'panel own-text-entry' }, h('h2', { class: 'panel__title' }, icon('rules'), t('roster.ownText.title')), h('p', { class: 'muted small' }, t('roster.ownText.entryHint')), h('button', { class: 'btn', type: 'button', onClick: () => openTeamTextImport(session, draw) }, icon('upload'), t('roster.ownText.open'))),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, icon('teams'), t('roster.team.section')),
            textField({ label: t('roster.team.name'), value: team.name, required: true, onCommit: (v) => commit((tm) => (tm.name = v)) }),
            textField({ label: t('roster.team.faction'), value: team.faction, onCommit: (v) => commit((tm) => (tm.faction = v)) }),
            h(
              'fieldset',
              { class: 'rf rf-fieldset' },
              h('legend', { class: 'rf__label' }, t('roster.team.archetypes')),
              arch.length
                ? h(
                    'div',
                    { class: 'rf-chips' },
                    arch.map((a) =>
                      chipToggle({
                        label: a.label,
                        pressed: team.archetypes.includes(a.id),
                        onToggle: (on) => commit((tm) => (tm.archetypes = on ? [...new Set([...tm.archetypes, a.id])] : tm.archetypes.filter((x) => x !== a.id)), { redraw: true }),
                      }),
                    ),
                    // keep (and show) archetypes the pack doesn't know
                    team.archetypes.filter((x) => !arch.some((a) => a.id === x)).map((x) => badge([icon('alert'), x], 'warn', { title: t('roster.warn.archetypeUnknown', { value: x }) })),
                  )
                : h('p', { class: 'muted small' }, t('roster.team.noArchetypes')),
              h('p', { class: 'rf__hint' }, t('roster.team.archetypesHint')),
            ),
            textArea({ label: t('roster.team.composition'), value: team.composition, rows: 4, hint: t('roster.team.compositionHint'), onCommit: (v) => commit((tm) => (tm.composition = v)) }),
          ),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, icon('skull'), t('roster.team.operatives'), h('span', { class: 'muted small roster-count' }, String(team.operatives.length))),
            team.operatives.length ? h('ol', { class: 'op-list' }, team.operatives.map(opRow)) : h('p', { class: 'muted' }, t('roster.team.noOperatives')),
            h(
              'div',
              { class: 'btn-row' },
              h(
                'button',
                {
                  class: 'btn btn--primary',
                  type: 'button',
                  onClick: async () => {
                    let created;
                    await session.commit((tm) => {
                      created = newOperative(tm, { name: t('roster.op.defaultName', { n: tm.operatives.length + 1 }) });
                      tm.operatives.push(created);
                    });
                    navigate(opHref(session.team.id, created.id));
                  },
                },
                icon('plus'),
                t('roster.team.addOperative'),
              ),
            ),
          ),
          textSection('teamRules', listAt('teamRules'), { idBase: 'rule', showId: true, hint: t('roster.team.teamRulesHint') }),
          textSection('factionRules', listAt('factionRules'), { idBase: 'faction-rule' }),
          textSection('strategy', ployAt('strategy'), { cost: 'cp', costLabel: t('roster.item.cp'), idBase: 'strategy' }),
          textSection('firefight', ployAt('firefight'), { cost: 'cp', costLabel: t('roster.item.cp'), idBase: 'firefight' }),
          textSection('equipment', listAt('equipment'), { idBase: 'equipment' }),
          h(
            'section',
            { class: 'panel' },
            h('h2', { class: 'panel__title' }, icon('data'), t('roster.team.manage')),
            h(
              'div',
              { class: 'btn-row' },
              h('button', { class: 'btn', type: 'button', onClick: () => downloadTeams([team.id]) }, icon('download'), t('roster.team.export')),
              h('button', { class: 'btn btn--danger', type: 'button', onClick: () => deleteTeamFlow(session.team) }, icon('trash'), t('roster.team.delete')),
            ),
          ),
          undo.el,
        ),
      );
    }
    draw();
  },
};
