// Rule rendering shared by the rules browser and in-context "Regel" sheets.
//
//   openRuleSheet('core/actions:dash')            // one-tap quick view from any screen
//   ruleButton('core/concepts:cover')             // small "Regel" button that opens the sheet
//   renderRule(resolved, { sheet })               // full rule body (resolved = catalog.resolve(ref))
//   collectionLabel('weaponRules'), packLabel(pack), ruleHref(packId, collection, id)
//   glossaryTermsView(resolved)                   // term in every locale + abbreviation, side by side
//
// Help for new players (diagrams + tappable terms). Safe to call from any screen; all return DOM nodes.
//   richText(markdown, { exclude, cls })  → <div class="prose"> with glossary/concept terms as tappable buttons
//   linkTerms(el, { exclude })            → el; turns terms in el's text into buttons (skips headings, links, buttons,
//                                           code, svg, [data-no-terms]); each target once per el; returns el
//   hasDiagram(ref, contextPack = 'core') → boolean
//   diagramFor(ref, { contextPack, open }) → <section class="dg-section"> with every diagram for the rule, or null
//   diagramButton(ref, { contextPack, label }) → small "Schaubild" button opening the diagram(s) in a sheet, or null
//   openDiagramSheet(ref, contextPack)    → opens that sheet directly
// `ref` is "core/concepts:cover" or "concepts:cover" (+ contextPack). `exclude`: refs not to link (default: none).
// A tapped term opens the rule's sheet on top of the current one; closing it (✕, back gesture, Escape) returns to it.

import { h, icon } from './dom.js';
import { t, i18n } from '../core/i18n.js';
import { renderMarkdown } from '../core/markdown.js';
import { getData } from '../core/data-service.js';
import { navigate } from './router.js';
import { openSheet } from './components/sheet.js';
import { badge, confidenceBadge, changedBadge, apBadge, cpBadge, overlayBadge, importedBadge } from './components/badges.js';
import { buildTermIndex, findTerms } from './diagrams/terms.js';
import { scenesFor } from './diagrams/scenes.js';
import { diagramView } from './diagrams/view.js';

export const collectionLabel = (key) => (i18n.has(`rules.collections.${key}`) ? i18n.t(`rules.collections.${key}`) : key);
export const packLabel = (pack) => (i18n.has(`packs.${pack.id}`) ? i18n.t(`packs.${pack.id}`) : pack.title || pack.id);
export const ruleHref = (packId, collection, id) => `/rules/${encodeURIComponent(packId)}/${encodeURIComponent(collection)}${id ? `/${encodeURIComponent(id)}` : ''}`;
export const ruleName = (r) => i18n.text(r.packId, r.collection, r.id, 'name');

export const isGlossary = (r) => r?.collection === 'glossary';

/** Fetch the pack texts of every locale (cached), so glossary terms can be shown and searched in all languages. */
let localesReady = null;
let localesFor = null;
export function loadAllLocales() {
  const data = getData();
  if (!data) return Promise.resolve();
  if (localesFor !== data) {
    localesFor = data;
    localesReady = Promise.all((data.locales || []).map((l) => data.loadLocale(l).catch(() => {})));
  }
  return localesReady;
}

/** Glossary entry → [{ loc, name, abbr }], current locale first. `name` is undefined while that locale is not loaded. */
export function glossaryTerms(r) {
  const data = getData();
  const cur = i18n.locale;
  return [cur, ...(data?.locales || []).filter((l) => l !== cur)].map((loc) => ({
    loc,
    name: loc === cur ? ruleName(r) : data?.texts?.[loc]?.[r.packId]?.[r.collection]?.[r.id]?.name,
    abbr: r.entity?.abbr?.[loc],
  }));
}

