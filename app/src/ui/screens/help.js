// Diagram playground (#/help/diagrams): every rule diagram for quick review, plus a small scene editor
// (JSON → live render) to visualise a new situation with the same generator. ?scene=<id> shows one scene.
import { h, fill } from '../dom.js';
import { t } from '../../core/i18n.js';
import { href } from '../router.js';
import { SCENES, sceneById } from '../diagrams/scenes.js';
import { diagramView } from '../diagrams/view.js';
import { linkTerms, ruleButton, ruleName, collectionLabel } from '../rule-view.js';
import { getData } from '../../core/data-service.js';

// Rule link labelled "<Sammlung>: <Name>" so two refs with the same name (Ablauf vs. Aktion "Kämpfen") stay distinct.
const ruleLink = (ref) => {
  const r = getData()?.catalog.resolve(ref);
  const coll = String(ref).split('/').pop().split(':')[0];
  return ruleButton(ref, { label: r ? `${collectionLabel(coll)}: ${ruleName(r)}` : ref });
};

function editor() {
  const select = h(
    'select',
    { class: 'input dg-editor__select', id: 'dg-template' },
    SCENES.map((s) => h('option', { value: s.id }, t(`help.scenes.${s.id}.title`))),
  );
  const area = h('textarea', { class: 'input dg-editor__json', rows: 14, spellcheck: 'false', autocomplete: 'off', 'aria-label': t('help.editor.title') });
  const out = h('div', { class: 'dg-editor__out', 'aria-live': 'polite' });
  const load = () => {
    area.value = JSON.stringify(sceneById(select.value), null, 1);
  };
  const draw = () => {
    try {
      const scene = JSON.parse(area.value);
      if (!scene || !Array.isArray(scene.els) || !(scene.w > 0) || !(scene.h > 0)) throw new Error('{ id, w, h, els: [] }');
      scene.refs = Array.isArray(scene.refs) ? scene.refs : [];
      scene.id = String(scene.id || 'custom');
      out.replaceChildren(diagramView(scene, { linkText: linkTerms }));
    } catch (e) {
      out.replaceChildren(h('p', { class: 'callout callout--warn' }, t('help.editor.error', { message: e.message })));
    }
  };
  select.addEventListener('change', () => {
    load();
    draw();
  });
  load();
  return h(
    'section',
    { class: 'panel dg-editor' },
    h('h2', { class: 'section-title' }, t('help.editor.title')),
    h('p', { class: 'muted small' }, t('help.editor.hint')),
    h('label', { class: 'dg-editor__label', for: 'dg-template' }, t('help.editor.template')),
    select,
    area,
    h('div', { class: 'btn-row' }, h('button', { class: 'btn btn--primary', type: 'button', onClick: draw }, t('help.editor.render'))),
    out,
  );
}

export const helpDiagramsScreen = {
  id: 'help-diagrams',
  path: '/help/diagrams',
  nav: 'rules',
  render({ el, query, ctx }) {
    ctx.shell.setHeader({ title: t('help.title'), back: '/rules' });
    const only = query.scene ? sceneById(query.scene) : null;
    const list = only ? [only] : SCENES;
    fill(
      el,
      h('p', { class: 'muted dg-intro' }, t('help.intro')),
      only ? h('p', {}, h('a', { href: href('/help/diagrams') }, t('help.title'))) : null,
      h(
        'div',
        { class: 'dg-gallery' },
        list.map((s) => h('section', { class: 'panel dg-card', id: `scene-${s.id}` }, diagramView(s, { linkText: linkTerms, ruleLinks: true, renderRuleButton: ruleLink }))),
      ),
      only ? null : editor(),
    );
  },
};
