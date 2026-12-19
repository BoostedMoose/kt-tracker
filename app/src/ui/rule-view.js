// Rule rendering shared by the rules browser and in-context "Regel" sheets.
//
//   openRuleSheet('core/actions:dash')            // one-tap quick view from any screen
//   ruleButton('core/concepts:cover')             // small "Regel" button that opens the sheet
//   renderRule(resolved, { sheet })               // full rule body (resolved = catalog.resolve(ref))
//   collectionLabel('weaponRules'), packLabel(pack), ruleHref(packId, collection, id)
//   glossaryTermsView(resolved)                   // term in every locale + abbreviation, side by side

import { h, icon } from './dom.js';
import { t, i18n } from '../core/i18n.js';
import { renderMarkdown } from '../core/markdown.js';
import { getData } from '../core/data-service.js';
import { navigate } from './router.js';
import { openSheet } from './components/sheet.js';
import { badge, confidenceBadge, changedBadge, apBadge, cpBadge, overlayBadge, importedBadge } from './components/badges.js';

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

const md = (s, cls = 'prose') => h('div', { class: cls, html: renderMarkdown(s) });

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

function stepper(r, follow) {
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
          isActive && (body || target) && h('div', { class: 'step__body' }, body && md(body), target && linkButton(target, follow)),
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
        e.note && h('p', {}, e.note),
      ),
    body && md(body, 'prose rule__text'),
    Array.isArray(e.steps) && e.steps.length ? stepper(r, follow) : null,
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