/** The term in every locale with its abbreviation, side by side. Fills in other locales once their texts are loaded. */
export function glossaryTermsView(r) {
  const root = h('span', { class: 'gloss' });
  const draw = (loaded) =>
    root.replaceChildren(
      ...glossaryTerms(r).map(({ loc, name, abbr }) =>
        h(
          'span',
          { class: 'gloss__term' },
          h('span', { class: 'gloss__lang' }, loc.toUpperCase()),
          h('span', { class: 'gloss__name', lang: loc }, name || (loaded ? '–' : '…'), abbr && h('span', { class: 'gloss__abbr', 'aria-label': t('rules.glossaryAbbr', { abbr }) }, abbr)),
        ),
      ),
    );
  const complete = glossaryTerms(r).every((x) => x.name);
  draw(complete);
  if (!complete) loadAllLocales().then(() => draw(true));
  return root;
}

/** Full ref "pack/collection:id" for "collection:id" + context pack (null if unknown). */
function fullRef(ref, contextPack = 'core') {
  const r = getData()?.catalog.resolve(ref, contextPack);
  return r ? `${r.packId}/${r.collection}:${r.id}` : null;
}

// ───── tappable terms ─────
let termCache = { key: null, index: null };
function termIndex() {
  const data = getData();
  if (!data) return null;
  const key = `${data.version}|${i18n.locale}`;
  if (termCache.key !== key) {
    termCache = {
      key,
      index: buildTermIndex(data.catalog.entries(), (e) => i18n.text(e.packId, e.collection, e.id, 'name'), (ref, pack) => data.catalog.resolve(ref, pack)),
    };
  }
  return termCache.index;
}

const NO_TERMS = 'a, button, h1, h2, h3, h4, h5, h6, code, pre, svg, summary, label, input, textarea, select, [data-no-terms], .term';

function termButton(term, target) {
  return h(
    'button',
    {
      class: 'term',
      type: 'button',
      'data-ref': target,
      'aria-label': t('help.termLabel', { term }),
      onClick: (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openRuleSheet(target);
      },
    },
    term,
  );
}

/** Make glossary/concept terms inside el tappable (first occurrence per target). Returns el. */
export function linkTerms(el, { exclude } = {}) {
  const index = termIndex();
  if (!el || !index?.re || typeof document === 'undefined') return el;
  const ex = new Set([].concat(exclude || []).filter(Boolean).map((r) => fullRef(r) || r));
  const used = new Set();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (!n.nodeValue.trim() || n.parentElement?.closest(NO_TERMS) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const s = node.nodeValue;
    const matches = findTerms(s, index, { used, exclude: ex });
    if (!matches.length) continue;
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (const m of matches) {
      if (m.start > pos) frag.append(s.slice(pos, m.start));
      frag.append(termButton(m.term, m.target));
      pos = m.end;
    }
    if (pos < s.length) frag.append(s.slice(pos));
    node.replaceWith(frag);
  }
  return el;
}

/** Markdown-lite pack text with tappable terms. */
export const richText = (s, { exclude, cls = 'prose' } = {}) => linkTerms(h('div', { class: cls, html: renderMarkdown(s) }), { exclude });

const md = (s, cls = 'prose', exclude) => richText(s, { cls, exclude });

// ───── diagrams ─────
const DIAGRAM_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="1"/><circle cx="8" cy="14" r="2.5"/><circle cx="16.5" cy="9" r="2.5"/><path d="M10.3 12.8l3.9-2.6" stroke-dasharray="2 2"/></svg>';
const diagramIcon = () => h('span', { class: 'icon', 'aria-hidden': 'true', html: DIAGRAM_ICON });

function scenesOf(refs) {
  const seen = new Set();
  return refs.flatMap((ref) => (ref ? scenesFor(ref) : [])).filter((s) => !seen.has(s.id) && seen.add(s.id));
}

export const hasDiagram = (ref, contextPack = 'core') => scenesOf([fullRef(ref, contextPack)]).length > 0;

