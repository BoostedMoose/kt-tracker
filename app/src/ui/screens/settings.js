// Settings: language, dice mode, data packs (import/remove), state export/import, reset, credits.
import { h, icon, downloadJson, readJsonFile } from '../dom.js';
import { t, tn, i18n } from '../../core/i18n.js';
import { setSetting, DICE_MODES } from '../../core/settings.js';
import { importPack, removeImported, listImported, clearImported, countEntities } from '../../core/data-service.js';
import { toast } from '../components/toast.js';
import { confirmDialog } from '../components/dialog.js';

const langName = (loc) => {
  try {
    const n = new Intl.DisplayNames([loc], { type: 'language' }).of(loc);
    return n ? n.charAt(0).toLocaleUpperCase(loc) + n.slice(1) : loc;
  } catch {
    return loc;
  }
};

const kindLabel = (k) => (i18n.has(`import.kind.${k}`) ? i18n.t(`import.kind.${k}`) : String(k));
const msg = (m) => i18n.t(m.key, m.params);

function section(titleText, iconName, ...children) {
  return h('section', { class: 'panel settings-section' }, h('h2', { class: 'panel__title' }, icon(iconName), titleText), ...children);
}

function choiceGroup({ name, legend, options, value, onChange }) {
  return h(
    'fieldset',
    { class: 'choices' },
    h('legend', { class: 'visually-hidden' }, legend),
    options.map((o) =>
      h(
        'label',
        { class: ['choice', { 'is-selected': o.value === value }] },
        h('input', {
          type: 'radio',
          name,
          value: o.value,
          checked: o.value === value,
          onChange: () => onChange(o.value),
        }),
        h('span', { class: 'choice__text' }, h('span', { class: 'choice__label' }, o.label), o.hint && h('span', { class: 'choice__hint' }, o.hint)),
      ),
    ),
  );
}

function filePicker(label, iconName, onFile, { accept = 'application/json,.json', cls = 'btn' } = {}) {
  const input = h('input', { type: 'file', accept, class: 'visually-hidden', tabindex: '-1' });
  const btn = h('button', { class: cls, type: 'button', onClick: () => input.click() }, icon(iconName), label);
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.value = '';
    if (f) await onFile(f);
  });
  return h('span', { class: 'file-picker' }, btn, input);
}

