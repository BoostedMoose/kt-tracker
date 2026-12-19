// Team list: cards, new team, import (file / KTDash), export, delete with undo.
import { h, icon, downloadJson, readJsonFile } from '../dom.js';
import { t, tn, i18n } from '../../core/i18n.js';
import { listTeams, saveTeam, deleteTeam, restoreTeam, importKtpack, exportKtpack, normalizeKtpack, newTeam, slugify, LOCAL_PACK_ID } from '../../core/roster.js';
import { isKtdashData, ktdashToKtpack, fetchKtdashSeed } from '../../core/ktdash.js';
import { navigate, href } from '../router.js';
import { toast } from '../components/toast.js';
import { confirmDialog } from '../components/dialog.js';
import { openSheet } from '../components/sheet.js';
import { badge } from '../components/badges.js';
import { issuesPanel } from './issues.js';
import { forgetHistory } from './session.js';
import { knownRules } from './wr.js';

const SEARCH_FROM = 6; // show the filter field from this many teams on

/** Archetype ids + labels from every loaded pack that has an `archetypes` collection (approved-ops-2026). */
export function archetypeOptions(data) {
  const out = [];
  for (const e of data?.catalog?.entries() || []) if (e.collection === 'archetypes') out.push({ id: e.id, label: i18n.text(e.packId, 'archetypes', e.id, 'name') });
  return out;
}

export const archetypeLabel = (data, id) => archetypeOptions(data).find((a) => a.id === id)?.label || id;

export function validateOpts(data) {
  const archetypes = archetypeOptions(data).map((a) => a.id);
  return { archetypes: archetypes.length ? archetypes : undefined, knownRules: knownRules(data) };
}

function fileName(pack) {
  return `${slugify(pack.name || pack.id, 'kill-teams')}.ktpack.json`;
}

export async function downloadTeams(ids) {
  const pack = await exportKtpack(ids);
  if (!pack.teams.length) return toast(t('roster.export.none'), { tone: 'danger' });
  downloadJson(fileName(pack), pack);
  toast(tn('roster.export.done', pack.teams.length), { tone: 'success' });
}

function filePicker(label, iconName, onFile, cls) {
  const input = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', tabindex: '-1' });
  const btn = h('button', { class: cls, type: 'button', onClick: () => input.click() }, icon(iconName), label);
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.value = '';
    if (f) await onFile(f);
  });
  return h('span', { class: 'file-picker' }, btn, input);
}