/** "Schaubild" section with every diagram for the rule (first one open, others collapsed). Null if there is none. */
export function diagramFor(ref, { contextPack = 'core', refs, exclude } = {}) {
  const self = fullRef(ref, contextPack);
  const scenes = scenesOf(refs || [self]);
  if (!scenes.length) return null;
  const ex = [].concat(exclude || [], self || []);
  return h(
    'section',
    { class: 'dg-section' },
    h('h3', { class: 'section-title' }, scenes.length > 1 ? t('help.sectionMany') : t('help.section')),
    scenes.map((s, i) =>
      h(
        'details',
        { class: 'dg-details', open: i === 0 },
        h('summary', { class: 'dg-details__sum' }, diagramIcon(), h('span', { class: 'dg-details__title' }, i18n.has(`help.scenes.${s.id}.title`) ? t(`help.scenes.${s.id}.title`) : s.id), icon('chevron', 'dg-details__chev')),
        diagramView(s, { linkText: linkTerms, exclude: ex, showTitle: false }),
      ),
    ),
  );
}

/** Open the diagram(s) for a rule in a sheet, with a link to the full rule. */
export function openDiagramSheet(ref, contextPack = 'core') {
  const r = getData()?.catalog.resolve(ref, contextPack);
  const section = r ? diagramFor(ref, { contextPack }) : null;
  if (!section) return openSheet({ title: t('help.section'), content: h('p', { class: 'muted' }, t('help.none')) });
  return openSheet({
    title: ruleName(r),
    className: 'sheet--rule sheet--diagram',
    content: (body) => body.append(section, h('div', { class: 'btn-row' }, ruleButton(ref, { contextPack }))),
  });
}

/** Compact "Schaubild" button for in-context use; null when the rule has no diagram (so callers can add it blindly). */
export function diagramButton(ref, { contextPack = 'core', label } = {}) {
  if (!hasDiagram(ref, contextPack)) return null;
  const r = getData()?.catalog.resolve(ref, contextPack);
  return h(
    'button',
    { class: 'btn btn--small btn--ghost dg-btn', type: 'button', 'aria-label': t('help.openFor', { name: r ? ruleName(r) : String(ref) }), onClick: () => openDiagramSheet(ref, contextPack) },
    diagramIcon(),
    h('span', { class: 'dg-btn__label' }, label || t('help.open')),
  );
}

/** Badges row for an entity (AP/BP cost, action type, changed, confidence, overlay, imported). */
export function ruleBadges(r) {
  const e = r.entity;
  const overlay = i18n.textInfo(r.packId, r.collection, r.id, 'text')?.overlay || i18n.textInfo(r.packId, r.collection, r.id, 'name')?.overlay;
  const typeKey = r.collection === 'actions' && e.type ? `rules.actionType.${e.type}` : null;
  const items = [
    apBadge(e.ap),
    cpBadge(e.cp),
    typeKey && i18n.has(typeKey) ? badge(i18n.t(typeKey), 'neutral') : null,
    changedBadge(e),
    confidenceBadge(e),
    overlay ? overlayBadge() : null,
    e.imported || r.pack?.origin === 'imported' ? importedBadge() : null,
  ].filter(Boolean);
  return items.length ? h('div', { class: 'badges' }, items) : null;
}

/** Refs this entity points to (ref/refs, actions[], equipment) and entities pointing back to it. */
function relatedRefs(r) {
  const { catalog } = getData();
  const e = r.entity;
  const out = new Map();
  const add = (ref, ctxPack = r.packId) => {
    const res = catalog.resolve(ref, ctxPack);
    if (res && !(res.packId === r.packId && res.collection === r.collection && res.id === r.id)) out.set(`${res.packId}/${res.collection}:${res.id}`, res);
  };
  for (const ref of [].concat(e.ref || [], e.refs || [])) add(ref);
  if (Array.isArray(e.actions)) for (const a of e.actions) typeof a === 'string' && add(`actions:${a}`);
  if (typeof e.equipment === 'string') add(`equipment:${e.equipment}`);
  const self = `${r.packId}/${r.collection}:${r.id}`;
  for (const other of catalog.entries()) {
    if (other.collection === 'glossary') continue; // glossary entries point at rules, not the other way round
    for (const ref of [].concat(other.entity.ref || [], other.entity.refs || [])) {
      const res = catalog.resolve(ref, other.packId);
      if (res && `${res.packId}/${res.collection}:${res.id}` === self) out.set(`${other.packId}/${other.collection}:${other.id}`, { ...other, pack: catalog.pack(other.packId) });
    }
  }
  return [...out.values()];
}

