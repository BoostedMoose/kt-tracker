// Diagram figure (DOM): SVG + step buttons + caption + numbered points + legend + confidence badge.
//
//   diagramView(scene, { linkText, ruleLinks, renderRuleButton, exclude, showTitle })
//     linkText(el, opts)  optional: makes glossary terms in caption/points tappable (rule-view.js passes linkTerms)
//     ruleLinks           true: show "Regel" buttons for the scene's refs (playground)
//
// Static by default (no animation). Multi-step scenes get "1 2 3" buttons; the step caption is announced politely.

import { h } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { getData } from '../../core/data-service.js';
import { confidenceBadge } from '../components/badges.js';
import { renderScene, legendSwatch } from './render.js';

let seq = 0;
const num = (n) => {
  try {
    return new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: 2 }).format(n);
  } catch {
    return String(+(+n).toFixed(2));
  }
};
const dist = (n) => t('units.inch', { n: typeof n === 'number' ? num(n) : n });
const sceneKey = (scene, k) => `help.scenes.${scene.id}.${k}`;
const has = (k) => i18n.has(k);

/** Least confident of the scene's rule entities (and the scene itself): null when all are verified. */
export function sceneConfidence(scene) {
  const data = getData();
  const levels = [scene.confidence].filter(Boolean);
  for (const ref of scene.refs) {
    const r = data?.catalog.resolve(ref);
    levels.push(r ? r.entity.confidence || 'unverified' : 'unverified');
  }
  if (levels.includes('unverified')) return 'unverified';
  if (levels.includes('uncertain')) return 'uncertain';
  return null;
}

export function diagramView(scene, { linkText, ruleLinks = false, exclude, renderRuleButton, showTitle = true } = {}) {
  const uid = `dg${++seq}`;
  const steps = scene.steps || 1;
  let step = 1;
  const title = has(sceneKey(scene, 'title')) ? t(sceneKey(scene, 'title')) : scene.id;
  const alt = has(sceneKey(scene, 'alt')) ? t(sceneKey(scene, 'alt')) : title;
  const canvas = h('div', { class: ['dg__canvas', `dg__canvas--${scene.view || 'top'}`] });
  const stepText = h('p', { class: 'dg__step-text', 'aria-live': 'polite' });
  const link = (el) => (linkText ? linkText(el, { exclude }) : el);

  const stepButtons =
    steps > 1
      ? h(
          'div',
          { class: 'dg__steps', role: 'group', 'aria-label': t('help.steps') },
          Array.from({ length: steps }, (_, i) =>
            h('button', { class: 'dg__step', type: 'button', 'aria-label': t('help.stepN', { n: i + 1 }), 'aria-pressed': String(i === 0), onClick: () => show(i + 1) }, String(i + 1)),
          ),
        )
      : null;

  function show(n) {
    step = n;
    const stepCaption = steps > 1 && has(sceneKey(scene, `steps.${n}`)) ? t(sceneKey(scene, `steps.${n}`)) : '';
    const { svg } = renderScene(scene, { step, t, dist, num, idPrefix: uid, title: [alt, stepCaption].filter(Boolean).join(' ') });
    canvas.innerHTML = svg;
    if (stepButtons) for (const [i, b] of [...stepButtons.children].entries()) b.setAttribute('aria-pressed', String(i + 1 === n));
    if (steps > 1) {
      stepText.replaceChildren(h('span', { class: 'dg__step-num' }, t('help.stepOf', { n, total: steps })), ' ', stepCaption);
      link(stepText);
    }
  }

  const { legend } = renderScene(scene, { t, dist, num });
  const conf = sceneConfidence(scene);
  const points = scene.points
    ? h(
        'ol',
        { class: 'dg__points' },
        Array.from({ length: scene.points }, (_, i) => link(h('li', { class: 'dg__point', 'data-n': String(i + 1) }, h('span', { class: 'dg__pin', 'aria-hidden': 'true' }, String(i + 1)), h('span', {}, t(sceneKey(scene, `points.${i + 1}`)))))),
      )
    : null;
  const caption = has(sceneKey(scene, 'caption')) ? link(h('p', { class: 'dg__caption' }, t(sceneKey(scene, 'caption')))) : null;
  const legendEl = legend.length
    ? h(
        'details',
        { class: 'dg__legend' },
        h('summary', {}, t('help.legend.title')),
        h('ul', { class: 'dg__legend-list' }, legend.map((k) => h('li', {}, h('span', { class: 'dg__sw', html: legendSwatch(k) }), h('span', {}, t(`help.legend.${k}`))))),
      )
    : null;

  const fig = h(
    'figure',
    { class: 'dg', 'data-scene': scene.id },
    showTitle || conf ? h('div', { class: 'dg__head' }, showTitle ? h('span', { class: 'dg__title' }, title) : null, conf ? confidenceBadge({ confidence: conf }) : null) : null,
    caption,
    canvas,
    stepButtons,
    steps > 1 ? stepText : null,
    points,
    legendEl,
    ruleLinks && renderRuleButton ? h('div', { class: 'dg__rules' }, scene.refs.map((ref) => renderRuleButton(ref))) : null,
  );
  show(1);
  return fig;
}