export const teamListScreen = {
  id: 'teams',
  path: '/teams',
  nav: 'teams',
  async render({ el, ctx, query }) {
    ctx.shell.setHeader({ title: t('roster.title') });
    const reportBox = h('div', { class: 'roster-report', 'aria-live': 'polite' });
    const listBox = h('div', { class: 'roster-list-box' });
    let filter = query.q || '';
    let teams = [];

    const card = (s) =>
      h(
        'li',
        { class: 'team-card' },
        h(
          'a',
          { class: 'team-card__main', href: href(`/teams/${encodeURIComponent(s.id)}`) },
          h('h2', { class: 'team-card__name' }, s.name || t('roster.team.untitled')),
          h('p', { class: 'team-card__meta' }, [s.faction, tn('roster.list.operatives', s.operativeCount)].filter(Boolean).join(' · ')),
          h(
            'div',
            { class: 'badges badges--compact' },
            s.archetypes.map((a) => badge(archetypeLabel(ctx.data, a), 'neutral')),
            s.errorCount ? badge([icon('alert'), t('roster.list.incomplete')], 'warn', { title: tn('roster.issues.errors', s.errorCount) }) : null,
            s.packId !== LOCAL_PACK_ID ? badge(t('roster.list.imported', { source: s.sourceName || s.packName || s.packId }), 'info') : null,
          ),
          s.credit ? h('p', { class: 'team-card__credit' }, t('roster.list.credit', { credit: s.credit })) : null,
        ),
        h(
          'div',
          { class: 'team-card__actions' },
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('roster.list.exportOne', { name: s.name }), title: t('roster.list.exportOne', { name: s.name }), onClick: () => downloadTeams([s.id]) }, icon('download')),
          h(
            'button',
            {
              class: 'icon-btn icon-btn--danger',
              type: 'button',
              'aria-label': t('roster.list.delete', { name: s.name }),
              title: t('roster.list.delete', { name: s.name }),
              onClick: async () => {
                if (!(await confirmDialog({ title: t('roster.list.deleteTitle'), message: t('roster.list.deleteConfirm', { name: s.name }), confirmLabel: t('roster.list.deleteYes'), danger: true }))) return;
                const rec = await deleteTeam(s.id);
                forgetHistory(s.id);
                await draw();
                toast(t('roster.list.deleted', { name: s.name }), {
                  tone: 'success',
                  action: rec && {
                    label: t('roster.undo'),
                    onClick: async () => {
                      await restoreTeam(rec);
                      toast(t('roster.list.restored', { name: s.name }), { tone: 'success' });
                      draw();
                    },
                  },
                });
              },
            },
            icon('trash'),
          ),
        ),
      );

    const drawList = () => {
      const q = filter.trim().toLocaleLowerCase();
      const shown = q ? teams.filter((s) => `${s.name} ${s.faction}`.toLocaleLowerCase().includes(q)) : teams;
      if (!teams.length) {
        listBox.replaceChildren(
          h(
            'section',
            { class: 'panel roster-empty' },
            h('div', { class: 'roster-empty__icon' }, icon('teams')),
            h('h2', { class: 'panel__title' }, t('roster.list.emptyTitle')),
            h('p', { class: 'muted' }, t('roster.list.emptyHint')),
          ),
        );
        return;
      }
      listBox.replaceChildren(
        shown.length ? h('ul', { class: 'team-list' }, shown.map(card)) : h('p', { class: 'muted' }, t('roster.list.noMatch', { q: filter })),
      );
    };

    const searchInput = h('input', { class: 'search__input', id: 'teams-search', type: 'search', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search', placeholder: t('roster.list.searchPlaceholder'), value: filter, 'aria-label': t('roster.list.searchPlaceholder') });
    searchInput.addEventListener('input', () => {
      filter = searchInput.value;
      drawList();
    });
    const searchBox = h('label', { class: 'search roster-search', for: 'teams-search' }, icon('search', 'search__icon'), searchInput);

    const showReport = (res, packName) => {
      const panel = issuesPanel(res, { title: res.ok ? t('roster.import.reportTitle', { name: packName || res.packId || '' }) : t('roster.import.failedTitle'), max: 12, open: !res.ok });
      reportBox.replaceChildren(...(panel ? [panel] : []));
    };

    /** Sheet to pick which teams of a pack to import. Resolves to the picked indexes, or null when cancelled. */
    const pickTeams = (pack) =>
      new Promise((resolve) => {
        const sel = new Set();
        let q = '';
        let settled = false;
        const list = h('div', { class: 'choices choices--check team-pick-list' });
        const go = h('button', { class: 'btn btn--primary', type: 'button', onClick: () => { settled = true; sheet.close(); resolve([...sel].sort((a, b) => a - b)); } });
        const drawPick = () => {
          const needle = q.trim().toLowerCase();
          list.replaceChildren(
            ...pack.teams
              .map((tm, i) => ({ tm, i }))
              .filter(({ tm }) => !needle || `${tm.name} ${tm.faction || ''}`.toLowerCase().includes(needle))
              .map(({ tm, i }) =>
                h(
                  'label',
                  { class: ['choice', { 'is-selected': sel.has(i) }] },
                  h('input', { type: 'checkbox', checked: sel.has(i), onChange: () => { sel.has(i) ? sel.delete(i) : sel.add(i); drawPick(); } }),
                  h('span', { class: 'choice__text' }, h('span', { class: 'choice__label' }, tm.name), h('span', { class: 'choice__hint' }, [tm.faction, tn('roster.list.operatives', (tm.operatives || []).length)].filter(Boolean).join(' · '))),
                ),
              ),
          );
          go.textContent = t('roster.import.pickGo', { n: sel.size });
          go.disabled = sel.size === 0;
        };
        const search = h('input', { class: 'search__input', type: 'search', placeholder: t('roster.import.pickSearch'), 'aria-label': t('roster.import.pickSearch'), onInput: (ev) => { q = ev.target.value; drawPick(); } });
        const sheet = openSheet({
          title: t('roster.import.pickTitle'),
          onClose: () => !settled && resolve(null),
          content: (body) =>
            body.append(
              h('p', { class: 'muted small' }, t('roster.import.pickHint', { n: pack.teams.length, name: pack.name || pack.id })),
              h('label', { class: 'search' }, icon('search', 'search__icon'), search),
              h('div', { class: 'btn-row' }, h('button', { class: 'btn btn--small', type: 'button', onClick: () => { pack.teams.forEach((_, i) => sel.add(i)); drawPick(); } }, t('roster.import.pickAll')), h('button', { class: 'btn btn--small', type: 'button', onClick: () => { sel.clear(); drawPick(); } }, t('roster.import.pickNone'))),
              list,
            ),
          footer: h('div', { class: 'btn-row btn-row--end' }, go),
        });
        drawPick();
      });

    const runImport = async (json) => {
      const opts = validateOpts(ctx.data);
      let pack = normalizeKtpack(json);
      // More than one team in the file/source: let the user pick (single teams import directly).
      if (pack.teams.length > 1 && Array.isArray(json.teams) && json.teams.length === pack.teams.length) {
        const picked = await pickTeams(pack);
        if (!picked) return;
        if (picked.length < pack.teams.length) {
          json = { ...json, teams: picked.map((i) => json.teams[i]) };
          pack = normalizeKtpack(json);
          opts.keepOthers = true;
        }
      }
      const incoming = new Set(pack.teams.map((tm) => tm.id));
      const existing = opts.keepOthers ? teams.filter((s) => incoming.has(s.id)) : pack.id !== LOCAL_PACK_ID ? teams.filter((s) => s.packId === pack.id) : [];
      if (existing.length && !(await confirmDialog({ title: t('roster.import.replaceTitle'), message: tn('roster.import.replaceConfirm', existing.length, { name: pack.name || pack.id }), confirmLabel: t('roster.import.replaceYes'), danger: true }))) return;
      const res = await importKtpack(json, opts);
      showReport(res, pack.name);
      if (!res.ok) {
        toast(t('roster.import.failed'), { tone: 'danger' });
        return;
      }
      forgetHistory();
      toast(t('roster.import.done', { added: res.added, replaced: res.replaced, removed: res.removed }), { tone: 'success' });
      await draw();
    };

    const onFile = async (file) => {
      let json;
      try {
        json = await readJsonFile(file);
      } catch {
        toast(t('roster.import.invalidJson'), { tone: 'danger' });
        return;
      }
      try {
        if (isKtdashData(json)) json = ktdashToKtpack(json);
      } catch (e) {
        toast(t('roster.ktdash.convertFailed', { reason: e?.message || String(e) }), { tone: 'danger' });
        return;
      }
      await runImport(json);
    };

    const onKtdash = async () => {
      if (!(await confirmDialog({ title: t('roster.ktdash.title'), message: t('roster.ktdash.notice'), confirmLabel: t('roster.ktdash.load') }))) return;
      const close = toast(t('roster.ktdash.loading'), { timeout: 0 });
      let json;
      try {
        json = ktdashToKtpack(await fetchKtdashSeed());
      } catch (e) {
        close();
        toast(t('roster.ktdash.failed', { reason: e?.message || String(e) }), { tone: 'danger' });
        return;
      }
      close();
      await runImport(json);
    };

    const onNew = async () => {
      const { team } = await saveTeam(newTeam({ name: t('roster.team.defaultName') }));
      navigate(`/teams/${encodeURIComponent(team.id)}`);
    };

    const actions = h(
      'div',
      { class: 'roster-actions' },
      h('button', { class: 'btn btn--primary roster-actions__main', type: 'button', onClick: onNew }, icon('plus'), t('roster.list.new')),
      h(
        'div',
        { class: 'roster-actions__row' },
        filePicker(t('roster.list.importFile'), 'upload', onFile, 'btn btn--small'),
        h('button', { class: 'btn btn--small', type: 'button', onClick: onKtdash }, icon('download'), t('roster.ktdash.button')),
        h('button', { class: 'btn btn--small btn--ghost', type: 'button', disabled: !teams.length, onClick: () => downloadTeams(teams.map((s) => s.id)) }, icon('download'), t('roster.list.exportAll')),
      ),
    );

    async function draw() {
      teams = await listTeams();
      searchBox.hidden = teams.length < SEARCH_FROM;
      actions.querySelector('.btn--ghost').disabled = !teams.length;
      drawList();
    }

    el.replaceChildren(
      h(
        'div',
        { class: 'roster' },
        h('p', { class: 'muted small roster-intro' }, t('roster.list.intro')),
        searchBox,
        reportBox,
        listBox,
        actions,
      ),
    );
    await draw();
  },
};