function linkButton(res, follow) {
  return h(
    'button',
    { class: 'link-row', type: 'button', onClick: () => follow(res) },
    h('span', { class: 'link-row__kicker' }, collectionLabel(res.collection)),
    h('span', { class: 'link-row__name' }, ruleName(res)),
    icon('chevron'),
  );
}

function stepper(r, follow, exclude) {
  const steps = r.entity.steps;
  const { catalog } = getData();
  let active = 0;
  const root = h('section', { class: 'steps' });

  const draw = () => {
    const list = h(
      'ol',
      { class: 'steps__list' },
      steps.map((st, i) => {
        const isActive = i === active;
        const name = i18n.text(r.packId, r.collection, r.id, `steps.${st.id}`);
        const body = i18n.text(r.packId, r.collection, r.id, `steps.${st.id}.text`);
        const target = st.ref ? catalog.resolve(st.ref, r.packId) : null;
        return h(
          'li',
          { class: ['step', { 'is-active': isActive, 'is-done': i < active }] },
          h(
            'button',
            {
              class: 'step__head',
              type: 'button',
              'aria-expanded': String(isActive),
              'aria-current': isActive ? 'step' : null,
              onClick: () => {
                active = i;
                draw();
              },
            },
            h('span', { class: 'step__num' }, String(i + 1)),
            h('span', { class: 'step__name' }, name),
          ),
          isActive && (body || target) && h('div', { class: 'step__body' }, body && md(body, 'prose', exclude), target && linkButton(target, follow)),
        );
      }),
    );
    const controls = h(
      'div',
      { class: 'steps__controls' },
      h('button', { class: 'btn btn--ghost', type: 'button', disabled: active === 0, 'aria-label': t('rules.stepPrev'), onClick: () => ((active = Math.max(0, active - 1)), draw()) }, icon('back'), t('common.prev')),
      h('span', { class: 'steps__pos', 'aria-live': 'polite' }, t('rules.stepOf', { n: active + 1, total: steps.length })),
      h('button', { class: 'btn', type: 'button', disabled: active >= steps.length - 1, 'aria-label': t('rules.stepNext'), onClick: () => ((active = Math.min(steps.length - 1, active + 1)), draw()) }, t('common.next'), icon('chevron')),
    );
    root.replaceChildren(h('h3', { class: 'section-title' }, t('rules.steps')), list, controls);
  };
  draw();
  return root;
}

function sourcesList(r) {
  const { catalog } = getData();
  const seen = new Set();
  const items = [];
  for (const s of r.entity.src || []) {
    if (seen.has(s)) continue;
    seen.add(s);
    const { id, source, locator } = catalog.source(r.packId, s);
    const title = source?.title || id;
    const kindKey = source?.kind ? `rules.sourceKind.${source.kind}` : null;
    const meta = [kindKey && i18n.has(kindKey) ? i18n.t(kindKey) : source?.kind, source?.date, locator && t('rules.locator', { loc: locator })].filter(Boolean).join(' · ');
    items.push(
      h(
        'li',
        { class: 'source' },
        source?.url
          ? h('a', { class: 'source__link', href: source.url, target: '_blank', rel: 'noopener noreferrer' }, h('span', {}, title), icon('external'))
          : h('span', { class: 'source__link' }, title),
        meta && h('span', { class: 'source__meta' }, meta),
      ),
    );
  }
  return items.length ? h('section', { class: 'sources' }, h('h3', { class: 'section-title' }, t('rules.sources')), h('ul', { class: 'sources__list' }, items)) : null;
}