export const settingsScreen = {
  id: 'settings',
  path: '/settings',
  nav: 'settings',
  render({ el, ctx }) {
    ctx.shell.setHeader({ title: t('settings.title') });
    const { store } = ctx;
    const importedBox = h('div', { class: 'imported' });
    const reportBox = h('div', { class: 'import-report', 'aria-live': 'polite' });

    const showReport = (res) => {
      const lines = [...(res.errors || []), ...(res.warnings || [])];
      reportBox.replaceChildren(
        lines.length
          ? h(
              'div',
              { class: ['callout', res.ok ? 'callout--info' : 'callout--danger'] },
              h('h3', { class: 'callout__title' }, icon(res.ok ? 'info' : 'alert'), res.ok ? tn('settings.importWarnings', res.warnings.length) : t('settings.importFailed', { reason: msg(res.errors[0]) })),
              h('ul', {}, lines.slice(0, 12).map((m) => h('li', {}, msg(m)))),
            )
          : '',
      );
    };

    const drawImported = async () => {
      const { packs, overlays } = await listImported();
      const row = (rec) =>
        h(
          'li',
          { class: 'imported__item' },
          h(
            'span',
            { class: 'imported__text' },
            h('strong', {}, rec.id),
            h('span', { class: 'muted' }, t('settings.packMeta', { kind: kindLabel(rec.kind), version: rec.version ?? '–' }), rec.kind !== 'overlay' ? ` · ${tn('rules.entries', countEntities(rec.pack))}` : ''),
          ),
          h(
            'button',
            {
              class: 'icon-btn icon-btn--danger',
              type: 'button',
              'aria-label': t('settings.removePack', { id: rec.id }),
              onClick: async () => {
                if (!(await confirmDialog({ message: t('settings.removePackConfirm', { id: rec.id }), confirmLabel: t('common.remove'), danger: true }))) return;
                await removeImported(rec.id, rec.kind);
                toast(t('settings.packRemoved', { id: rec.id }), { tone: 'success' });
                drawImported();
              },
            },
            icon('trash'),
          ),
        );
      importedBox.replaceChildren(
        ...[
          h('h3', { class: 'section-title' }, t('settings.importedPacks')),
          packs.length ? h('ul', { class: 'imported__list' }, packs.map(row)) : h('p', { class: 'muted' }, t('settings.noImported')),
          overlays.length ? h('h3', { class: 'section-title' }, t('settings.overlays')) : null,
          overlays.length ? h('p', { class: 'muted small' }, t('settings.overlayHint')) : null,
          overlays.length ? h('ul', { class: 'imported__list' }, overlays.map(row)) : null,
        ].filter(Boolean),
      );
    };

    const onPackFile = async (file) => {
      let json;
      try {
        json = await readJsonFile(file);
      } catch {
        toast(t('settings.invalidJson'), { tone: 'danger' });
        return;
      }
      const res = await importPack(json);
      showReport(res);
      if (!res.ok) {
        toast(t('settings.importFailed', { reason: msg(res.errors[0]) }), { tone: 'danger' });
        return;
      }
      toast(t(res.replaced ? 'settings.packReplaced' : 'settings.packImported', { id: res.id }), { tone: 'success' });
      drawImported();
    };

    const onStateFile = async (file) => {
      let next;
      try {
        next = store.parseExport(await readJsonFile(file));
      } catch {
        toast(t('settings.invalidState'), { tone: 'danger' });
        return;
      }
      if (!(await confirmDialog({ message: t('settings.importStateConfirm'), confirmLabel: t('settings.importState'), danger: true }))) return;
      store.replaceState(next);
      await ctx.applyLocale();
      toast(t('settings.stateImported'), { tone: 'success' });
    };

    const draw = () => {
      const s = store.getState().settings || {};
      const locale = s.locale || ctx.data.defaultLocale;
      const sources = new Map();
      for (const p of ctx.data.catalog.packs) for (const src of p.sources || []) if (!sources.has(src.title || src.id)) sources.set(src.title || src.id, src);

      el.replaceChildren(
        h(
          'div',
          { class: 'stack' },
          section(
            t('settings.language'),
            'globe',
            choiceGroup({
              name: 'locale',
              legend: t('settings.language'),
              options: ctx.data.locales.map((l) => ({ value: l, label: langName(l) })),
              value: locale,
              onChange: (v) => ctx.setLocale(v),
            }),
          ),
          section(
            t('settings.dice'),
            'dice',
            h('p', { class: 'muted' }, t('settings.diceHint')),
            choiceGroup({
              name: 'dice',
              legend: t('settings.dice'),
              options: DICE_MODES.map((m) => ({ value: m, label: i18n.t(`settings.diceMode.${m}`), hint: i18n.t(`settings.diceMode.${m}Hint`) })),
              value: s.diceMode,
              onChange: (v) => store.dispatch(setSetting('diceMode', v)),
            }),
          ),
          section(
            t('settings.help'),
            'info',
            h('p', { class: 'muted' }, t('settings.newcomerHint')),
            choiceGroup({
              name: 'newcomer',
              legend: t('settings.newcomer'),
              options: [
                { value: 'on', label: t('settings.newcomerOn'), hint: t('settings.newcomerOnHint') },
                { value: 'off', label: t('settings.newcomerOff'), hint: t('settings.newcomerOffHint') },
              ],
              // a fresh install has no value yet: the help is on until switched off
              value: s.newcomerHelp === false ? 'off' : 'on',
              onChange: (v) => store.dispatch(setSetting('newcomerHelp', v === 'on')),
            }),
          ),
          section(
            t('settings.data'),
            'data',
            h('p', { class: 'muted' }, t('settings.importPackHint')),
            h('div', { class: 'btn-row' }, filePicker(t('settings.importPack'), 'upload', onPackFile, { cls: 'btn btn--primary' })),
            reportBox,
            importedBox,
          ),
          section(
            t('settings.state'),
            'download',
            h('p', { class: 'muted' }, t('settings.stateHint')),
            h(
              'div',
              { class: 'btn-row' },
              h(
                'button',
                {
                  class: 'btn',
                  type: 'button',
                  onClick: () => {
                    downloadJson(`kt-tracker-${new Date().toISOString().slice(0, 10)}.json`, store.exportState());
                    toast(t('settings.stateExported'), { tone: 'success' });
                  },
                },
                icon('download'),
                t('settings.exportState'),
              ),
              filePicker(t('settings.importState'), 'upload', onStateFile, { cls: 'btn btn--ghost' }),
            ),
          ),
          section(
            t('settings.reset'),
            'alert',
            h('p', { class: 'muted' }, t('settings.resetHint')),
            h(
              'div',
              { class: 'btn-row' },
              h(
                'button',
                {
                  class: 'btn btn--danger',
                  type: 'button',
                  onClick: async () => {
                    if (!(await confirmDialog({ message: t('settings.resetConfirm'), confirmLabel: t('settings.reset'), danger: true }))) return;
                    store.reset();
                    await clearImported();
                    toast(t('settings.resetDone'), { tone: 'success' });
                    setTimeout(() => location.reload(), 600);
                  },
                },
                icon('trash'),
                t('settings.reset'),
              ),
            ),
          ),
          section(
            t('settings.about'),
            'info',
            h('p', {}, t('settings.credits')),
            h('h3', { class: 'section-title' }, t('settings.sourcesTitle')),
            h(
              'ul',
              { class: 'sources__list' },
              [...sources.values()].map((src) =>
                h(
                  'li',
                  { class: 'source' },
                  src.url ? h('a', { class: 'source__link', href: src.url, target: '_blank', rel: 'noopener noreferrer' }, h('span', {}, src.title || src.id), icon('external')) : h('span', {}, src.title || src.id),
                ),
              ),
            ),
            h('p', { class: 'muted small' }, ctx.data.catalog.packs.map((p) => t('settings.packVersion', { pack: p.id, version: p.importVersion || p.version || '–' })).join(' · ')),
            h('p', { class: 'muted small' }, t('settings.disclaimer')),
          ),
        ),
      );
      drawImported();
    };
    const redraw = () => {
      const a = document.activeElement;
      const focus = a?.type === 'radio' ? `input[name="${a.name}"][value="${a.value}"]` : null;
      draw();
      if (focus) el.querySelector(focus)?.focus();
    };
    draw();
    ctx.onCleanup(ctx.store.subscribe((_, a) => (a?.type?.startsWith('settings/') || a?.type?.startsWith('@@') ? redraw() : null)));
  },
};