/**
 * Full rule body. options.sheet: when rendered inside a sheet, links replace the sheet content
 * instead of navigating away (keeps the game screen underneath).
 */
export function renderRule(r, { sheet, showTitle = !sheet } = {}) {
  const follow = (res) => {
    if (sheet) {
      sheet.setTitle(ruleName(res));
      sheet.body.replaceChildren(renderRule(res, { sheet }));
      sheet.body.scrollTop = 0;
    } else navigate(ruleHref(res.packId, res.collection, res.id));
  };
  const e = r.entity;
  const short = i18n.text(r.packId, r.collection, r.id, 'short');
  const body = i18n.text(r.packId, r.collection, r.id, 'text');
  const unconfirmed = e.confidence !== 'verified';
  const related = relatedRefs(r);
  // never link a rule to itself; a glossary entry shows the diagrams of the rule it points to
  const self = `${r.packId}/${r.collection}:${r.id}`;
  const target = isGlossary(r) && e.ref ? fullRef(e.ref, r.packId) : null;
  const exclude = [self, target].filter(Boolean);
  const diagrams = diagramFor(self, { refs: [self, target], exclude });
  return h(
    'article',
    { class: 'rule' },
    showTitle && h('h2', { class: 'rule__title' }, ruleName(r)),
    short && h('p', { class: 'rule__short' }, short),
    isGlossary(r) && glossaryTermsView(r),
    ruleBadges(r),
    (unconfirmed || e.note) &&
      h(
        'aside',
        { class: ['callout', unconfirmed ? 'callout--warn' : 'callout--info'] },
        h('h3', { class: 'callout__title' }, icon(unconfirmed ? 'alert' : 'info'), unconfirmed ? t('rules.confidenceTitle') : t('rules.note')),
        unconfirmed && h('p', {}, i18n.t(e.confidence === 'uncertain' ? 'confidence.uncertain' : 'confidence.unverified')),
        e.note && linkTerms(h('p', {}, e.note), { exclude }),
      ),
    body && md(body, 'prose rule__text', exclude),
    Array.isArray(e.steps) && e.steps.length ? stepper(r, follow, exclude) : null,
    diagrams,
    related.length ? h('section', { class: 'related' }, h('h3', { class: 'section-title' }, t('rules.seeAlso')), h('div', { class: 'link-list' }, related.map((x) => linkButton(x, follow)))) : null,
    sourcesList(r),
    sheet &&
      h(
        'div',
        { class: 'btn-row' },
        h(
          'button',
          {
            class: 'btn btn--ghost',
            type: 'button',
            onClick: () => {
              sheet.close('navigate');
              navigate(ruleHref(r.packId, r.collection, r.id), { replace: true });
            },
          },
          icon('rules'),
          t('rules.openFull'),
        ),
      ),
  );
}

/** Open the one-tap "Regel" quick view for a ref ("core/actions:dash" or "actions:dash" + contextPack). */
export function openRuleSheet(ref, contextPack = 'core') {
  const r = getData()?.catalog.resolve(ref, contextPack);
  if (!r) return openSheet({ title: t('rules.ruleSheet'), content: h('p', { class: 'muted' }, t('rules.notFound', { ref: String(ref) })) });
  return openSheet({ title: ruleName(r), className: 'sheet--rule', content: (body, sheet) => body.append(renderRule(r, { sheet })) });
}

/** Compact "Regel" button for in-context use on any screen. */
export function ruleButton(ref, { contextPack = 'core', label } = {}) {
  return h('button', { class: 'btn btn--small btn--ghost rule-btn', type: 'button', onClick: () => openRuleSheet(ref, contextPack) }, icon('rules'), label || t('rules.ruleSheet'));
}
